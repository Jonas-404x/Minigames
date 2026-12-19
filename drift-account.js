"use strict";
const express = require("express");
const TUNE = require("./drift-tune");
const CARS = TUNE.WHEELS.filter(id => id !== "orig");
const TRACKS = ["city", "yard", "wangan", "touge"];
const object = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const color = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
/* Fahrstatistik: je Geraet eigene Zaehler, die nur wachsen. Mehrfaches Speichern zaehlt deshalb nie doppelt. */
const DEVICES = 24, COUNT = ["t", "d", "z", "p", "n"], CAP = { t: 1e8, d: 1e10, z: 1e8, p: 1e12, n: 1e7, top: 130 };
const count = (value, key) => typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(CAP[key], Math.round(value * 10) / 10) : 0;
function mergeDevice(old, input) {
  old = object(old); input = object(input);
  const out = { cars: {}, tracks: {} };
  for (const k of [...COUNT, "top"]) out[k] = Math.max(count(old[k], k), count(input[k], k));
  for (const id of CARS) {
    const a = object(object(old.cars)[id]), b = object(object(input.cars)[id]), c = {};
    for (const k of ["t", "d", "z"]) c[k] = Math.max(count(a[k], k), count(b[k], k));
    if (c.t) out.cars[id] = c;
  }
  for (const id of TRACKS) {
    const t = Math.max(count(object(old.tracks)[id], "t"), count(object(input.tracks)[id], "t"));
    if (t) out.tracks[id] = t;
  }
  return out;
}
function mergeStats(old, input) {
  old = object(old); input = object(input);
  const out = {}, valid = id => typeof id === "string" && /^[a-z0-9]{10}$/.test(id);
  for (const id of Object.keys(old).filter(valid).slice(0, DEVICES)) out[id] = mergeDevice(old[id]);
  if (!valid(input.dev)) return out;
  if (!out[input.dev] && Object.keys(out).length >= DEVICES) {
    // Voll: die beiden kleinsten Geraete zusammenlegen, damit keine Spielzeit verloren geht.
    // Nur das kleinste verschwindet als Schluessel; seine Werte stecken danach im zweitkleinsten.
    const [small, next] = Object.keys(out).sort((a, b) => out[a].t - out[b].t), a = out[small], b = out[next];
    for (const k of COUNT) b[k] = count(b[k] + a[k], k);
    b.top = Math.max(b.top, a.top);
    for (const [id, c] of Object.entries(a.cars)) { const e = b.cars[id] ||= { t: 0, d: 0, z: 0 }; for (const k in c) e[k] = count(e[k] + c[k], k); }
    for (const [id, t] of Object.entries(a.tracks)) b.tracks[id] = count((b.tracks[id] || 0) + t, "t");
    delete out[small];
  }
  out[input.dev] = mergeDevice(out[input.dev], input);
  return out;
}
function mergeDrift(old, input) {
  old = object(old); input = object(input);
  const looks = {}, best = {};
  for (const id of CARS) {
    const prev = object(object(old.looks)[id]), next = object(object(input.looks)[id]);
    if (Object.keys(prev).length || Object.keys(next).length) {
      const look = TUNE.clean(next, id, TUNE.clean(prev, id));
      for (const k of ["paint", "rim"]) {
        const v = color(next[k]) ? next[k] : prev[k];
        if (color(v)) look[k] = v.toLowerCase();
      }
      looks[id] = look;
    }
  }
  for (const id of TRACKS) {
    const valid = v => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1e9, Math.floor(v))) : 0;
    const value = Math.max(valid(object(old.best)[id]), valid(object(input.best)[id]));
    if (value) best[id] = value;
  }
  return { car: CARS.includes(input.car) ? input.car : CARS.includes(old.car) ? old.car : "s15", looks, best, stats: mergeStats(old.stats, input.stats) };
}
module.exports = function driftAccounts({ app, db, api, user, get, fail }) {
  const identity = async req => {
    const u = await user(req), p = await get(u.uid);
    if (!p) throw fail("Bitte zuerst dein GiG-Profil vervollstaendigen.", 409);
    return { uid: u.uid, username: p.username };
  };
  app.get("/api/drift", api(async (req, res) => {
    const p = await identity(req);
    const snap = await db.collection("gigDriftProfiles").doc(p.uid).get();
    res.json({ ok: true, profile: p, drift: snap.exists ? mergeDrift(snap.data(), {}) : null });
  }));
  app.post("/api/drift", express.json({ limit: "24kb" }), api(async (req, res) => {
    const p = await identity(req);
    const ref = db.collection("gigDriftProfiles").doc(p.uid);
    const drift = await db.runTransaction(async t => {
      const snap = await t.get(ref);
      const data = mergeDrift(snap.data(), req.body);
      t.set(ref, { ...data, updatedAt: Date.now() });
      return data;
    });
    res.json({ ok: true, drift });
  }));
};
module.exports.mergeDrift = mergeDrift;

