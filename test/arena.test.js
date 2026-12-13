"use strict";
// Kuppelkrawall: Regeln, Randfälle und Robustheit.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const arena = require("../arena"),
  A = require("../public/arena-shared"),
  { GAMES } = require("../server");

const STEP = 1000 / 60;
function round(connected) {
  return { controls: {}, connected: new Set(connected) };
}
// Lässt das Spiel laufen, bis pred() wahr ist oder die Zeit abläuft.
function run(g, r, from, ms, pred = () => false, each = () => {}) {
  let now = from;
  for (let i = 0; i < ms / STEP; i++) {
    now += STEP;
    each(now);
    if (arena.tick(g, STEP / 1000, now, r)) return { now, ended: true };
    if (pred(g, now)) return { now, ended: false };
  }
  return { now, ended: false };
}
const finiteState = (g) =>
  Object.values(g.players).every((p) => ["x", "y", "vx", "vy", "kx", "ky", "aim"].every((k) => Number.isFinite(p[k])));

test("Kuppelkrawall is registered with sane metadata", () => {
  assert.equal(GAMES.arena, arena);
  assert.equal(arena.minPlayers, 1);
  assert.ok(arena.duration() * 1000 > A.ROUNDS * (A.READY_MS + A.ROUND_MAX_MS + A.ROUND_END_MS) + (A.ROUNDS - 1) * A.PICK_MS);
});

test("A full match with bots always ends after 7 rounds with finite state", () => {
  for (const seed of [1, 2, 3, 42, 999]) {
    const g = arena.init(["h1"], 0, { seed, settings: { arena: { bots: 3 } } });
    const r = round(["h1"]);
    const res = run(g, r, 0, 900000);
    assert.equal(res.ended, true, "seed " + seed);
    assert.equal(g.winners.length, A.ROUNDS);
    assert.ok(finiteState(g));
    const total = Object.values(g.players).reduce((s, p) => s + p.points, 0);
    const expected = g.winners.reduce((s, w, i) => s + (w ? (i === A.ROUNDS - 1 ? 2 : 1) : 0), 0);
    assert.equal(total, expected);
  }
});

test("Same seed and same inputs give the same match", () => {
  const play = () => {
    const g = arena.init(["a", "b"], 0, { seed: 7, settings: { arena: { bots: 2 } } });
    const r = round(["a", "b"]);
    r.controls.a = { axis: 1, throttle: 0.3, target: 0.1 };
    r.controls.b = { axis: -0.5, throttle: -1, target: 0.6 };
    run(g, r, 0, 20000, () => false, (now) => {
      if (Math.floor(now) % 400 < STEP) arena.input(g, "a", { action: "shoot", aim: 0.25 }, now);
    });
    return JSON.stringify(arena.view(g, 20000));
  };
  assert.equal(play(), play());
});

test("Bad and spammed inputs are ignored safely", () => {
  const g = arena.init(["a", "b"], 0, { seed: 3 });
  const r = round(["a", "b"]);
  for (const bad of [null, 5, "x", {}, { action: "nope" }, { action: "shoot", aim: NaN }, { action: "dash", mx: Infinity, my: "x" }, { action: "pick", trick: "__proto__" }])
    arena.input(g, "a", bad, 10);
  assert.ok(finiteState(g));
  assert.equal(arena.input(g, "bot:1", { action: "shoot" }, 10), false);
  assert.equal(arena.input(g, "ghost", { action: "shoot" }, 10), false);
  let ok = 0;
  for (let i = 0; i < 50; i++) if (arena.input(g, "a", { action: "shoot", aim: 0.5 }, 20)) ok++;
  assert.equal(ok, 0, "cooldown already running from the NaN-aim shot");
  r.controls.a = { axis: NaN, throttle: Infinity, target: NaN };
  run(g, r, 20, 2000);
  assert.ok(finiteState(g));
});

test("A player who disconnects drops out and the round still ends", () => {
  const g = arena.init(["a", "b", "c"], 0, { seed: 5 });
  const r = round(["a", "b", "c"]);
  run(g, r, 0, 500);
  r.connected.delete("c");
  run(g, r, 500, 100);
  assert.equal(g.players.c.gone, true);
  assert.equal(g.players.c.alive, false);
  // a läuft vom Brett: b gewinnt die Runde
  r.controls.a = { axis: -1, throttle: 0, target: 0 };
  const res = run(g, r, 600, 20000, (x) => x.phase === "end");
  assert.equal(g.phase, "end");
  assert.equal(g.winners[0], "b");
  assert.equal(g.players.b.points, 1);
  // Trickwahl wartet nicht auf den Getrennten
  run(g, r, res.now, A.ROUND_END_MS + 200, (x) => x.phase === "pick");
  assert.equal(g.phase, "pick");
  assert.equal(g.offers.c, undefined);
});

test("A player who reconnects plays again from the next round", () => {
  const g = arena.init(["a", "b", "c"], 0, { seed: 21 });
  const r = round(["a", "b", "c"]);
  run(g, r, 0, 300);
  r.connected.delete("c");
  run(g, r, 300, 100);
  assert.equal(g.players.c.alive, false);
  r.connected.add("c");
  let res = run(g, r, 400, 100);
  assert.equal(g.players.c.gone, false);
  assert.equal(g.players.c.alive, false, "stays out for the current round");
  g.players.a.x = -1;
  res = run(g, r, res.now, 20000, (x) => x.phase === "pick");
  assert.equal(g.phase, "pick");
  assert.equal(g.offers.c.length, 3);
  res = run(g, r, res.now, A.PICK_MS + 500, (x) => x.phase === "ready");
  assert.equal(g.players.c.alive, true);
  assert.ok(A.solid(g.players.c.x, g.players.c.y, 0));
});

test("If the last players fall in the same tick nobody wins the round", () => {
  const g = arena.init(["a", "b"], 0, { seed: 9 });
  const r = round(["a", "b"]);
  g.players.a.x = -1;
  g.players.b.x = A.W + 1;
  arena.tick(g, STEP / 1000, STEP, r);
  assert.equal(g.phase, "end");
  assert.deepEqual(g.winners, [null]);
  assert.equal(g.players.a.points + g.players.b.points, 0);
});

test("Rings collapse from outside in and the centre never collapses", () => {
  const t3 = A.collapseAt(3) + 1;
  for (let cx = 0; cx < A.W; cx++)
    for (let cy = 0; cy < A.H; cy++)
      assert.equal(A.solid(cx + 0.5, cy + 0.5, t3), A.ringOf(cx, cy) === A.MAX_RING, cx + "," + cy);
  assert.equal(A.solid(8.5, 5.5, 1e12), true);
  assert.equal(A.solid(0.5, 0.5, A.collapseAt(0) - 1), true);
  assert.equal(A.solid(0.5, 0.5, A.collapseAt(0)), false);
  assert.equal(A.solid(-0.1, 3, 0), false);
});

test("Trick pick: timeout auto-picks, bots pick at once, tricks apply", () => {
  const g = arena.init(["a", "b"], 0, { seed: 11, settings: { arena: { bots: 1 } } });
  const r = round(["a", "b"]);
  g.players.a.x = -1;
  g.players["bot:1"].x = -1;
  let res = run(g, r, 0, 10000, (x) => x.phase === "pick");
  assert.equal(g.phase, "pick");
  assert.equal(g.offers.a.length, 3);
  assert.ok(g.picked["bot:1"]);
  const wanted = g.offers.b[1];
  assert.equal(arena.input(g, "b", { action: "pick", trick: wanted }, res.now), true);
  assert.equal(arena.input(g, "b", { action: "pick", trick: g.offers.b[0] }, res.now), false, "only one pick");
  assert.equal(arena.input(g, "a", { action: "pick", trick: "not-offered" }, res.now), false);
  res = run(g, r, res.now, A.PICK_MS + 500, (x) => x.phase === "ready");
  assert.equal(g.phase, "ready");
  assert.equal(g.round, 2);
  const has = (p, t) => p.passives.includes(t) || p.active === t;
  assert.ok(has(g.players.b, wanted));
  assert.ok(has(g.players.a, g.offers.a[0]), "a got the first offer on timeout");
  // Letzter Platz bekommt den Rettungsring
  assert.equal(g.players.b.rescue, false);
  assert.equal(g.players.a.rescue, true);
});

test("Rescue saves the last place once per round", () => {
  const g = arena.init(["a", "b"], 0, { seed: 12 });
  const r = round(["a", "b"]);
  g.players.a.rescue = true;
  g.players.a.x = -1;
  arena.tick(g, STEP / 1000, STEP, r);
  assert.equal(g.players.a.alive, true);
  assert.equal(g.players.a.rescue, false);
  assert.ok(A.solid(g.players.a.x, g.players.a.y, 0));
  g.players.a.x = -1;
  arena.tick(g, STEP / 1000, STEP * 2, r);
  assert.equal(g.players.a.alive, false);
});

test("The final round counts double and score ranks by points, then KOs", () => {
  const g = arena.init(["a", "b"], 0, { seed: 13 });
  const r = round(["a", "b"]);
  g.round = A.ROUNDS;
  g.players.b.x = -1;
  arena.tick(g, STEP / 1000, STEP, r);
  assert.equal(g.players.a.points, 2);
  const res = run(g, r, STEP, A.ROUND_END_MS + 200);
  assert.equal(res.ended, true);
  assert.ok(arena.score(g, "a") > arena.score(g, "b"));
  g.players.b.points = 2;
  g.players.b.kos = 3;
  assert.ok(arena.score(g, "b") > arena.score(g, "a"));
  assert.match(arena.detail(g, "b"), /2 Punkte · 3 KOs/);
});

test("Shots push, count hits and credit a KO when the target falls soon after", () => {
  const g = arena.init(["a", "b"], 0, { seed: 14 });
  const r = round(["a", "b"]);
  Object.assign(g.players.a, { x: 1.6, y: 5.5 });
  Object.assign(g.players.b, { x: 1.0, y: 5.5 });
  // a schießt nach links auf b, b steht am Rand
  assert.equal(arena.input(g, "a", { action: "shoot", aim: 0.5 }, 0), true);
  run(g, r, 0, 1500, (x) => !x.players.b.alive);
  assert.equal(g.players.a.hits, 1);
  assert.equal(g.players.b.alive, false);
  assert.equal(g.players.a.kos, 1);
});

test("Bots are never part of the reward roster", () => {
  const g = arena.init(["a"], 0, { seed: 15, settings: { arena: { bots: 3 } } });
  assert.deepEqual(g.humans, ["a"]);
  assert.equal(Object.keys(g.players).length, 4);
  assert.equal(arena.input(g, "bot:2", { action: "dash" }, 0), false);
  const g2 = arena.init(["a"], 0, { settings: { arena: { bots: 99 } } });
  assert.equal(Object.keys(g2.players).length, 4, "max 3 bots");
});

test("Solo practice without bots does not end instantly", () => {
  const g = arena.init(["a"], 0, { seed: 16 });
  const r = round(["a"]);
  run(g, r, 0, 3000);
  assert.equal(g.phase, "play");
});

test("Socket: solo practice with bots, controls reach the game, party mode skips Kuppelkrawall", { timeout: 20000 }, async (t) => {
  const { createArcade } = require("../server");
  const { io } = require("socket.io-client");
  let now = 1000000;
  const arcade = createArcade({ clock: () => now, manual: true });
  await new Promise((resolve) => arcade.server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + arcade.server.address().port, sockets = [];
  t.after(async () => {
    sockets.forEach((s) => s.disconnect());
    await arcade.close();
  });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(f) {
    for (let i = 0; i < 200 && !f(); i++) await pause(5);
    assert.ok(f(), "expected socket state");
  }
  async function connect() {
    const s = io(url, { forceNew: true, reconnection: false, transports: ["websocket"] });
    sockets.push(s);
    s.on("room", (x) => (s.room = x));
    s.on("state", (x) => (s.state = x));
    await new Promise((r) => s.once("connect", r));
    return s;
  }
  const call = (s, e, p) => new Promise((res, rej) => s.timeout(3000).emit(e, p, (err, r) => (err ? rej(err) : res(r))));
  const step = (ms) => {
    for (let i = 0; i < ms; i += 50) {
      now += 50;
      arcade.step(now);
    }
  };
  const a = await connect();
  await call(a, "lobby", { action: "create", name: "Jonas" });
  await until(() => a.room);
  assert.equal((await call(a, "settings", { arena: { bots: 2 } })).ok, true);
  assert.equal((await call(a, "wish", { game: "arena" })).ok, true);
  assert.equal((await call(a, "start", { game: "arena", practice: true })).ok, true);
  step(4000);
  await until(() => a.state?.data?.players && a.room.phase === "playing");
  const me = () => a.state.data.players.find((p) => p.id === a.id);
  assert.equal(a.state.data.players.length, 3);
  assert.equal(a.state.data.players.filter((p) => p.bot).length, 2);
  const x0 = me().x;
  for (let i = 0; i < 10; i++) {
    await call(a, "input", { kind: "controls", roundId: a.room.round.id, axis: 1, throttle: 0, target: 0, seq: i + 1 });
    step(60);
  }
  await until(() => me().x > x0 + 0.5 && me().seq >= 1);
  const shot = await call(a, "input", { action: "shoot", aim: 0.5, roundId: a.room.round.id });
  assert.equal(shot.ok, true);

  // Party: Kuppelkrawall darf nicht in der Playlist landen.
  const b = await connect();
  await call(b, "lobby", { action: "create", name: "Mia" });
  await until(() => b.room);
  const c = await connect();
  await call(c, "lobby", { action: "join", code: b.room.code, name: "Tom" });
  await until(() => b.room.players.length === 2);
  assert.equal((await call(b, "settings", { mode: "party", playlist: ["arena"] })).ok, true);
  await call(b, "wish", { game: "click" });
  await call(c, "ready", { ready: true });
  const res = await call(b, "start", { game: "click" });
  assert.equal(res.ok, false);
  assert.match(res.error, /Playlist/);
});

test("Socket: a short connection drop in a 2-player match waits for the player instead of ending it", { timeout: 30000 }, async (t) => {
  const { createArcade } = require("../server");
  const { io } = require("socket.io-client");
  let now = 1000000;
  const arcade = createArcade({ clock: () => now, manual: true });
  await new Promise((resolve) => arcade.server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + arcade.server.address().port, sockets = [];
  t.after(async () => {
    sockets.forEach((s) => s.disconnect());
    await arcade.close();
  });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(f) {
    for (let i = 0; i < 400 && !f(); i++) await pause(5);
    assert.ok(f(), "expected socket state");
  }
  async function connect() {
    const s = io(url, { forceNew: true, reconnection: false, transports: ["websocket"] });
    sockets.push(s);
    s.notices = [];
    s.on("room", (x) => (s.room = x));
    s.on("state", (x) => (s.state = x));
    s.on("notice", (x) => s.notices.push(x));
    await new Promise((r) => s.once("connect", r));
    return s;
  }
  const call = (s, e, p) => new Promise((res, rej) => s.timeout(3000).emit(e, p, (err, r) => (err ? rej(err) : res(r))));
  const step = (ms) => {
    for (let i = 0; i < ms; i += 50) {
      now += 50;
      arcade.step(now);
    }
  };
  async function match() {
    const a = await connect(), b = await connect();
    await call(a, "lobby", { action: "create", name: "Jonas" });
    await until(() => a.room);
    await call(b, "lobby", { action: "join", code: a.room.code, name: "Mia" });
    await until(() => a.room.players.length === 2);
    assert.equal((await call(a, "wish", { game: "arena" })).ok, true);
    await call(b, "ready", { ready: true });
    assert.equal((await call(a, "start", { game: "arena" })).ok, true);
    step(4000);
    await until(() => a.room.phase === "playing" && a.state?.data?.players);
    return [a, b];
  }

  // Fall 1: Mia ist kurz weg und kommt zurück. Die Partie läuft weiter, sie spielt ab der nächsten Runde mit.
  const [a, b] = await match();
  const mia = b.id;
  b.io.reconnectionDelay(10);
  b.io.reconnectionDelayMax(50);
  b.io.reconnection(true);
  b.io.engine.close();
  await until(() => a.room.players.length === 1);
  step(1000);
  assert.equal(a.room.phase, "playing");
  await until(() => b.connected && b.recovered);
  assert.equal(b.id, mia);
  await until(() => a.room.players.length === 2);
  const round0 = a.state.data.round;
  for (let i = 0; i < 80 && !(a.state.data.round > round0 && a.state.data.phase === "play"); i++) {
    step(500);
    await pause(2);
  }
  assert.equal(a.room.phase, "playing");
  assert.ok(a.state.data.round > round0);
  assert.equal(a.state.data.players.find((p) => p.id === mia).alive, true);
  step(16000);
  assert.equal(a.room.phase, "playing");
  assert.ok(!a.notices.some((n) => /abgebrochen/.test(n)));

  // Fall 2: Tom kommt nicht zurück. Nach der Wartezeit endet die Runde mit Hinweis.
  const [c, d] = await match();
  d.io.engine.close();
  await until(() => c.room.players.length === 1);
  // Tom lädt die Seite neu: neue Verbindung, neue Id. Das zählt nicht als Rückkehr.
  const e = await connect();
  await call(e, "lobby", { action: "join", code: c.room.code, name: "Tom" });
  await until(() => c.room.players.length === 2);
  step(10000);
  await pause(20);
  assert.equal(c.room.phase, "playing");
  step(6000);
  await until(() => c.room.phase === "lobby");
  await until(() => c.notices.some((n) => /abgebrochen/.test(n)));
  assert.equal(c.room.players.length, 2);

  // Fall 3: Jemand fällt kurz vor Spielende weg und kommt nicht zurück. Die Partie
  // endet normal; danach darf in der Lobby kein falscher Abbruch mehr kommen.
  const [g, h] = await match();
  for (let i = 0; i < 1800 && !(g.state.data.round === 7 && g.state.data.phase === "end"); i++) {
    step(500);
    await pause(2);
  }
  assert.equal(g.state.data.round, 7);
  assert.equal(g.state.data.phase, "end");
  h.io.engine.close();
  await until(() => g.room.players.length === 1);
  for (let i = 0; i < 200 && g.room.phase !== "lobby"; i++) {
    step(500);
    await pause(2);
  }
  assert.equal(g.room.phase, "lobby");
  assert.ok(g.room.lastResult?.rows?.length >= 1);
  const before = g.notices.length;
  step(20000);
  await pause(30);
  assert.equal(g.room.phase, "lobby");
  assert.ok(!g.notices.slice(before).some((n) => /abgebrochen/.test(n)));
});
