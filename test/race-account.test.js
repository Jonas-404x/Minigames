"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { mergeRace } = require("../race-account");
const NOW = 1700000000000;
const merge = (old, input) => mergeRace(old, input, NOW);

test("race keeps unknown cars and tracks and merges appearance by timestamp without mutation", () => {
  const old = merge({}, { at: 20, name: "Alice", name2: "Bob", choice: [{ car: "future_car", color: "#123456", number: 7 }, { car: "car-2" }], paints: { future_car: { color: "#123456", livery: { design: "future", st: { door: "t:A&B" } } } }, race: { track: "new_track", reverse: true }, settings: { gfx: { renderScale: 1.5 }, volume: { music: 0.3 } } });
  const input = { at: 10, name: "Stale", choice: [{ car: "old" }, {}], paints: { future_car: { color: "#000000" }, other: { accent: "#abcdef" } }, race: { laps: 9 }, settings: { sound: false } };
  const before = structuredClone({ old, input });
  const out = merge(old, input);
  assert.equal(out.name, "Alice"); assert.equal(out.name2, "Bob");
  assert.deepEqual(out.choice, old.choice); assert.deepEqual(out.race, old.race); assert.deepEqual(out.settings, old.settings);
  assert.deepEqual(out.paints, { other: { accent: "#abcdef" }, future_car: { color: "#123456", livery: { design: "future", st: { door: "t:A&B" } } } });
  assert.deepEqual({ old, input }, before);
  const next = merge(out, { at: 30, name: "New", paints: { future_car: { color: "#ffffff" } }, settings: { sound: false } });
  assert.equal(next.name, "New"); assert.equal(next.paints.future_car.livery.design, "future");
  assert.equal(next.paints.future_car.color, "#ffffff"); assert.deepEqual(next.settings, { sound: false });
  assert.deepEqual(merge(next, {}), next);
});

test("race best times take the minimum and device statistics only increase, even from stale saves", () => {
  const old = merge({}, { at: 20, best: { future_track: { future_car: 20000, other: 30000 } }, stats: { aaaaaaaaaa: { n: 10, w: 2, p: 4, km: 1.5, t: 60 } } });
  const input = { at: 10, best: { future_track: { future_car: 10000, other: 40000, invalid: 9999, huge: 3600001, nan: NaN, infinity: Infinity }, edge: { future_car: 3600000 } }, stats: { aaaaaaaaaa: { n: 9, w: 3, p: -1, km: Infinity, t: NaN }, bbbbbbbbbb: { n: 1, km: 0.25 }, invalid: { n: 100 } } };
  const out = merge(old, input);
  assert.deepEqual(out.best, { future_track: { future_car: 10000, other: 30000 }, edge: { future_car: 3600000 } });
  assert.deepEqual(out.stats, { aaaaaaaaaa: { n: 10, w: 3, p: 4, km: 1.5, t: 60 }, bbbbbbbbbb: { n: 1, w: 0, p: 0, km: 0.25, t: 0 } });
  assert.deepEqual(merge(out, input), out);
});

test("race rejects unsafe text, reserved keys, nonfinite numbers and excessive nesting", () => {
  const poison = JSON.parse('{"__proto__":{"polluted":true},"constructor":1,"prototype":2,"safe":true}');
  const out = merge({}, { name: "<Alice>", name2: "x".repeat(41), choice: [{ car: "constructor", number: Infinity, color: "red\u007f" }, { car: "new-car", livery: { design: "custom" }, number: "42" }], paints: { prototype: { color: "red" }, "Bad ID": { color: "red" } }, race: { ...poison, deep: { a: 1 }, bad: Infinity, ok: 4, line: "a\nb", quote: "a`b" }, settings: { gfx: { ...poison, nested: { ok: 1, tooDeep: { value: 2 } } }, volume: { music: 0.5 }, unknown: 1 }, best: { constructor: { car: 10000 }, valid: { prototype: 20000 } } });
  assert.equal(out.name, ""); assert.equal(out.name2, ""); assert.deepEqual(out.choice[0], {});
  assert.deepEqual(out.choice[1], { car: "new-car", livery: { design: "custom" }, number: "42" });
  assert.deepEqual(out.race, { safe: true, ok: 4 });
  assert.deepEqual(out.settings, { gfx: { safe: true, nested: { ok: 1 } }, volume: { music: 0.5 } });
  assert.deepEqual(out.paints, {}); assert.deepEqual(out.best, {}); assert.equal({}.polluted, undefined);
  for (const name of ['a"b', "a'b", "a>b", "a\u009fb"]) assert.equal(merge({}, { name }).name, "");
  assert.deepEqual(merge(null, []), merge({}, {}));
  assert.deepEqual(merge({}, { choice: [{ car: "one" }] }).choice, [{}, {}]);
});

test("race timestamps cannot exceed the clock by more than sixty seconds", () => {
  const old = merge({}, { at: NOW, name: "Current" });
  for (const at of [NOW + 60001, Infinity, NaN, -1, "123"])
    assert.equal(merge(old, { at, name: "Invalid" }).name, "Current");
  const out = merge(old, { at: NOW + 60000, name: "Allowed" });
  assert.equal(out.at, NOW + 60000); assert.equal(out.name, "Allowed");
  assert.equal(merge(old, { at: NOW, name: "Tie" }).name, "Tie");
});

test("race bounds cars, tracks, devices and option fields across repeated saves", () => {
  const map = (n, prefix, value) => Object.fromEntries(Array.from({ length: n }, (_, i) => [prefix + i, value]));
  let out = merge({}, { paints: map(100, "car", { color: "red" }), best: map(100, "track", { car0: 10000 }), stats: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [String(i).padStart(10, "0"), { n: 1 }])), race: map(100, "option", true) });
  out = merge(out, { at: 1, paints: { extra: { color: "blue" } }, best: { track0: { extra: 10000, car0: 11000 }, extra: { car0: 10000 } }, stats: { zzzzzzzzzz: { n: 1 }, "0000000000": { n: 2 } } });
  assert.equal(Object.keys(out.paints).length, 40); assert.equal(Object.keys(out.best).length, 40);
  assert.equal(Object.keys(out.stats).length, 24); assert.equal(Object.keys(out.race).length, 40);
  assert.equal(out.best.track0.extra, undefined); assert.equal(out.best.track0.car0, 10000);
  assert.equal(out.stats["0000000000"].n, 2);
  assert.deepEqual(merge(out, { paints: { stale: { color: "red" } } }).paints, out.paints);
  const records = merge({}, { best: { track: map(40, "car", 20000) } });
  const full = merge(records, { at: 1, paints: map(40, "new", { color: "red" }) });
  assert.deepEqual(full.best, records.best);
});
