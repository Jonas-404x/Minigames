"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { GAMES } = require("../server");

test("Tastenfieber: wrong submits count as typos, view shows progress and typos", () => {
  const game = GAMES.typing,
    g = game.init(["a", "b"]),
    r = { startsAt: 10000 };
  assert.ok(g.words.length >= 25 && g.words.length <= 40);
  assert.equal(game.input(g, "a", { word: "xyz" }, 12000, r), false);
  assert.equal(game.input(g, "a", { word: "" }, 12000, r), false);
  assert.equal(g.players.a.errors, 1);
  assert.equal(game.input(g, "a", { word: g.words[0] }, 12000, r), true);
  const v = game.view(g);
  assert.deepEqual(v.players.a, { index: 1, chars: g.words[0].length, errors: 1, finishedAt: null });
  assert.match(game.detail(g, "a"), /1 Tippfehler/);
});
