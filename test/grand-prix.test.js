"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { GAMES } = require("../server"),
  R = require("../public/race-shared");
const game = GAMES.race;
const round = (ids) => ({
  connected: new Set(ids),
  controls: Object.fromEntries(ids.map((id) => [id, {}])),
});

test("Grand Prix: boost pads lie on the road and push a car past the normal top speed", () => {
  for (const id of Object.keys(R.DEFINITIONS)) {
    const track = R.makeTrack(id);
    assert.ok(track.pads.length >= 2, id + " has pads");
    for (const pad of track.pads)
      assert.equal(R.surface(track, pad).onRoad, true, id + " pad on road");
    // Ein Wagen fährt gerade über das erste Feld.
    const pad = track.pads[0],
      heading = Math.atan2(pad.ux, pad.uz),
      p = { ...R.spawn(track, 0), x: pad.x - pad.ux * 6, z: pad.z - pad.uz * 6, heading, speed: 0, vx: Math.sin(heading) * 50, vz: Math.cos(heading) * 50 };
    let top = 0;
    for (let i = 0; i < 90; i++) {
      R.stepCar(p, { throttle: 1, axis: 0 }, 1 / 60, track, 1000 + (i * 1000) / 60);
      top = Math.max(top, Math.hypot(p.vx, p.vz));
    }
    assert.equal(p.pads, 1, id + " counts the pad once");
    assert.ok(top > 54, id + " boost lifts top speed, got " + top.toFixed(1));
  }
});

test("Grand Prix: bots race every track to the finish without help", () => {
  for (const track of Object.keys(R.DEFINITIONS)) {
    const g = game.init(["human"], 10000, { settings: { race: { track, laps: 1, bots: 3 } } }),
      r = round(["human"]);
    assert.deepEqual(Object.keys(g.players), ["human", "bot:1", "bot:2", "bot:3"]);
    for (let i = 0; i < 60 * 150; i++) game.tick(g, 1 / 60, 10000 + (i * 1000) / 60, r);
    for (const id of ["bot:1", "bot:2", "bot:3"])
      assert.equal(g.players[id].finished, true, track + " " + id);
    // Der Mensch stand nur herum: Platz 4, und das steht im Detail.
    assert.equal(g.players.human.place, 4);
    assert.match(game.detail(g, "human"), /^Platz 4 von 4 · /);
  }
});

test("Grand Prix: a bot finishing does not start the closing timer for the humans", () => {
  const g = game.init(["a", "b"], 10000, { settings: { race: { track: "coast", laps: 1, bots: 1 } } }),
    r = round(["a", "b"]);
  let now = 10000;
  for (let i = 0; i < 60 * 150 && !g.players["bot:1"].finished; i++) game.tick(g, 1 / 60, (now = 10000 + (i * 1000) / 60), r);
  assert.equal(g.players["bot:1"].finished, true);
  assert.equal(g.finishAt, null);
  assert.equal(game.tick(g, 1 / 60, now + 20000, r), false, "race keeps going for the humans");
});

test("Grand Prix: driving close behind another car gives slipstream, side by side does not", () => {
  const g = game.init(["lead", "chase"], 10000, { settings: { race: { track: "coast", laps: 1, collisions: false } } }),
    r = round(["lead", "chase"]),
    s = g.track.segments[3],
    h = Math.atan2(s.dx, s.dz),
    put = (p, back, side) =>
      Object.assign(p, {
        x: s.x - Math.sin(h) * back + Math.cos(h) * side,
        z: s.z - Math.cos(h) * back - Math.sin(h) * side,
        heading: h,
        vx: Math.sin(h) * 30,
        vz: Math.cos(h) * 30,
        speed: 30,
      });
  put(g.players.lead, 0, 0);
  put(g.players.chase, 9, 0);
  game.tick(g, 1 / 60, 20000, r);
  assert.ok(g.players.chase.draftUntil > 20000, "chaser drafts");
  assert.ok(!(g.players.lead.draftUntil > 20000), "leader does not");
  put(g.players.lead, 0, 0);
  put(g.players.chase, 0, 5);
  game.tick(g, 1 / 60, 30000, r);
  assert.ok(!(g.players.chase.draftUntil > 30000), "side by side gives nothing");
});

test("Grand Prix: bots setting is clamped to 0–3", () => {
  const g = game.init(["a"], 0, { settings: { race: { bots: 9 } } });
  assert.equal(Object.keys(g.players).length, 4);
  const none = game.init(["a"], 0, { settings: { race: { bots: "x" } } });
  assert.equal(Object.keys(none.players).length, 1);
});

test("Grand Prix: the verge beside the asphalt does not brake, only the grass does, and no track has a shortcut", () => {
  for (const id of Object.keys(R.DEFINITIONS)) {
    const track = R.makeTrack(id);
    assert.equal(track.shortcuts.length, 0, id + " has no shortcut");
    const s = track.segments[20],
      nx = s.dz / s.length,
      nz = -s.dx / s.length,
      heading = Math.atan2(s.dx, s.dz);
    const drive = (off) => {
      const p = { ...R.spawn(track, 0), x: s.x + nx * off, z: s.z + nz * off, heading, vx: Math.sin(heading) * 30, vz: Math.cos(heading) * 30 };
      R.stepCar(p, { throttle: 1, axis: 0 }, 1 / 60, track, 1000);
      return p;
    };
    const road = drive(0),
      verge = drive(track.width / 2 + R.VERGE - 0.5),
      grass = drive(track.width / 2 + R.VERGE + 4);
    assert.equal(verge.offroad, false, id + " verge counts as track");
    assert.ok(Math.abs(verge.speed - road.speed) < 0.01, id + " verge keeps speed");
    assert.equal(grass.offroad, true, id + " grass is offroad");
    assert.ok(grass.speed < road.speed, id + " grass slows down");
  }
});

test("Grand Prix: driving wide on the verge through every corner still counts laps and the leader is placed first", () => {
  for (const id of Object.keys(R.DEFINITIONS)) {
    const g = game.init(["wide", "slow"], 0, { settings: { race: { track: id, laps: 1, collisions: false } } }),
      r = round(["wide", "slow"]),
      segs = g.track.segments,
      off = g.track.width / 2 + R.VERGE - 0.4;
    // Beide werden Stück für Stück am äußersten Rand entlanggeschoben, "slow" halb so weit.
    const place = (p, k, side) => {
      const s = segs[(segs.length - 4 + k) % segs.length],
        nx = s.dz / s.length,
        nz = -s.dx / s.length;
      Object.assign(p, { x: s.x + nx * off * side, z: s.z + nz * off * side, heading: Math.atan2(s.dx, s.dz), vx: 0, vz: 0 });
    };
    for (let k = 0; k <= segs.length + 8 && !g.players.wide.finished; k++) {
      place(g.players.wide, k, k % 40 < 20 ? 1 : -1);
      place(g.players.slow, Math.floor(k / 2), -1);
      game.tick(g, 1 / 60, 1000 + k * 50, r);
    }
    assert.equal(g.players.wide.finished, true, id + " lap counted on the verge");
    assert.equal(g.players.wide.place, 1, id);
    assert.equal(g.players.slow.place, 2, id);
  }
});
