"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { GAMES } = require("../server");
const round = (ids) => ({ connected: new Set(ids), controls: {} });

test("Wackelturm: the press time decides, perfect sends wind, round runs until everyone is out", () => {
  const game = GAMES.stack,
    g = game.init(["a", "b"]),
    r = round(["a", "b"]);
  // Bei t=0 steht der Block genau über dem Sockel (sin(0) = 0 → Mitte der Bahn)
  g.t = 0.25; // Paket kommt verspätet an
  game.input(g, "a", { action: "drop", at: 0 }, 10000);
  assert.equal(g.players.a.drop.perfect, true);
  assert.equal(g.players.a.combo, 1);
  assert.equal(g.players.b.wind, 1);
  // Ein zu alter Zeitstempel wird auf 0,3 s gekappt
  g.t = 5;
  const before = g.players.b.height;
  game.input(g, "b", { action: "drop", at: -100 }, 10300);
  assert.equal(g.players.b.height + g.players.b.errors, before + 1);
  assert.equal(g.players.b.gust, 1.35);
  // Einer raus: die anderen bauen weiter
  g.players.a.alive = false;
  assert.equal(game.tick(g, 1 / 60, 11000, r), false);
  g.players.b.alive = false;
  assert.equal(game.tick(g, 1 / 60, 11100, r), true);
});

test("Kantensprung: the finish is reachable within the round time without mistakes", () => {
  const game = GAMES.runner;
  for (let i = 0; i < 20; i++) {
    const g = game.init(["a"]);
    assert.ok(g.finish < 100 + 245 * game.seconds - 245 * 3, "Ziel " + g.finish);
  }
});
