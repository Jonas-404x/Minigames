"use strict";
const express = require("express");
const TUNE = require("./drift-tune");
const CARS = TUNE.WHEELS.filter(id => id !== "orig");
const TRACKS = ["city", "yard", "wangan", "touge"];
const object = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const color = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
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
  return { car: CARS.includes(input.car) ? input.car : CARS.includes(old.car) ? old.car : "s15", looks, best };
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

