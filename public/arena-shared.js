/* Kuppelkrawall: gemeinsame Regeln und Physik für Server und Browser.
   Der Server ist maßgeblich; der Browser nutzt dieselben Funktionen, um die eigene
   Figur ohne Verzögerung vorherzusagen. */
(function (root, factory) {
  const e = factory();
  if (typeof module === "object" && module.exports) module.exports = e;
  else root.ArenaShared = e;
})(typeof globalThis === "object" ? globalThis : this, function () {
  const W = 16,
    H = 10,
    RADIUS = 0.38,
    SPEED = 4.4,
    ACCEL = 30,
    FRICTION = 7,
    KNOCK_DECAY = 3.2,
    ROUNDS = 7,
    READY_MS = 2600,
    ROUND_MAX_MS = 62000,
    ROUND_END_MS = 3200,
    PICK_MS = 13000,
    SHOT_SPEED = 11,
    SHOT_RADIUS = 0.17,
    SHOT_LIFE = 1.15,
    SHOT_COOLDOWN = 0.36,
    SHOT_PUSH = 4.3,
    DASH_COOLDOWN = 2.6,
    DASH_SPEED = 10.5,
    // Ring k (0 = außen) bricht ein; vorher blinkt er WARN_MS lang.
    COLLAPSE_FIRST_MS = 11000,
    COLLAPSE_STEP_MS = 9000,
    WARN_MS = 2200,
    MAX_RING = 4;
  const BLOCKS = [
    { x: 4.3, y: 3.05, w: 1.85, h: 0.55 },
    { x: 9.85, y: 6.4, w: 2.1, h: 0.55 },
    { x: 7.75, y: 1.85, w: 0.55, h: 1.5 },
  ];
  const TRICKS = {
    bounce: { name: "Abpraller", kind: "passive", text: "Deine Murmeln prallen einmal von Klötzen ab." },
    heavy: { name: "Schwergewicht", kind: "passive", text: "Treffer schubsen dich 35 % weniger." },
    double: { name: "Doppelschuss", kind: "passive", text: "Du schießt zwei Murmeln auf einmal." },
    quick: { name: "Flinke Füße", kind: "passive", text: "Schneller laufen, Sprint lädt schneller." },
    boomerang: { name: "Bumerang-Hut", kind: "active", cooldown: 6, text: "Wirf deinen Hut. Er fliegt zurück und trifft auf beiden Wegen." },
    wave: { name: "Stoßwelle", kind: "active", cooldown: 8, text: "Schubst alle in deiner Nähe kräftig weg." },
    goo: { name: "Klebefalle", kind: "active", cooldown: 8, text: "Lässt eine Pfütze fallen, die andere stark bremst." },
    bridge: { name: "Brückenbauer", kind: "active", cooldown: 12, text: "Baut eingestürzte Felder um dich kurz wieder auf." },
  };
  // Eingabe-Konvention (Client und Server): axis = x (rechts +), throttle = y (unten +),
  // target = Zielwinkel als 0..1 (0 = rechts, 0.25 = unten). Steuerung alle ~60 ms senden,
  // der Server setzt sie nach 450 ms ohne Paket auf null.
  const TAU = Math.PI * 2;
  const encodeAim = (angle) => {
    const u = (Number.isFinite(angle) ? angle : 0) / TAU;
    return u - Math.floor(u);
  };
  const decodeAim = (u) => (Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0) * TAU;
  const ringOf = (cx, cy) => Math.min(cx, cy, H - 1 - cy, W - 1 - cx);
  const collapseAt = (ring) =>
    ring >= MAX_RING ? Infinity : COLLAPSE_FIRST_MS + ring * COLLAPSE_STEP_MS;
  // Ist das Feld unter (x,y) zur Rundenzeit t (ms seit Rundenstart) noch begehbar?
  function solid(x, y, t, bridges) {
    if (!(x >= 0 && y >= 0 && x < W && y < H)) return false;
    const cx = Math.floor(x),
      cy = Math.floor(y);
    if (t < collapseAt(ringOf(cx, cy))) return true;
    if (bridges)
      for (const b of bridges)
        if (Math.abs(cx - b.cx) <= 1 && Math.abs(cy - b.cy) <= 1 && t < b.until) return true;
    return false;
  }
  function pushOutOfBlocks(p, r = RADIUS) {
    for (const b of BLOCKS) {
      const nx = Math.max(b.x, Math.min(p.x, b.x + b.w)),
        ny = Math.max(b.y, Math.min(p.y, b.y + b.h));
      let dx = p.x - nx,
        dy = p.y - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      if (d2 < 1e-9) {
        // Mittelpunkt im Klotz: zur nächsten Kante schieben.
        const opts = [
          [p.x - b.x, -1, 0],
          [b.x + b.w - p.x, 1, 0],
          [p.y - b.y, 0, -1],
          [b.y + b.h - p.y, 0, 1],
        ].sort((a, c) => a[0] - c[0])[0];
        p.x += opts[1] * (opts[0] + r);
        p.y += opts[2] * (opts[0] + r);
        continue;
      }
      const d = Math.sqrt(d2);
      dx /= d;
      dy /= d;
      p.x = nx + dx * r;
      p.y = ny + dy * r;
      const vn = p.vx * dx + p.vy * dy;
      if (vn < 0) {
        p.vx -= vn * dx * 1.4;
        p.vy -= vn * dy * 1.4;
      }
      const kn = p.kx * dx + p.ky * dy;
      if (kn < 0) {
        p.kx -= kn * dx * 1.6;
        p.ky -= kn * dy * 1.6;
      }
    }
  }
  const finite = (n) => (Number.isFinite(n) ? n : 0);
  // Ein Bewegungsschritt: Eingabe (mx,my in -1..1), Laufgeschwindigkeit v und Schubs-Geschwindigkeit k.
  function stepPlayer(p, mx, my, dt, opts = {}) {
    mx = Math.max(-1, Math.min(1, finite(mx)));
    my = Math.max(-1, Math.min(1, finite(my)));
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    const speed = SPEED * (opts.quick ? 1.15 : 1) * (opts.slow ? 0.5 : 1);
    const tx = mx * speed,
      ty = my * speed,
      a = Math.min(1, ACCEL * dt);
    p.vx += (tx - p.vx) * a;
    p.vy += (ty - p.vy) * a;
    if (len < 0.05) {
      const f = Math.exp(-FRICTION * dt);
      p.vx *= f;
      p.vy *= f;
    }
    const kd = Math.exp(-KNOCK_DECAY * dt);
    p.kx *= kd;
    p.ky *= kd;
    p.x += (p.vx + p.kx) * dt;
    p.y += (p.vy + p.ky) * dt;
    pushOutOfBlocks(p);
  }
  return {
    W, H, RADIUS, SPEED, ROUNDS, READY_MS, ROUND_MAX_MS, ROUND_END_MS, PICK_MS,
    SHOT_SPEED, SHOT_RADIUS, SHOT_LIFE, SHOT_COOLDOWN, SHOT_PUSH, DASH_COOLDOWN, DASH_SPEED,
    COLLAPSE_FIRST_MS, COLLAPSE_STEP_MS, WARN_MS, MAX_RING, BLOCKS, TRICKS,
    encodeAim, decodeAim, ringOf, collapseAt, solid, stepPlayer, pushOutOfBlocks,
  };
});
