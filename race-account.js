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
  app.post("/api/race", require("express").json({ limit: "48kb" }), api(async (req, res) => {
    const profile = await identity(req);
    const ref = db.collection("gigRaceProfiles").doc(profile.uid);
    const race = await db.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      const data = mergeRace(snap.data(), object(req.body).race);
      transaction.set(ref, data);
      return data;
    });
    res.json({ ok: true, race });
  }));
};
module.exports.mergeRace = mergeRace;
