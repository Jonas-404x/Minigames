"use strict";
// Spielfigur: Gratis-Teile für alle, gekaufte Teile nur mit Konto und Besitz,
// gespeichert im Konto und überall gleich geladen.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { createArcade } = require("../server"),
  { io } = require("socket.io-client");
const G = require("../public/economy");

class Store {
  constructor() {
    this.data = new Map();
    this.queue = Promise.resolve();
  }
  collection(c) {
    return {
      doc: (id) => ({
        key: c + "/" + id,
        get: async () => this.snapshot(c + "/" + id),
      }),
    };
  }
  snapshot(key) {
    return {
      exists: this.data.has(key),
      data: () => structuredClone(this.data.get(key)),
    };
  }
  runTransaction(fn) {
    const next = this.queue.then(async () => {
      const writes = [];
      const result = await fn({
        get: async (r) => this.snapshot(r.key),
        set: (r, v) => writes.push([r.key, structuredClone(v)]),
      });
      for (const [k, v] of writes) this.data.set(k, v);
      return result;
    });
    this.queue = next.catch(() => {});
    return next;
  }
}

async function setup(t) {
  const store = new Store(),
    arcade = createArcade({
      accountOptions: {
        testStore: store,
        testVerify: async (token) => {
          if (!["alice", "bob"].includes(token)) throw Error();
          return { uid: token, email_verified: true, email: token + "@private.test" };
        },
      },
    });
  await new Promise((r) => arcade.server.listen(0, "127.0.0.1", r));
  t.after(() => arcade.close());
  const base = "http://127.0.0.1:" + arcade.server.address().port;
  async function api(path, method = "GET", body, token = "alice") {
    const r = await fetch(base + path, {
      method,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  }
  return { store, base, api };
}
const rpc = (s, event, payload) =>
  new Promise((resolve, reject) =>
    s.timeout(3000).emit(event, payload, (e, r) => (e ? reject(e) : resolve(r))),
  );

test("Figure normalizer keeps free parts, strips unowned paid parts and unknown values", () => {
  const guest = G.figure({ hat: "crown", hair: "curly", skin: "#b9805a", eyes: "nope", top: "#c2452f" });
  assert.equal(guest.hat, "none");
  assert.equal(guest.hair, "curly");
  assert.equal(guest.skin, "#b9805a");
  assert.equal(guest.eyes, G.figureDefault.eyes);
  assert.equal(guest.top, "#c2452f");
  assert.deepEqual(Object.keys(G.figure(undefined)), Object.keys(G.figureParts));
  assert.equal(G.figure({ hat: { evil: 1 } }).hat, "none");
  assert.equal(G.figure({ hat: "constructor" }, { owned: [] }).hat, "none");
  const owner = G.figure({ hat: "crown" }, { owned: ["fig-hat-crown"] });
  assert.equal(owner.hat, "crown");
});

test("Every paid figure part is a shop item and free parts are never sold", () => {
  for (const [slot, def] of Object.entries(G.figureParts)) {
    for (const [value, price] of Object.entries(def.paid)) {
      const item = G.items.find((i) => i.id === G.figureItem(slot, value));
      assert.ok(item, slot + ":" + value);
      assert.equal(item.price, price);
      assert.equal(item.category, "Figur");
    }
    for (const value of def.free)
      assert.equal(G.items.find((i) => i.id === G.figureItem(slot, value)), undefined);
  }
});

test("Old avatar packs unlock the matching new figure parts and old avatar keys survive", () => {
  const p = { owned: ["avatar-hats", "avatar-outfits"] };
  assert.equal(G.figure({ hat: "cowboy", pattern: "galaxy", acc: "mask" }, p).hat, "cowboy");
  assert.equal(G.figure({ pattern: "galaxy" }, p).pattern, "galaxy");
  assert.equal(G.figure({ acc: "mask" }, p).acc, "none");
  const a = G.avatar({ hat: 4, hair: 2, figure: { hair: "bun" } }, { owned: ["avatar-hats"] });
  assert.equal(a.hat, 4);
  assert.equal(a.hair, 2);
  assert.equal(a.figure.hair, "bun");
});

test("A bought figure part is saved in the account and loaded on every login", async (t) => {
  const { api, store } = await setup(t);
  assert.equal((await api("/api/register", "POST", { username: "Alice" })).status, 200);
  let r = await api("/api/profile", "POST", { avatar: { figure: { hat: "crown", hair: "bun" } } });
  assert.equal(r.status, 200);
  assert.equal(r.data.profile.avatar.figure.hat, "none");
  assert.equal(r.data.profile.avatar.figure.hair, "bun");
  assert.equal((await api("/api/buy", "POST", { id: "fig-hat-crown" })).status, 400);
  const doc = store.data.get("gigPlayers/alice");
  doc.coins = 2500;
  store.data.set("gigPlayers/alice", doc);
  r = await api("/api/buy", "POST", { id: "fig-hat-crown" });
  assert.equal(r.status, 200);
  assert.equal(r.data.profile.coins, 500);
  r = await api("/api/buy", "POST", { id: "fig-hat-crown" });
  assert.equal(r.data.profile.coins, 500, "buying twice costs nothing");
  r = await api("/api/profile", "POST", { avatar: { figure: { hat: "crown", hair: "bun" } } });
  assert.equal(r.data.profile.avatar.figure.hat, "crown");
  const again = (await api("/api/me")).data.profile;
  assert.equal(again.avatar.figure.hat, "crown");
  assert.equal(again.avatar.figure.hair, "bun");
});

test("Players never pay again for parts an old pack already unlocked", async (t) => {
  const { api, store } = await setup(t);
  await api("/api/register", "POST", { username: "Alice" });
  const doc = store.data.get("gigPlayers/alice");
  doc.coins = 3000;
  doc.owned = [...(doc.owned || []), "avatar-hats"];
  store.data.set("gigPlayers/alice", doc);
  const r = await api("/api/buy", "POST", { id: "fig-hat-wizard" });
  assert.equal(r.status, 200);
  assert.equal(r.data.profile.coins, 3000);
});

test("Guests bring their free figure into the lobby, paid parts are stripped", async (t) => {
  const { base } = await setup(t);
  const a = io(base, { transports: ["websocket"], forceNew: true });
  t.after(() => a.close());
  const room = new Promise((resolve) => a.on("room", resolve));
  assert.equal(
    (await rpc(a, "lobby", { action: "create", name: "Mia", avatar: { figure: { hat: "beanie", acc: "mask", top: "#3d6fa3" } } })).ok,
    true,
  );
  const state = await room;
  const me = state.players.find((p) => p.name === "Gast-Mia");
  assert.equal(me.avatar.figure.hat, "beanie");
  assert.equal(me.avatar.figure.acc, "none");
  assert.equal(me.avatar.figure.top, "#3d6fa3");
});
