"use strict";
// Kuppelkrawall: 7 Runden auf einem Brett, dessen Rand Ring für Ring einbricht.
// Murmeln schubsen, Sprint weicht aus, nach jeder Runde gibt es einen neuen Trick.
// Bots leben nur im Spielzustand: sie sind keine Lobby-Spieler und bekommen nie Coins.
const crypto = require("node:crypto");
const A = require("./public/arena-shared");

const TRICK_IDS = Object.keys(A.TRICKS);
const BOT_NAMES = ["Kalle", "Pia", "Rudi"];
const CX = A.W / 2,
  CY = A.H / 2;

function rng(g) {
  // mulberry32, Zustand im Spiel gespeichert: reproduzierbar in Tests
  let t = (g.seed = (g.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pickN = (g, list, n) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng(g) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
};
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const angleFromUnit = A.decodeAim;

function makePlayer(id, bot, seat, name) {
  return {
    id, bot, seat, name,
    x: CX, y: CY, vx: 0, vy: 0, kx: 0, ky: 0, aim: 0,
    alive: true, fellAt: null, gone: false,
    points: 0, kos: 0, hits: 0, falls: 0, wins: 0,
    passives: [], active: null,
    cdShot: 0, cdDash: 0, cdTrick: 0,
    rescue: false, lastHitBy: null, lastHitAt: -1e9,
    brain: bot ? { next: 0, mx: 0, my: 0, side: 1 } : null,
  };
}

function place(g) {
  const list = g.order.map((id) => g.players[id]).filter((p) => !p.gone);
  const n = Math.max(1, list.length);
  list.forEach((p, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    Object.assign(p, {
      x: CX + Math.cos(a) * 3.3, y: CY + Math.sin(a) * 2.3,
      vx: 0, vy: 0, kx: 0, ky: 0, aim: a + Math.PI,
      alive: true, fellAt: null, cdShot: 0, cdDash: 0, cdTrick: 0,
      lastHitBy: null, lastHitAt: -1e9,
    });
    A.pushOutOfBlocks(p);
  });
}

function event(g, now, type, data) {
  g.events.push({ id: ++g.eventId, type, at: now, ...data });
}

function startPlay(g, now) {
  g.phase = "play";
  g.roundStart = now;
  g.phaseUntil = now + A.ROUND_MAX_MS;
  g.shots = [];
  g.puddles = [];
  g.bridges = [];
}

function beginRound(g, now) {
  place(g);
  g.phase = "ready";
  g.phaseUntil = now + A.READY_MS;
  g.roundStart = now + A.READY_MS;
  g.shots = [];
  g.puddles = [];
  g.bridges = [];
}

function init(ids, at, opts = {}) {
  const botCount = Math.max(0, Math.min(3, Number.isInteger(opts.settings?.arena?.bots) ? opts.settings.arena.bots : 0));
  const g = {
    seed: Number.isInteger(opts.seed) ? opts.seed >>> 0 : crypto.randomInt(0, 2 ** 31),
    humans: [...ids],
    order: [],
    players: {},
    round: 1,
    phase: "play",
    phaseUntil: 0,
    roundStart: at,
    shots: [], puddles: [], bridges: [],
    events: [], eventId: 0, shotId: 0,
    winners: [],
    offers: {}, picked: {},
    done: false,
  };
  ids.forEach((id, i) => {
    g.players[id] = makePlayer(id, false, i, null);
    g.order.push(id);
  });
  for (let i = 0; i < botCount && g.order.length < 8; i++) {
    const id = "bot:" + (i + 1);
    g.players[id] = makePlayer(id, true, g.order.length, "Bot " + BOT_NAMES[i]);
    g.order.push(id);
  }
  place(g);
  startPlay(g, at);
  return g;
}

function fire(g, p, aim, now) {
  const shots = p.passives.includes("double") ? [aim - 0.12, aim + 0.12] : [aim];
  for (const a of shots) {
    const dx = Math.cos(a), dy = Math.sin(a);
    g.shots.push({
      id: ++g.shotId, owner: p.id, kind: "marble",
      x: p.x + dx * (A.RADIUS + 0.1), y: p.y + dy * (A.RADIUS + 0.1),
      vx: dx * A.SHOT_SPEED, vy: dy * A.SHOT_SPEED,
      age: 0, bounces: p.passives.includes("bounce") ? 1 : 0, hit: [],
    });
  }
  p.cdShot = A.SHOT_COOLDOWN;
  p.aim = aim;
}

function dash(g, p, mx, my, now) {
  let dx = mx, dy = my;
  if (Math.hypot(dx, dy) < 0.2) {
    dx = Math.cos(p.aim);
    dy = Math.sin(p.aim);
  }
  const l = Math.hypot(dx, dy) || 1;
  p.kx += (dx / l) * A.DASH_SPEED;
  p.ky += (dy / l) * A.DASH_SPEED;
  p.cdDash = A.DASH_COOLDOWN * (p.passives.includes("quick") ? 0.7 : 1);
  event(g, now, "dash", { who: p.id });
}

function useTrick(g, p, now) {
  const t = A.TRICKS[p.active];
  if (!t || p.cdTrick > 0) return false;
  if (p.active === "boomerang") {
    const dx = Math.cos(p.aim), dy = Math.sin(p.aim);
    g.shots.push({
      id: ++g.shotId, owner: p.id, kind: "boomerang",
      x: p.x + dx * 0.5, y: p.y + dy * 0.5, vx: dx * 9, vy: dy * 9,
      age: 0, bounces: 0, hit: [], back: false,
    });
  } else if (p.active === "wave") {
    for (const o of Object.values(g.players)) {
      if (o === p || !o.alive || o.gone) continue;
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
      if (d > 2.4 || d < 1e-6) continue;
      const f = 9.5 * (1 - (d / 2.4) * 0.45) * (o.passives.includes("heavy") ? 0.65 : 1);
      o.kx += (dx / d) * f;
      o.ky += (dy / d) * f;
      o.lastHitBy = p.id;
      o.lastHitAt = now;
    }
    event(g, now, "wave", { who: p.id, x: p.x, y: p.y });
  } else if (p.active === "goo") {
    g.puddles.push({ x: p.x, y: p.y, r: 0.95, owner: p.id, until: now + 5000 });
  } else if (p.active === "bridge") {
    g.bridges.push({ cx: Math.floor(p.x), cy: Math.floor(p.y), until: now - g.roundStart + 4500 });
    event(g, now, "bridge", { who: p.id, x: p.x, y: p.y });
  }
  p.cdTrick = t.cooldown;
  return true;
}

function botThink(g, p, now, t) {
  const b = p.brain;
  if (now < b.next) return;
  b.next = now + 120 + rng(g) * 120;
  const others = g.order.map((id) => g.players[id]).filter((o) => o !== p && o.alive && !o.gone);
  let target = null, best = Infinity;
  for (const o of others) {
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < best) { best = d; target = o; }
  }
  // Sicherheit: Steht die Figur auf einem Ring, der bald einbricht, geht es zur Mitte.
  const ring = A.ringOf(Math.floor(p.x), Math.floor(p.y));
  const danger = A.collapseAt(ring) - t < 3200;
  let mx = 0, my = 0;
  const toC = [CX - p.x, CY - p.y], lc = Math.hypot(...toC) || 1;
  if (danger || !target) {
    mx = toC[0] / lc;
    my = toC[1] / lc;
  } else {
    const dx = target.x - p.x, dy = target.y - p.y, d = best || 1;
    if (rng(g) < 0.08) b.side *= -1;
    const want = d > 4 ? 1 : d < 2.2 ? -0.7 : 0;
    mx = (dx / d) * want + (-dy / d) * 0.6 * b.side + (toC[0] / lc) * 0.35;
    my = (dy / d) * want + (dx / d) * 0.6 * b.side + (toC[1] / lc) * 0.35;
  }
  // Vorausschauen: führt der Weg ins Loch, zur Mitte steuern.
  if (!A.solid(p.x + mx * 0.9, p.y + my * 0.9, t + 700, g.bridges)) {
    mx = toC[0] / lc;
    my = toC[1] / lc;
  }
  b.mx = mx;
  b.my = my;
  if (target) {
    const lead = best / A.SHOT_SPEED;
    const tx = target.x + (target.vx + target.kx) * lead, ty = target.y + (target.vy + target.ky) * lead;
    p.aim = Math.atan2(ty - p.y, tx - p.x) + (rng(g) - 0.5) * 0.7;
    if (p.cdShot <= 0 && best < 7 && rng(g) < 0.28) fire(g, p, p.aim, now);
    if (p.active && p.cdTrick <= 0 && rng(g) < 0.12) {
      if (p.active !== "wave" || best < 2.2) useTrick(g, p, now);
    }
  }
  if (p.cdDash <= 0 && (danger || !A.solid(p.x, p.y, t + 900, g.bridges)) && rng(g) < 0.5) dash(g, p, mx, my, now);
}

function collide(g, list) {
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      const min = A.RADIUS * 2;
      if (d >= min) continue;
      if (d < 1e-6) { dx = 1; dy = 0; d = 1e-6; }
      const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rel = (a.vx + a.kx - b.vx - b.kx) * nx + (a.vy + a.ky - b.vy - b.ky) * ny;
      if (rel <= 0) continue;
      const j2 = rel * 0.9;
      const fa = a.passives.includes("heavy") ? 0.65 : 1, fb = b.passives.includes("heavy") ? 0.65 : 1;
      a.kx -= nx * j2 * fa; a.ky -= ny * j2 * fa;
      b.kx += nx * j2 * fb; b.ky += ny * j2 * fb;
      const now = g.now;
      b.lastHitBy = a.id; b.lastHitAt = now;
      a.lastHitBy = b.id; a.lastHitAt = now;
    }
}

function stepShots(g, now, dt) {
  const keep = [];
  for (const s of g.shots) {
    s.age += dt;
    if (s.kind === "boomerang" && !s.back && s.age > 0.45) {
      s.back = true;
      s.hit = [];
    }
    if (s.kind === "boomerang" && s.back) {
      const o = g.players[s.owner];
      const dx = o.x - s.x, dy = o.y - s.y, d = Math.hypot(dx, dy) || 1;
      s.vx = (dx / d) * 10;
      s.vy = (dy / d) * 10;
      if (d < 0.5 || s.age > 2.2) continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    let dead = s.age > (s.kind === "boomerang" ? 2.2 : A.SHOT_LIFE) || s.x < -2 || s.y < -2 || s.x > A.W + 2 || s.y > A.H + 2;
    if (!dead && s.kind === "marble")
      for (const b of A.BLOCKS) {
        if (s.x > b.x && s.x < b.x + b.w && s.y > b.y && s.y < b.y + b.h) {
          if (s.bounces > 0) {
            s.bounces--;
            const fromX = Math.min(Math.abs(s.x - b.x), Math.abs(b.x + b.w - s.x));
            const fromY = Math.min(Math.abs(s.y - b.y), Math.abs(b.y + b.h - s.y));
            if (fromX < fromY) s.vx = -s.vx; else s.vy = -s.vy;
            s.x += s.vx * dt * 2;
            s.y += s.vy * dt * 2;
          } else dead = true;
          break;
        }
      }
    if (!dead)
      for (const id of g.order) {
        const p = g.players[id];
        if (!p.alive || p.gone || p.id === s.owner || s.hit.includes(p.id)) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) > A.RADIUS + A.SHOT_RADIUS) continue;
        const sp = Math.hypot(s.vx, s.vy) || 1;
        const f = (s.kind === "boomerang" ? 7.5 : A.SHOT_PUSH) * (p.passives.includes("heavy") ? 0.65 : 1);
        p.kx += (s.vx / sp) * f;
        p.ky += (s.vy / sp) * f;
        p.lastHitBy = s.owner;
        p.lastHitAt = now;
        g.players[s.owner].hits++;
        event(g, now, "hit", { who: p.id, by: s.owner, x: p.x, y: p.y });
        if (s.kind === "boomerang") s.hit.push(p.id);
        else { dead = true; break; }
      }
    if (!dead) keep.push(s);
  }
  g.shots = keep;
}

function endRound(g, now, winner) {
  g.phase = "end";
  g.phaseUntil = now + A.ROUND_END_MS;
  g.winners.push(winner ? winner.id : null);
  if (winner) {
    winner.points += g.round === A.ROUNDS ? 2 : 1;
    winner.wins++;
  }
  event(g, now, "round", { winner: winner ? winner.id : null, round: g.round });
}

function startPick(g, now) {
  g.phase = "pick";
  g.phaseUntil = now + A.PICK_MS;
  g.offers = {};
  g.picked = {};
  const active = g.order.map((id) => g.players[id]).filter((p) => !p.gone);
  const low = Math.min(...active.map((p) => p.points)), high = Math.max(...active.map((p) => p.points));
  for (const p of active) {
    p.rescue = low < high && p.points === low;
    const pool = TRICK_IDS.filter((t) => !p.passives.includes(t) && t !== p.active);
    g.offers[p.id] = pickN(g, pool, 3);
    if (p.bot) applyPick(g, p, g.offers[p.id][Math.floor(rng(g) * g.offers[p.id].length)]);
  }
}

function applyPick(g, p, trick) {
  if (g.picked[p.id] || !g.offers[p.id]?.includes(trick)) return false;
  g.picked[p.id] = trick;
  if (A.TRICKS[trick].kind === "passive") p.passives.push(trick);
  else { p.active = trick; p.cdTrick = 0; }
  return true;
}

function tick(g, dt, now, r) {
  if (g.done) return true;
  dt = Math.max(0, Math.min(0.05, finite(dt) ? dt : 0));
  g.now = now;
  // Wer die Verbindung verliert, scheidet für diese Runde aus und blockiert keine Phase.
  // Kommt er zurück, spielt er ab der nächsten Runde wieder mit.
  if (r?.connected)
    for (const id of g.humans) {
      const p = g.players[id],
        gone = !r.connected.has(id);
      if (gone && !p.gone && p.alive) {
        p.alive = false;
        p.fellAt = now;
      }
      p.gone = gone;
    }
  g.events = g.events.filter((e) => now - e.at < 2500);
  if (g.phase === "ready") {
    if (now >= g.phaseUntil) startPlay(g, now);
    return false;
  }
  if (g.phase === "end") {
    if (now < g.phaseUntil) return false;
    if (g.round >= A.ROUNDS) {
      g.phase = "done";
      g.done = true;
      return true;
    }
    startPick(g, now);
    return false;
  }
  if (g.phase === "pick") {
    for (const id of g.order)
      if (!g.players[id].gone && !g.offers[id]) {
        const p = g.players[id];
        g.offers[id] = pickN(g, TRICK_IDS.filter((t) => !p.passives.includes(t) && t !== p.active), 3);
      }
    const waiting = g.order.filter((id) => !g.players[id].gone && !g.picked[id]);
    if (waiting.length && now < g.phaseUntil) return false;
    for (const id of waiting) applyPick(g, g.players[id], g.offers[id][0]);
    g.round++;
    beginRound(g, now);
    return false;
  }
  if (g.phase !== "play") return false;
  const t = now - g.roundStart;
  const alive = g.order.map((id) => g.players[id]).filter((p) => p.alive && !p.gone);
  for (const p of alive) {
    p.cdShot = Math.max(0, p.cdShot - dt);
    p.cdDash = Math.max(0, p.cdDash - dt);
    p.cdTrick = Math.max(0, p.cdTrick - dt);
    let mx = 0, my = 0;
    if (p.bot) {
      botThink(g, p, now, t);
      mx = p.brain.mx;
      my = p.brain.my;
    } else {
      const c = r?.controls?.[p.id];
      if (c) {
        mx = finite(c.axis) ? c.axis : 0;
        my = finite(c.throttle) ? c.throttle : 0;
        if (finite(c.target)) p.aim = angleFromUnit(c.target);
        if (Number.isSafeInteger(c.seq)) p.seq = Math.max(p.seq || 0, c.seq);
      }
    }
    const slow = g.puddles.some((u) => u.owner !== p.id && now < u.until && Math.hypot(p.x - u.x, p.y - u.y) < u.r);
    A.stepPlayer(p, mx, my, dt, { quick: p.passives.includes("quick"), slow });
  }
  collide(g, alive);
  for (const p of alive) A.pushOutOfBlocks(p);
  stepShots(g, now, dt);
  g.puddles = g.puddles.filter((u) => now < u.until);
  g.bridges = g.bridges.filter((b) => t < b.until);
  for (const p of alive) {
    if (A.solid(p.x, p.y, t, g.bridges)) continue;
    if (p.rescue) {
      p.rescue = false;
      Object.assign(p, { x: CX + (rng(g) - 0.5), y: CY, vx: 0, vy: 0, kx: 0, ky: 0 });
      A.pushOutOfBlocks(p);
      event(g, now, "rescue", { who: p.id });
      continue;
    }
    p.alive = false;
    p.fellAt = now;
    p.falls++;
    const by = p.lastHitBy && now - p.lastHitAt < 3500 && p.lastHitBy !== p.id ? g.players[p.lastHitBy] : null;
    if (by) by.kos++;
    event(g, now, "fall", { who: p.id, by: by ? by.id : null, x: p.x, y: p.y });
  }
  const still = g.order.map((id) => g.players[id]).filter((p) => p.alive && !p.gone);
  const field = g.order.filter((id) => !g.players[id].gone).length;
  if ((field > 1 ? still.length <= 1 : still.length < 1) || t >= A.ROUND_MAX_MS)
    endRound(g, now, still.length === 1 && field > 1 ? still[0] : null);
  return false;
}

function input(g, id, v, now) {
  const p = g.players[id];
  if (!p || p.bot || p.gone || !v || typeof v !== "object") return false;
  if (v.action === "pick") return g.phase === "pick" && typeof v.trick === "string" && applyPick(g, p, v.trick);
  if (g.phase !== "play" || !p.alive) return false;
  if (v.action === "shoot") {
    if (p.cdShot > 0) return false;
    fire(g, p, finite(v.aim) ? angleFromUnit(Math.max(0, Math.min(1, v.aim))) : p.aim, now);
    return true;
  }
  if (v.action === "dash") {
    if (p.cdDash > 0) return false;
    dash(g, p, finite(v.mx) ? Math.max(-1, Math.min(1, v.mx)) : 0, finite(v.my) ? Math.max(-1, Math.min(1, v.my)) : 0, now);
    return true;
  }
  if (v.action === "trick") return useTrick(g, p, now);
  return false;
}

const round2 = (n) => Math.round(n * 100) / 100;
function view(g, now) {
  return {
    phase: g.phase,
    round: g.round,
    rounds: A.ROUNDS,
    phaseUntil: g.phaseUntil,
    roundStart: g.roundStart,
    players: g.order.map((id) => {
      const p = g.players[id];
      return {
        id, bot: p.bot, name: p.name, seat: p.seat,
        x: round2(p.x), y: round2(p.y), vx: round2(p.vx + p.kx), vy: round2(p.vy + p.ky),
        aim: round2(p.aim), seq: p.seq || 0, alive: p.alive, gone: p.gone, fellAt: p.fellAt,
        points: p.points, kos: p.kos, hits: p.hits, wins: p.wins,
        passives: p.passives, active: p.active, rescue: p.rescue,
        cdShot: round2(p.cdShot), cdDash: round2(p.cdDash), cdTrick: round2(p.cdTrick),
      };
    }),
    shots: g.shots.map((s) => ({ id: s.id, kind: s.kind, owner: s.owner, x: round2(s.x), y: round2(s.y), vx: round2(s.vx), vy: round2(s.vy) })),
    puddles: g.puddles.map((u) => ({ x: round2(u.x), y: round2(u.y), r: u.r, owner: u.owner, until: u.until })),
    bridges: g.bridges,
    events: g.events,
    winners: g.winners,
    offers: g.phase === "pick" ? g.offers : {},
    picked: g.phase === "pick" ? Object.fromEntries(Object.keys(g.picked).map((k) => [k, true])) : {},
  };
}

const score = (g, id) => {
  const p = g.players[id];
  return p ? p.points * 10000 + p.kos * 100 + Math.min(99, p.hits) : 0;
};
const detail = (g, id) => {
  const p = g.players[id];
  return p ? `${p.points} Punkte · ${p.kos} KOs` : "";
};

module.exports = {
  title: "Kuppelkrawall",
  icon: "28",
  seconds: 480,
  duration: () => 900,
  minPlayers: 1,
  category: "Action",
  difficulty: "Mittel",
  description: "Schubs die anderen vom Brett, bevor der Rand einbricht. Nach jeder Runde gibt es einen neuen Trick, Runde 7 zählt doppelt.",
  controls: "WASD laufen · Maus zielen · Klick schießen · Leertaste Sprint · Q Trick",
  init, input, tick, view, score, detail,
  _test: { rng, applyPick },
};
