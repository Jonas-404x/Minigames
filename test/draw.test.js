"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const GAMES = require("../games");

const round = (ids) => ({ connected: new Set(ids), controls: new Map() });

test("Malheur: drawer picks one of three words only before the first stroke", () => {
  const game = GAMES.draw,
    g = game.init(["a", "b"], 0);
  const v = game.view(g, 100, "a");
  assert.equal(v.options.length, 3);
  assert.equal(new Set(v.options).size, 3);
  assert.equal(game.view(g, 100, "b").options, null);
  assert.equal(game.input(g, "b", { action: "choose", index: 2 }, 200), false);
  assert.equal(game.input(g, "a", { action: "choose", index: 2 }, 200), true);
  assert.equal(g.secret, v.options[2]);
  assert.equal(game.input(g, "a", { action: "choose", index: 7 }, 300), false);
  game.input(g, "a", { action: "stroke", points: [0, 0, 10, 10] }, 400);
  assert.equal(game.input(g, "a", { action: "choose", index: 0 }, 500), false);
  assert.equal(g.secret, v.options[2]);
  assert.equal(game.view(g, 500, "a").options, null);
  const late = game.init(["a", "b"], 0);
  assert.equal(game.input(late, "a", { action: "choose", index: 1 }, 10001), false);
});

test("Malheur: letter hints appear at half and three quarters of the time", () => {
  const game = GAMES.draw,
    g = game.init(["a", "b"], 0);
  g.secret = "Schneemann";
  const shown = (t) => [...game.view(g, t, "b").mask].filter((c) => c !== "_" && c !== " ").length;
  assert.equal(shown(1000), 0);
  assert.equal(shown(23000), 1);
  assert.equal(shown(34000), 2);
  // Gezeigte Buchstaben stimmen mit dem Wort überein
  const mask = game.view(g, 34000, "b").mask;
  [...mask].forEach((c, i) => c !== "_" && assert.equal(c, g.secret[i]));
  g.secret = "Ufo";
  g.hintOrder = null;
  assert.equal(game.view(g, 40000, "b").mask, "___");
});

test("Malheur: a guess one letter off is flagged only for the guesser", () => {
  const game = GAMES.draw,
    g = game.init(["a", "b", "c"], 0);
  g.secret = "Leuchtturm";
  game.input(g, "b", { action: "guess", text: "Leuchturm" }, 1000);
  assert.equal(game.view(g, 1500, "b").close, true);
  assert.equal(game.view(g, 1500, "c").close, false);
  assert.equal(game.view(g, 5000, "b").close, false);
  game.input(g, "c", { action: "guess", text: "Bananenboot" }, 1000);
  assert.equal(game.view(g, 1500, "c").close, false);
  assert.equal(g.guessed.length, 0);
});

test("Malheur: round length covers one 45 s turn per player", () => {
  const game = GAMES.draw,
    g = game.init(["a", "b", "c"], 0),
    r = round(["a", "b", "c"]);
  assert.ok(game.duration(g) * 1000 >= 3 * 48000);
  let now = 0,
    ended = false;
  while (!ended && now < game.duration(g) * 1000) {
    now += 250;
    ended = game.tick(g, 0.25, now, r);
  }
  assert.equal(ended, true);
});

test("Malheur: ein ganz ausgemaltes Blatt passt, Striche kommen gebündelt und lückenlos an", () => {
  const { GAMES } = require("../server"),
    game = GAMES.draw,
    g = game.init(["a", "b"], 1000),
    drawer = g.ids[g.turn],
    other = g.ids.find((id) => id !== drawer);
  let got = [];
  const look = (now) => {
    const v = game.view(g, now, other);
    assert.ok(v.strokeOffset <= got.length, "keine Lücke");
    got.length = v.strokeOffset;
    got.push(...v.strokes);
  };
  let now = 1100;
  for (let i = 0; i < 150; i++) {
    const strokes = Array.from({ length: 60 }, (_, k) => [k, i, k + 5, i, 1, 8]);
    assert.equal(game.input(g, drawer, { action: "stroke", strokes }, now), true);
    look((now += 50));
  }
  assert.equal(got.length, 9000);
  assert.deepEqual(got, g.strokes);
  // Ein neuer Zuschauer bekommt sofort alles, danach ist der Dauerstrom klein
  now += 2000;
  look(now);
  look((now += 600));
  look((now += 600));
  assert.ok(game.view(g, now + 50, other).strokes.length < 200);
  assert.equal(game.input(g, drawer, { action: "stroke", strokes: [[1, 2, 3]] }, now), false);
});
