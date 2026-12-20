"use strict";

const RESERVED = new Set(["__proto__", "constructor", "prototype"]);
const object = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const entries = value => Object.entries(object(value)).filter(([key]) => !RESERVED.has(key));
const id = value => typeof value === "string" && /^[a-z0-9_-]{1,24}$/.test(value) && !RESERVED.has(value);
const text = value => typeof value === "string" && value.length <= 40 && !/[\u0000-\u001f\u007f-\u009f<>"'`]/.test(value);
const finite = value => typeof value === "number" && Number.isFinite(value);
const scalar = value => value === null || typeof value === "boolean" || finite(value) || text(value);
const own = (value, key) => Object.hasOwn(value, key);

// Settings have at most three object levels and a shared field budget.
function options(value, depth = 1, budget = { left: 120 }) {
  const out = {};
  for (const [key, val] of entries(value).slice(0, 40)) {
    if (!text(key) || !key.length || budget.left <= 0) continue;
    if (scalar(val)) { out[key] = val; budget.left--; }
    else if (depth > 1 && val && typeof val === "object" && !Array.isArray(val)) {
      budget.left--;
      out[key] = options(val, depth - 1, budget);
    }
  }
  return out;
}
function paint(value) {
  value = object(value);
  const out = {};
  for (const key of ["color", "accent"]) if (own(value, key) && text(value[key])) out[key] = value[key];
  // Design mit Farben, Startnummer und Aufklebern: hier zaehlt nur die Form, das Spiel prueft den Inhalt beim Laden
  if (own(value, "livery") && value.livery && typeof value.livery === "object" && !Array.isArray(value.livery)) out.livery = options(value.livery, 2);
  return out;
}
function state(value, now) {
  value = object(value);
  const at = finite(value.at) && value.at >= 0 && value.at <= now + 60000 ? value.at : 0;
  const out = { at, name: "", name2: "", choice: [{}, {}], paints: {}, race: {}, settings: {} };
  for (const key of ["name", "name2"]) if (own(value, key) && text(value[key])) out[key] = value[key];
  if (Array.isArray(value.choice) && value.choice.length === 2) out.choice = value.choice.map(item => {
    const result = paint(item), src = object(item);
    if (own(src, "car") && id(src.car)) result.car = src.car;
    if (own(src, "number") && (text(src.number) || finite(src.number))) result.number = src.number;
    return result;
  });
  for (const [car, val] of entries(value.paints)) {
    if (id(car) && Object.keys(out.paints).length < 40) out.paints[car] = paint(val);
  }
  out.race = options(value.race);
  const settings = object(value.settings);
  for (const key of ["gfx", "view", "sound", "assists", "volume"])
    if (own(settings, key)) out.settings[key] = settings[key];
  out.settings = options(out.settings, 3);
  return out;
}

// Lifetime limits: 100 years driving, 10 billion km, one billion events.
// Collection limits keep even a fully populated log well below 900 kB.
const LOG_LIMITS = Object.freeze({ t: 3155760000, km: 1e10, n: 1e9, f: 1e9, w: 1e9, p: 1e9,
  laps: 1e9, clean: 1e9, top: 2000, pit: 1e9, resets: 1e9, over: 1e9, off: 1e9, best: 1e9 });
const MODES = new Set(["single", "trial", "split", "online"]);
const bounded = (value, max) => finite(value) && value >= 0 && value <= max;
const deviceId = value => id(value) && /^[a-z0-9]{10}$/.test(value);
const logObject = value => value && typeof value === "object" && !Array.isArray(value);
function counters(old, input) {
  const out = {};
  for (const part of [old, input]) for (const [key, val] of entries(part))
    if (own(LOG_LIMITS, key) && bounded(val, LOG_LIMITS[key])) out[key] = Math.max(out[key] || 0, val);
  return out;
}
function logMap(old, input, valid, limit, merge, newest = false) {
  const a = object(old), b = object(input), out = {};
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => !RESERVED.has(key) && valid(key)).sort();
  if (newest) keys.reverse();
  for (const key of keys) {
    const value = merge(own(a, key) ? a[key] : undefined, own(b, key) ? b[key] : undefined);
    if (value === undefined) continue;
    out[key] = value;
    if (Object.keys(out).length === limit) break;
  }
  return out;
}
function dayKey(key) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(key)) return false;
  const date = new Date(key + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}
function raceLog(old, input, now) {
  old = object(old); input = object(input);
  const time = value => bounded(value, now + 60000);
  const mergeCounters = (a, b) => logObject(a) || logObject(b) ? counters(a, b) : undefined;
  const dev = logMap(old.dev, input.dev, deviceId, 24, (a, b) => {
    if (!logObject(a) && !logObject(b)) return undefined;
    const out = {};
    for (const part of [a, b]) for (const [key, val] of entries(part)) if ((key === "first" || key === "last") && time(val))
      out[key] = own(out, key) ? (key === "first" ? Math.min(out[key], val) : Math.max(out[key], val)) : val;
    a = object(a); b = object(b);
    if (own(a, "all") || own(b, "all")) out.all = counters(a.all, b.all);
    for (const key of ["tracks", "cars", "modes"])
      if (own(a, key) || own(b, key)) out[key] = logMap(a[key], b[key], key === "modes" ? key => MODES.has(key) : id,
        key === "modes" ? 4 : 40, mergeCounters);
    if (own(a, "days") || own(b, "days")) out.days = logMap(a.days, b.days, dayKey, 60, (x, y) => {
      const values = [x, y].filter(value => bounded(value, 86400));
      return values.length ? Math.max(...values) : undefined;
    }, true);
    return out;
  });
  const races = new Map();
  const raceLimits = { pos: 1000, of: 1000, laps: 1e6, ms: 604800000, best: 3600000, km: 1e6 };
  for (const part of [old.races, input.races]) if (Array.isArray(part)) for (const value of part) {
    const src = object(value);
    if (!own(src, "id") || !id(src.id)) continue;
    const match = /^([a-z0-9]{10})-([a-z0-9]{1,11})$/.exec(src.id);
    if (!match || !deviceId(match[1])) continue;
    const start = parseInt(match[2], 36);
    if (!Number.isSafeInteger(start) || !time(start) || start.toString(36) !== match[2]) continue;
    const record = races.get(src.id) || { id: src.id };
    for (const [key, val] of entries(src)) {
      const valid = key === "at" ? time(val)
        : key === "mode" ? MODES.has(val)
        : key === "track" || key === "car" ? id(val)
        : key === "dnf" ? typeof val === "boolean"
        : own(raceLimits, key) && bounded(val, raceLimits[key]) &&
          (!["pos", "of", "laps"].includes(key) || Number.isInteger(val));
      // Conflicting copies of one race use a field-wise maximum, including
      // lexical IDs and true for dnf, so neither arrival order nor save.at wins.
      if (valid && (!own(record, key) || val > record[key])) record[key] = val;
    }
    races.set(src.id, record);
  }
  const startTime = record => own(record, "at") ? record.at : parseInt(record.id.slice(11), 36);
  return { dev, races: [...races.values()].sort((a, b) => startTime(b) - startTime(a) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)).slice(0, 60) };
}

// Conservative Firestore storage bound for sanitized JSON values. Map/array
// overhead is deliberately overestimated; the caller adds document metadata.
function storageBytes(value) {
  if (typeof value === "string") return Buffer.byteLength(value, "utf8") + 1;
  if (typeof value === "number") return 8;
  if (value === null || typeof value === "boolean") return 1;
  if (Array.isArray(value)) return 32 + value.reduce((sum, item) => sum + storageBytes(item), 0);
  return 32 + Object.entries(value).reduce((sum, [key, val]) => sum + Buffer.byteLength(key, "utf8") + 1 + storageBytes(val), 0);
}

// Optional clock argument keeps timestamp boundary tests deterministic. Inputs are never mutated.
function mergeRace(old, input, now = Date.now()) {
  old = object(old); input = object(input);
  const prev = state(old, now), next = state(input, now);
  const validTime = !own(input, "at") || (finite(input.at) && input.at >= 0 && input.at <= now + 60000);
  const newer = validTime && next.at >= prev.at;
  const out = { v: 1, ...prev, paints: {}, best: {}, stats: {} };
  if (newer) {
    out.at = next.at;
    for (const key of ["name", "name2", "choice", "race", "settings"])
      if (own(input, key)) out[key] = next[key];
  }
  const cars = new Set();
  const keepCar = car => id(car) && (cars.has(car) || (cars.size < 40 && !!cars.add(car)));
  // Reserve existing cars first so a full garage cannot evict saved records.
  for (const item of prev.choice) if (item.car) keepCar(item.car);
  for (const car of Object.keys(prev.paints)) keepCar(car);
  for (const [track, values] of entries(old.best).filter(([track]) => id(track)).slice(0, 40))
    for (const [car, ms] of entries(values)) if (finite(ms) && ms >= 10000 && ms <= 3600000) keepCar(car);
  for (const item of out.choice) if (item.car && !keepCar(item.car)) delete item.car;
  // Older saves may add a previously unseen car, but cannot overwrite its newer paint fields.
  for (const [car, val] of entries(prev.paints)) if (keepCar(car)) out.paints[car] = { ...val };
  if (validTime) for (const [car, val] of entries(next.paints)) if (keepCar(car))
    out.paints[car] = newer ? { ...out.paints[car], ...val } : { ...val, ...out.paints[car] };
  for (const part of [old.best, input.best]) {
    for (const [track, values] of entries(part)) {
      if (!id(track) || (!own(out.best, track) && Object.keys(out.best).length >= 40)) continue;
      for (const [car, ms] of entries(values)) {
        if (!finite(ms) || ms < 10000 || ms > 3600000 || !keepCar(car)) continue;
        const times = out.best[track] ||= {};
        times[car] = own(times, car) ? Math.min(times[car], ms) : ms;
      }
    }
  }
  for (const part of [old.stats, input.stats]) {
    for (const [device, values] of entries(part)) {
      if (!/^[a-z0-9]{10}$/.test(device) || (!own(out.stats, device) && Object.keys(out.stats).length >= 24)) continue;
      const counters = out.stats[device] ||= { n: 0, w: 0, p: 0, km: 0, t: 0 };
      for (const [key, val] of entries(values))
        if (own(counters, key) && finite(val) && val >= 0) counters[key] = Math.max(counters[key], val);
    }
  }
  if (own(old, "log") || own(input, "log")) out.log = raceLog(old.log, input.log, now);
  return out;
}

module.exports = function raceAccounts({ app, db, api, user, get, fail }) {
  const identity = async req => {
    const u = await user(req), p = await get(u.uid);
    if (!p) throw fail("Bitte zuerst dein GiG-Profil vervollstaendigen.", 409);
    return { uid: u.uid, username: p.username };
  };
  app.get("/api/race", api(async (req, res) => {
    const profile = await identity(req);
    const snap = await db.collection("gigRaceProfiles").doc(profile.uid).get();
    res.json({ ok: true, profile, race: snap.exists ? mergeRace(snap.data(), {}) : null });
  }));
  app.post("/api/race", require("express").json({ limit: "160kb" }), api(async (req, res) => {
    const profile = await identity(req);
    const ref = db.collection("gigRaceProfiles").doc(profile.uid);
    const race = await db.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      const data = mergeRace(snap.data(), object(req.body).race);
      if (storageBytes(data) + 1024 >= 900000) throw fail("Der GiG-Race-Spielstand ist zu gross.", 413);
      transaction.set(ref, data);
      return data;
    });
    res.json({ ok: true, race });
  }));
};
module.exports.mergeRace = mergeRace;
