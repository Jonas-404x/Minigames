"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { telephone } = require("../party-games");

test("Bildpost: the reveal gets enough time for every chain and the round length includes it", () => {
  for (const n of [2, 4, 8]) {
    const ids = Array.from({ length: n }, (_, i) => "p" + i),
      g = telephone.init(ids, 0),
      r = { connected: new Set(ids), controls: {} };
    let now = 0;
    while (g.phase !== "gallery" && now < 1e6) {
      now += 500;
      telephone.tick(g, 0.5, now, r);
    }
    assert.equal(g.phase, "gallery");
    const reveal = g.until - now;
    // 1,7 s pro Blatt in jeder Kette, mindestens 30 s
    assert.ok(reveal >= Math.max(30000, n * g.steps * 1700), n + " players");
    assert.ok(telephone.duration(g) * 1000 >= now + reveal, "round lasts until the reveal ends");
  }
});
