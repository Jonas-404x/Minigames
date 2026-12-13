"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { faker } = require("../party-games");

test("Falschmaler: both turns use different words and the faker only sees the category", () => {
  for (let k = 0; k < 40; k++) {
    const ids = ["a", "b", "c"],
      g = faker.init(ids, 0),
      r = { connected: new Set(ids), controls: {} },
      first = g.topic.word,
      fakeId = g.faker;
    assert.equal(faker.view(g, 0, fakeId).word, null);
    assert.equal(typeof faker.view(g, 0, fakeId).category, "string");
    let now = 0;
    while (g.turn === 0 && now < 200000) {
      now += 500;
      faker.tick(g, 0.5, now, r);
    }
    assert.equal(g.turn, 1);
    assert.notEqual(g.topic.word, first);
  }
});
