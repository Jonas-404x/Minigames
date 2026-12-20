"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { mergeRace } = require("../race-account");
const NOW = 1700000000000;
const merge = (old, input) => mergeRace(old, input, NOW);
const device = "aaaaaaaaaa";
const raceId = (at, dev = device) => `${dev}-${at.toString(36)}`;
const logged = log => ({ log });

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

test("race log merges every counter by maximum independently of save time and keeps legacy saves", () => {
  const keys = ["t", "km", "n", "f", "w", "p", "laps", "clean", "top", "pit", "resets", "over", "off", "best"];
  const z = Object.fromEntries(keys.map((key, i) => [key, i + 1]));
  const larger = Object.fromEntries(keys.map((key, i) => [key, i + 2]));
  const a = { at: NOW, log: { dev: { [device]: { first: 20, last: 40, all: z, tracks: { future_track: z }, cars: { future_car: z }, modes: { single: z }, days: { "2023-11-14": 12 } } } } };
  const b = { at: -1, log: { dev: { [device]: { first: 10, last: 30, all: larger, tracks: { future_track: larger }, cars: { future_car: larger }, modes: { single: larger }, days: { "2023-11-14": 15 } }, bbbbbbbbbb: { all: { t: 10 } } } } };
  const before = structuredClone({ a, b });
  const out = merge(a, b), d = out.log.dev[device];
  assert.deepEqual(out.log, merge(b, a).log);
  assert.deepEqual(d, { first: 10, last: 40, all: larger, tracks: { future_track: larger }, cars: { future_car: larger }, modes: { single: larger }, days: { "2023-11-14": 15 } });
  assert.deepEqual(merge(out, b), out);
  for (const log of [undefined, null, [], {}, { dev: null, races: null }]) {
    const input = log === undefined ? { at: NOW + 1, name: "Legacy" } : { log };
    assert.deepEqual(merge(out, input).log, out.log);
  }
  assert.equal(Object.hasOwn(merge({}, {}), "log"), false);
  assert.deepEqual({ a, b }, before);
});

test("race log validates counters, IDs, dates, timestamps and known keys at every level", () => {
  const poison = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"t":1},"prototype":{"t":1}}');
  const log = { ...poison, total: { t: 1 }, favoriteCar: "car", dev: { ...poison,
    bad: { all: { t: 1 } }, AAAAAAAAAA: { all: { t: 1 } }, bbbbbbbbbb: [],
    [device]: { ...poison, first: NOW + 60000, last: NOW + 60001, extra: 1,
      all: { ...poison, t: 3155760000, km: 1e10, n: 1e9, top: 2000, f: -1, w: Infinity, p: NaN, laps: "1", clean: null, pit: 1e9 + 1, resets: {}, over: [], off: true, best: 1e9 + 1, unknown: 2 },
      tracks: { ...poison, "Bad ID": { t: 1 }, ["x".repeat(25)]: { t: 1 }, future_track: { t: 0 }, bad: 4 },
      cars: { ...poison, future_car: { km: 0.25, top: 2001 } },
      modes: { single: { t: 1 }, trial: { t: 2 }, split: { t: 3 }, online: { t: 4 }, unknown: { t: 5 } },
      days: { ...poison, "2024-02-29": 86400, "2023-02-29": 1, "2024-02-30": 1, "2024-13-01": 1, "2024-1-01": 1, "2024-01-00": 1, "2024-01-01": 86401, "2024-01-02": -1, "2024-01-03": Infinity, "2024-01-04": 0 } } }, races: [] };
  const out = merge({}, logged(log)).log;
  assert.deepEqual(Object.keys(out), ["dev", "races"]);
  assert.deepEqual(Object.keys(out.dev), [device]);
  assert.deepEqual(out.dev[device], { first: NOW + 60000,
    all: { t: 3155760000, km: 1e10, n: 1e9, top: 2000 }, tracks: { future_track: { t: 0 } }, cars: { future_car: { km: 0.25 } },
    modes: { online: { t: 4 }, single: { t: 1 }, split: { t: 3 }, trial: { t: 2 } }, days: { "2024-02-29": 86400, "2024-01-04": 0 } });
  for (const value of [-1, NaN, Infinity, "1", NOW + 60001])
    assert.deepEqual(merge({}, logged({ dev: { [device]: { first: value, last: value } } })).log.dev[device], {});
  assert.equal({}.polluted, undefined);
});

test("race log rejects values above each lifetime counter limit", () => {
  const limits = { t: 3155760000, km: 1e10, n: 1e9, f: 1e9, w: 1e9, p: 1e9, laps: 1e9, clean: 1e9, top: 2000, pit: 1e9, resets: 1e9, over: 1e9, off: 1e9, best: 1e9 };
  for (const bad of [limit => limit + 1, () => -1, () => NaN, () => Infinity, () => "1"]) {
    const all = Object.fromEntries(Object.entries(limits).map(([key, limit]) => [key, bad(limit)]));
    assert.deepEqual(merge({}, logged({ dev: { [device]: { all } } })).log.dev[device].all, {});
  }
  assert.deepEqual(merge({}, logged({ dev: { [device]: { all: limits } } })).log.dev[device].all, limits);
});

test("race log unions races by id with deterministic conflicts, ties and independent field validation", () => {
  const a = logged({ races: [{ id: raceId(10), at: 20, mode: "single", track: "track_a", car: "car_b", pos: 2, of: 4, laps: 3, ms: 50000, best: 10000, km: 2.5, dnf: false }, { id: raceId(20), at: 20 }] });
  const b = logged({ races: [{ id: raceId(10), at: 15, mode: "trial", track: "track_b", car: "car_a", pos: 1, ms: 40000, dnf: true }, { id: raceId(10), km: 3 }] });
  const before = structuredClone({ a, b });
  const out = merge(a, b).log;
  assert.deepEqual(out, merge(b, a).log);
  assert.deepEqual(out, merge(logged(out), b).log);
  assert.deepEqual(out.races, [{ id: raceId(20), at: 20 }, { id: raceId(10), at: 20, mode: "trial", track: "track_b", car: "car_b", pos: 2, of: 4, laps: 3, ms: 50000, best: 10000, km: 3, dnf: true }]);
  assert.deepEqual({ a, b }, before);
  const invalid = { id: raceId(30), at: NOW + 60001, mode: "unknown", track: "constructor", car: "Bad ID", pos: 0.5, of: 1001, laps: -1, ms: Infinity, best: NaN, km: "4", dnf: 1, unknown: true };
  const races = [invalid, null, [], { id: "bad" }, { id: "AAAAAAAAAA-1" }, { id: `${device}-01` }, { id: raceId(NOW + 60001) }, { id: `${device}-${"z".repeat(12)}` }];
  assert.deepEqual(merge({}, logged({ races })).log.races, [{ id: raceId(30) }]);
  const limits = { at: NOW + 60000, pos: 1000, of: 1000, laps: 1e6, ms: 604800000, best: 3600000, km: 1e6 };
  const record = { id: raceId(NOW + 60000), ...limits, mode: "online", track: "future_track", car: "future_car", dnf: false };
  assert.deepEqual(merge({}, logged({ races: [record] })).log.races, [record]);
  for (const [key, limit] of Object.entries(limits)) {
    const result = merge({}, logged({ races: [{ id: raceId(1), [key]: limit + 1 }] })).log.races[0];
    assert.deepEqual(result, { id: raceId(1) });
  }
});

test("race log applies deterministic collection limits and retains the newest days and races", () => {
  const map = (n, key, val) => Object.fromEntries(Array.from({ length: n }, (_, i) => [key(i), val(i)]));
  const days = map(75, i => new Date(Date.UTC(2023, 0, i + 1)).toISOString().slice(0, 10), i => i);
  const races = Array.from({ length: 75 }, (_, i) => ({ id: raceId(i), at: i }));
  const d = { tracks: map(45, i => `track${i.toString().padStart(2, "0")}`, () => ({ n: 1 })), cars: map(45, i => `car${i.toString().padStart(2, "0")}`, () => ({ t: 1 })), days };
  const a = logged({ dev: map(30, i => i.toString().padStart(10, "0"), () => d), races });
  const b = logged({ dev: { "0000000000": { tracks: { track00: { n: 2 } }, days: { "2023-01-16": 100 } } }, races: [{ id: raceId(74), km: 10 }] });
  const out = merge(a, b).log;
  assert.deepEqual(out, merge(b, a).log);
  assert.equal(Object.keys(out.dev).length, 24);
  assert.equal(Object.keys(out.dev["0000000000"].tracks).length, 40);
  assert.equal(Object.keys(out.dev["0000000000"].cars).length, 40);
  assert.equal(out.dev["0000000000"].tracks.track00.n, 2);
  assert.equal(Object.keys(out.dev["0000000000"].days).length, 60);
  assert.equal(out.dev["0000000000"].days["2023-01-15"], undefined);
  assert.equal(out.dev["0000000000"].days["2023-01-16"], 100);
  assert.equal(out.races.length, 60);
  assert.equal(out.races[0].id, raceId(74)); assert.equal(out.races[59].id, raceId(15));
  assert.deepEqual(merge(logged(out), b).log, out);
});

test("fully populated race log with legacy data stays below 900 kB including Firestore overhead", () => {
  const map = (n, key, value) => Object.fromEntries(Array.from({ length: n }, (_, i) => [key(i), value]));
  const maxId = i => String(i).padStart(24, "x");
  const z = { t: 3155760000, km: 1e10, n: 1e9, f: 1e9, w: 1e9, p: 1e9, laps: 1e9, clean: 1e9, top: 2000, pit: 1e9, resets: 1e9, over: 1e9, off: 1e9, best: 1e9 };
  const d = { first: NOW, last: NOW, all: z, tracks: map(40, maxId, z), cars: map(40, maxId, z), modes: Object.fromEntries(["single", "trial", "split", "online"].map(key => [key, z])), days: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [new Date(Date.UTC(2023, 0, i + 1)).toISOString().slice(0, 10), 86400])) };
  const unicode = "\u0800".repeat(40);
  const opts = map(40, i => unicode.slice(1) + i, unicode);
  const record = { at: NOW, mode: "online", track: maxId(0), car: maxId(0), pos: 1000, of: 1000, laps: 1e6, ms: 604800000, best: 3600000, km: 1e6, dnf: true };
  const out = merge({}, { name: unicode, name2: unicode, choice: [{ car: maxId(0), livery: opts }, { car: maxId(1), livery: opts }], paints: map(40, maxId, { color: unicode, accent: unicode, livery: opts }), best: map(40, maxId, map(40, maxId, 3600000)), stats: map(24, i => String(i).padStart(10, "0"), { n: 1e100, w: 1e100, p: 1e100, km: 1e100, t: 1e100 }), race: opts, settings: { gfx: opts, view: opts, sound: opts }, log: { dev: map(24, i => String(i).padStart(10, "0"), d), races: Array.from({ length: 60 }, (_, i) => ({ id: raceId(i), ...record })) } });
  // Conservative storage estimate: field names are UTF-8 + 1, numbers are
  // eight bytes; allow 32 extra bytes per map/array and 1 kB document metadata.
  const size = value => typeof value === "string" ? Buffer.byteLength(value) + 1
    : typeof value === "number" ? 8 : typeof value === "boolean" ? 1
    : Array.isArray(value) ? 32 + value.reduce((n, v) => n + size(v), 0)
    : 32 + Object.entries(value).reduce((n, [k, v]) => n + Buffer.byteLength(k) + 1 + size(v), 0);
  assert.ok(size(out) + 1024 < 900000, `Firestore estimate: ${size(out) + 1024}`);
  assert.ok(Buffer.byteLength(JSON.stringify(out)) < 900000);
});

test("race POST accepts 160 kB locally and preserves log in the Firestore transaction", async () => {
  const { Readable } = require("node:stream");
  const routes = {};
  let saved = merge({}, logged({ dev: { [device]: { all: { t: 123 } } } }));
  let written;
  require("../race-account")({
    app: { get: (path, ...handlers) => { routes.get = handlers; }, post: (path, ...handlers) => { routes.post = handlers; } },
    db: { collection: () => ({ doc: () => ({}) }), runTransaction: fn => fn({ get: async () => ({ data: () => saved }), set: (ref, data) => { written = data; } }) },
    api: fn => fn, user: async () => ({ uid: "alice" }), get: async () => ({ username: "Alice" }), fail: (message, status) => Object.assign(new Error(message), { status })
  });
  const parse = async bytes => {
    const body = JSON.stringify({ race: { name: "Legacy" }, ignored: "x".repeat(bytes) });
    const req = Readable.from([Buffer.from(body)]);
    req.headers = { "content-type": "application/json", "content-length": Buffer.byteLength(body) };
    await new Promise((resolve, reject) => routes.post[0](req, {}, err => err ? reject(err) : resolve()));
    return req;
  };
  const req = await parse(150 * 1024);
  let response;
  await routes.post[1](req, { json: value => { response = value; } });
  assert.deepEqual(written.log, saved.log); assert.deepEqual(response.race, written);
  await assert.rejects(parse(161 * 1024), error => error.status === 413);
  // Repeated legal requests can build a large garage; reject before writing,
  // rather than truncating legacy paints, best times, statistics or the log.
  const unicode = "\u0800".repeat(38);
  const fields = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [unicode + String(i).padStart(2, "0"), "\u0800".repeat(40)]));
  const livery = Object.fromEntries(Object.keys(fields).map(key => [key, fields]));
  saved = merge(saved, { paints: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`car${i}`, { livery }])) });
  assert.ok(Buffer.byteLength(JSON.stringify(saved)) > 900000);
  const before = structuredClone(saved), previousWrite = written;
  await assert.rejects(routes.post[1]({ body: { race: { log: { dev: { [device]: { all: { t: 456 } } } } } } }, { json: () => assert.fail("oversized save succeeded") }), error => error.status === 413);
  assert.deepEqual(saved, before); assert.equal(written, previousWrite);
});
