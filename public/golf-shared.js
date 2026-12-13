/* Pocket Golf: identical collision, rolling and preview rules in Node and the browser. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GiGGolf = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const W = 900,
    H = 500,
    R = 9,
    MAX_POWER = 1050;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  // Sechs Bahnen. Jede hat eine eigene Idee: Umweg, Bandenschuss, Flipper, Tore,
  // Serpentine und ein Inselgrün. Par ist mit echten Schlägen geprüft (test/premium-overhaul).
  const courses = [
    {
      name: "Erster Putt",
      theme: "garden",
      par: 3,
      start: { x: 90, y: 250 },
      hole: { x: 815, y: 250 },
      walls: [{ x: 420, y: 150, w: 44, h: 200 }],
      rails: [
        { x1: 300, y1: 40, x2: 420, y2: 150, t: 7 },
        { x1: 300, y1: 460, x2: 420, y2: 350, t: 7 },
      ],
      sand: [{ x: 600, y: 200, w: 90, h: 100 }],
      water: [],
      bumpers: [],
    },
    {
      name: "Bandenspiel",
      theme: "sunset",
      par: 3,
      start: { x: 90, y: 410 },
      hole: { x: 760, y: 90 },
      walls: [
        { x: 620, y: 0, w: 26, h: 210 },
        { x: 620, y: 210, w: 190, h: 26 },
      ],
      rails: [
        { x1: 780, y1: 500, x2: 900, y2: 380, t: 8 },
        { x1: 860, y1: 0, x2: 900, y2: 40, t: 8 },
      ],
      sand: [{ x: 330, y: 170, w: 150, h: 160 }],
      water: [],
      bumpers: [{ x: 250, y: 120, r: 30 }],
    },
    {
      name: "Flipperhalle",
      theme: "night",
      par: 3,
      start: { x: 80, y: 90 },
      hole: { x: 820, y: 400 },
      walls: [{ x: 0, y: 200, w: 240, h: 24 }],
      rails: [
        { x1: 640, y1: 300, x2: 760, y2: 250, t: 7 },
        { x1: 640, y1: 500, x2: 720, y2: 440, t: 7 },
      ],
      boosts: [{ x: 300, y: 60, w: 120, h: 60, dx: 1, dy: 0 }],
      sand: [],
      water: [{ x: 60, y: 320, w: 150, h: 120 }],
      bumpers: [
        { x: 520, y: 150, r: 30 },
        { x: 600, y: 230, r: 26 },
        { x: 470, y: 300, r: 28 },
        { x: 560, y: 400, r: 24 },
      ],
    },
    {
      name: "Schleusentore",
      theme: "lagoon",
      par: 3,
      start: { x: 85, y: 250 },
      hole: { x: 820, y: 250 },
      walls: [
        { x: 290, y: 0, w: 24, h: 170 },
        { x: 290, y: 330, w: 24, h: 170 },
        { x: 590, y: 0, w: 24, h: 170 },
        { x: 590, y: 330, w: 24, h: 170 },
      ],
      gates: [
        { x: 290, y: 205, w: 24, h: 90, amplitude: 75, rate: 1.1 },
        { x: 590, y: 205, w: 24, h: 90, amplitude: 75, rate: 1.1, phase: Math.PI },
      ],
      sand: [],
      water: [
        { x: 370, y: 20, w: 160, h: 90 },
        { x: 370, y: 390, w: 160, h: 90 },
      ],
      bumpers: [],
    },
    {
      name: "Serpentine",
      theme: "dunes",
      par: 4,
      start: { x: 80, y: 80 },
      hole: { x: 820, y: 425 },
      walls: [
        { x: 0, y: 160, w: 690, h: 24 },
        { x: 210, y: 320, w: 690, h: 24 },
      ],
      rails: [
        { x1: 820, y1: 0, x2: 900, y2: 80, t: 8 },
        { x1: 0, y1: 260, x2: 70, y2: 190, t: 8 },
        { x1: 820, y1: 184, x2: 900, y2: 254, t: 8 },
        { x1: 0, y1: 418, x2: 70, y2: 500, t: 8 },
      ],
      boosts: [
        { x: 320, y: 40, w: 110, h: 80, dx: 1, dy: 0 },
        { x: 420, y: 205, w: 110, h: 80, dx: -1, dy: 0 },
      ],
      sand: [{ x: 520, y: 370, w: 120, h: 110 }],
      water: [],
      bumpers: [],
    },
    {
      name: "Inselgrün",
      theme: "coast",
      par: 4,
      start: { x: 80, y: 420 },
      hole: { x: 725, y: 250 },
      walls: [{ x: 300, y: 0, w: 26, h: 330 }],
      rails: [{ x1: 440, y1: 500, x2: 520, y2: 420, t: 8 }],
      boosts: [{ x: 470, y: 215, w: 80, h: 70, dx: 1, dy: 0 }],
      sand: [{ x: 120, y: 60, w: 130, h: 110 }],
      water: [
        { x: 590, y: 110, w: 270, h: 60 },
        { x: 590, y: 330, w: 270, h: 60 },
        { x: 800, y: 170, w: 60, h: 160 },
        { x: 590, y: 170, w: 50, h: 52 },
        { x: 590, y: 278, w: 50, h: 52 },
      ],
      bumpers: [{ x: 420, y: 120, r: 30 }],
    },
  ];
  const inside = (p, b) =>
    p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
  // Bewegliche Tore: gate (eins) oder gates (mehrere), senkrecht oder waagerecht
  function gatesOf(course) {
    return course.gates || (course.gate ? [course.gate] : []);
  }
  function walls(course, t) {
    const gates = gatesOf(course);
    if (!gates.length) return course.walls;
    return [
      ...course.walls,
      ...gates.map((g) => {
        const off = Math.sin(t * g.rate + (g.phase || 0)) * g.amplitude;
        return g.axis === "x" ? { ...g, x: g.x + off } : { ...g, y: g.y + off };
      }),
    ];
  }
  // Schräge Banden: Strecken mit Dicke (Kapseln)
  function collideRail(p, s) {
    const ex = s.x2 - s.x1,
      ey = s.y2 - s.y1,
      len2 = ex * ex + ey * ey || 1,
      k = clamp(((p.x - s.x1) * ex + (p.y - s.y1) * ey) / len2, 0, 1),
      qx = s.x1 + ex * k,
      qy = s.y1 + ey * k;
    let nx = p.x - qx,
      ny = p.y - qy;
    const d = Math.hypot(nx, ny),
      reach = R + (s.t || 7);
    if (d >= reach) return false;
    if (d < 0.00001) {
      nx = -ey;
      ny = ex;
      const n = Math.hypot(nx, ny) || 1;
      nx /= n;
      ny /= n;
    } else {
      nx /= d;
      ny /= d;
    }
    p.x = qx + nx * (reach + 0.01);
    p.y = qy + ny * (reach + 0.01);
    const v = p.vx * nx + p.vy * ny;
    if (v < 0) {
      p.vx -= 1.78 * v * nx;
      p.vy -= 1.78 * v * ny;
      return Math.abs(v) > 25;
    }
    return false;
  }
  function launch(dx, dy) {
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length < 0.045) return null;
    // Progressive power keeps short putts precise while making a full swing travel far.
    const scale = (MAX_POWER * Math.pow(Math.min(1, length), 1.35)) / length;
    return { vx: dx * scale, vy: dy * scale };
  }
  function collideRect(p, b) {
    let nx = p.x - clamp(p.x, b.x, b.x + b.w),
      ny = p.y - clamp(p.y, b.y, b.y + b.h);
    let d = Math.hypot(nx, ny),
      penetration = R - d;
    if (d >= R) return false;
    if (d < 0.00001) {
      const edges = [
        { d: p.x - b.x, nx: -1, ny: 0 },
        { d: b.x + b.w - p.x, nx: 1, ny: 0 },
        { d: p.y - b.y, nx: 0, ny: -1 },
        { d: b.y + b.h - p.y, nx: 0, ny: 1 },
      ].sort((a, z) => a.d - z.d);
      ({ nx, ny } = edges[0]);
      penetration = R + edges[0].d;
    } else {
      nx /= d;
      ny /= d;
    }
    p.x += nx * (penetration + 0.01);
    p.y += ny * (penetration + 0.01);
    const v = p.vx * nx + p.vy * ny;
    if (v < 0) {
      p.vx -= 1.78 * v * nx;
      p.vy -= 1.78 * v * ny;
      return Math.abs(v) > 25;
    }
    return false;
  }
  // Each microstep travels less than one ball radius, even at full power / a slow server tick.
  function stepBall(p, dt, course, t) {
    const n = Math.max(1, Math.ceil(Math.min(0.12, Math.max(0, dt)) * 180)),
      sub = Math.min(dt, 0.12) / n;
    let impact = false;
    for (let i = 0; i < n; i++) {
      p.x += p.vx * sub;
      p.y += p.vy * sub;
      if (p.x < R || p.x > W - R) {
        p.x = clamp(p.x, R, W - R);
        p.vx *= -0.78;
        impact = true;
      }
      if (p.y < R || p.y > H - R) {
        p.y = clamp(p.y, R, H - R);
        p.vy *= -0.78;
        impact = true;
      }
      for (const b of walls(course, t + i * sub))
        impact = collideRect(p, b) || impact;
      for (const s of course.rails || []) impact = collideRail(p, s) || impact;
      for (const b of course.bumpers) {
        const dx = p.x - b.x,
          dy = p.y - b.y,
          distance = Math.hypot(dx, dy),
          radius = R + b.r;
        if (distance < radius) {
          const nx = distance > 0.001 ? dx / distance : 1,
            ny = distance > 0.001 ? dy / distance : 0;
          p.x = b.x + nx * (radius + 0.01);
          p.y = b.y + ny * (radius + 0.01);
          const inward = p.vx * nx + p.vy * ny;
          if (inward < 0) {
            p.vx -= 1.94 * inward * nx;
            p.vy -= 1.94 * inward * ny;
            impact = true;
          }
        }
      }
      if (course.water.some((area) => inside(p, area)))
        return { water: true, impact };
      // Beschleuniger schieben einen rollenden Ball in ihre Richtung
      if (Math.hypot(p.vx, p.vy) >= 7)
        for (const b of course.boosts || [])
          if (inside(p, b)) {
            p.vx += b.dx * 900 * sub;
            p.vy += b.dy * 900 * sub;
          }
      const drag = course.sand.some((area) => inside(p, area)) ? 4.2 : 1.05;
      p.vx *= Math.exp(-drag * sub);
      p.vy *= Math.exp(-drag * sub);
      const distance = Math.hypot(p.x - course.hole.x, p.y - course.hole.y),
        speed = Math.hypot(p.vx, p.vy);
      if (distance < 14 && speed < 190) {
        p.x = course.hole.x;
        p.y = course.hole.y;
        p.vx = p.vy = 0;
        return { cup: true, impact };
      }
      if (distance < 26 && speed < 110 && distance > 0) {
        p.vx += ((course.hole.x - p.x) / distance) * 95 * sub;
        p.vy += ((course.hole.y - p.y) / distance) * 95 * sub;
      }
      if (speed < 7) p.vx = p.vy = 0;
    }
    return { impact };
  }
  function preview(p, dx, dy, course, t) {
    const velocity = launch(dx, dy);
    if (!velocity) return [];
    const ball = { x: p.x, y: p.y, ...velocity },
      points = [{ x: p.x, y: p.y }];
    for (let i = 0; i < 180; i++) {
      const result = stepBall(ball, 1 / 30, course, t + i / 30);
      if (i % 2 === 0 || result.cup || result.water)
        points.push({ x: ball.x, y: ball.y, ...result });
      if (result.cup || result.water || Math.hypot(ball.vx, ball.vy) < 7) break;
    }
    return points;
  }
  return {
    W,
    H,
    R,
    MAX_POWER,
    courses,
    walls,
    gatesOf,
    launch,
    stepBall,
    preview,
    inside,
    clamp,
  };
});
