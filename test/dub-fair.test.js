"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const V = require("../voice");
const RATE = V.RATE;
// Künstliche Stimme: Silben mit Tonhöhenverlauf und Lautstärke.
function synth(plan, { gain = 1, semis = 0, noise = 0, seed = 1 } = {}) {
  const lead = 0.3,
    total = lead + Math.max(...plan.map((s) => s[0] + s[1])) + 0.3,
    n = Math.round(total * RATE),
    out = new Int16Array(n);
  let phase = 0,
    r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / RATE - lead;
    let v = 0;
    for (const [s, d, f0, f1, loud] of plan)
      if (t >= s && t < s + d) {
        const u = (t - s) / d,
          f = (f0 + (f1 - f0) * u) * 2 ** (semis / 12);
        phase += (2 * Math.PI * f) / RATE;
        for (let h = 1; h <= 6; h++) v += (Math.sin(phase * h) / h) * Math.sin(Math.PI * u) * loud;
      }
    out[i] = Math.max(-32767, Math.min(32767, (v * 0.25 * gain + noise * rnd() * 0.05) * 32767));
  }
  return Buffer.from(out.buffer);
}
const LINE = [[0, 0.25, 180, 220, 1], [0.3, 0.2, 220, 160, 0.7], [0.55, 0.4, 150, 260, 1], [1.05, 0.3, 260, 140, 0.6], [1.45, 0.5, 200, 120, 0.9]];
const OTHER = [[0, 0.5, 120, 120, 0.5], [0.7, 0.15, 300, 300, 1], [0.9, 0.15, 300, 300, 1], [1.2, 0.8, 140, 200, 0.7]];
const score = (pcm) => V.similarity(V.features(synth(LINE)), V.features(pcm)).score;

test("Dub Duell: high voices, quiet takes and room noise are scored fairly", () => {
  const other = score(synth(OTHER));
  for (const [name, pcm] of [
    ["one octave higher", synth(LINE, { semis: 12 })],
    ["child voice, quiet, light noise", synth(LINE, { semis: 12, gain: 0.5, noise: 0.3 })],
    ["quiet", synth(LINE, { gain: 0.3 })],
  ]) {
    const s = score(pcm);
    assert.ok(s >= 800, name + " scores " + s);
    assert.ok(s > other + 400, name + " beats a different line clearly");
  }
  assert.ok(other < 400, "a different line stays low: " + other);
});
