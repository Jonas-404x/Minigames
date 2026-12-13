"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { io } = require("socket.io-client");
const { createArcade } = require("../server");

test("Size it up: one player can start an unranked training round with random pairs", async (t) => {
  let now = 1000000;
  const arcade = createArcade({ clock: () => now, manual: true });
  await new Promise((r) => arcade.server.listen(0, "127.0.0.1", r));
  const s = io("http://127.0.0.1:" + arcade.server.address().port, { transports: ["websocket"], reconnection: false, forceNew: true });
  t.after(async () => {
    s.disconnect();
    await arcade.close();
  });
  s.on("room", (x) => (s.room = x));
  s.on("state", (x) => (s.state = x));
  await new Promise((r) => s.once("connect", r));
  const call = (e, p) => new Promise((res, rej) => s.timeout(3000).emit(e, p, (err, x) => (err ? rej(err) : res(x))));
  const until = async (f) => {
    for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(f());
  };
  await call("lobby", { action: "create", name: "Solo" });
  await until(() => s.room);
  await call("wish", { game: "sizeup" });
  // Ohne Training bleibt es bei zwei Spielern
  assert.equal((await call("start", { game: "sizeup" })).ok, false);
  const r = await call("start", { game: "sizeup", practice: true });
  assert.equal(r.ok, true, r.error);
  await until(() => s.room.round?.game === "sizeup");
  assert.equal(s.room.round.practice, true);
  for (let i = 0; i < 4 && !s.state?.data?.reference; i++) {
    now += 2000;
    arcade.step(now);
    await new Promise((r) => setTimeout(r, 30));
  }
  await until(() => s.state?.data?.reference);
  assert.equal(s.state.data.own.ranked, false);
  assert.equal(s.state.data.index, 0);
});
