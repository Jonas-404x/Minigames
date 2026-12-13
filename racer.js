"use strict";
const R = require("./public/race-shared");
const isBot = (id) => id.startsWith("bot:");
// Bots fahren die Ideallinie mit Vorausschau; jede Stufe bremst etwas früher.
const BOT_SKILL = [0.86, 0.93, 0.99];
function botControls(g, id, p, now) {
  const skill = BOT_SKILL[(Number(id.slice(4)) - 1) % BOT_SKILL.length] || 0.9,
    n = R.nearest(g.track, p),
    pts = g.track.points,
    look = pts[(n.index + Math.round(4 + p.speed * 0.07)) % pts.length],
    angle = R.wrap(Math.atan2(look.x - p.x, look.z - p.z) - p.heading),
    next = g.track.segments[(n.index + 7) % g.track.segments.length],
    curve = Math.abs(R.wrap(Math.atan2(next.dx, next.dz) - n.angle)),
    limit = (curve > 0.5 ? 15 : curve > 0.25 ? 23 : 34) * (0.7 + skill * 0.35);
  // Steckt fest oder weit neben der Strecke: zurücksetzen wie ein Mensch mit R.
  if (p.speed < 2 && now - p.lapAt > 3000) p.stuck = (p.stuck || 0) + 1;
  else p.stuck = 0;
  if ((p.stuck > 120 || n.distance > g.track.width * 1.6) && now - p.resetAt > 2000) {
    p.stuck = 0;
    game.input(g, id, { action: "reset" }, now);
  }
  return {
    axis: -R.clamp(angle * 2.5, -1, 1),
    throttle: p.speed > limit ? -0.8 : 1,
    drift: false,
    seq: 0,
  };
}
function racer(p) {
  return {
    lap: 0,
    nextCheckpoint: 0,
    checkpoints: 0,
    progress: 0,
    finished: false,
    finishTime: null,
    bestLap: null,
    resets: 0,
    resetAt: -10000,
    collisions: 0,
    lastCollision: -10000,
    lastSeq: 0,
    draftUntil: 0,
    catchup: 0,
    place: 1,
    ...p,
  };
}
const game = {
  title: "Grand Prix",
  icon: "01",
  seconds: 360,
  category: "Skill",
  difficulty: "Racing",
  description:
    "Echte 3D-Rennen. Triff die Ideallinie, lade Drift-Boosts und riskiere die Abkürzung. Drei Strecken.",
  controls:
    "W / ↑ Gas · S / ↓ Bremse & Rückwärts · A D / ← → lenken · Leertaste driften · R zurück auf die Strecke",
  init(ids, startsAt, options = {}) {
    const settings = options.settings?.race || {},
      track = R.makeTrack(settings.track),
      laps = R.clamp(Math.round(settings.laps || 3), 1, 5),
      bots = R.clamp(Math.round(Number(settings.bots) || 0), 0, 3);
    const all = [...ids, ...Array.from({ length: bots }, (_, i) => "bot:" + (i + 1))];
    return {
      track,
      laps,
      collisions: settings.collisions !== false,
      finishAt: null,
      startsAt,
      players: Object.fromEntries(
        all.map((id, i) => [id, racer({ ...R.spawn(track, i), lapAt: startsAt, bot: isBot(id) })]),
      ),
    };
  },
  duration: (g) => Math.max(120, g.laps * 100),
  meta: (g) => ({
    track: g.track.id,
    laps: g.laps,
    collisions: g.collisions,
    length: g.track.length,
  }),
  input(g, id, input, now) {
    const p = g.players[id];
    if (input.action !== "reset" || p.finished || now - p.resetAt < 2000)
      return false;
    const index =
      g.track.checkpointIndices[
        (p.nextCheckpoint - 1 + g.track.checkpointIndices.length) %
          g.track.checkpointIndices.length
      ];
    const s = g.track.segments[p.checkpoints ? index : 0];
    const angle = Math.atan2(s.dx, s.dz);
    Object.assign(p, {
      // Before the first start-line crossing, reset behind the line, not directly on it.
      x: s.x - (p.checkpoints ? 0 : Math.sin(angle) * 7),
      z: s.z - (p.checkpoints ? 0 : Math.cos(angle) * 7),
      heading: angle,
      vx: 0,
      vz: 0,
      speed: 0,
      drift: 0,
      boostUntil: 0,
      resetAt: now,
      resetUntil: now + 800,
    });
    p.resets++;
    return true;
  },
  tick(g, dt, now, r) {
    const checkpoints = g.track.checkpointIndices,
      n = checkpoints.length;
    for (const [id, p] of Object.entries(g.players)) {
      if ((!isBot(id) && !r.connected.has(id)) || p.finished) continue;
      const c = isBot(id) ? botControls(g, id, p, now) : r.controls[id];
      R.stepCar(p, c, dt, g.track, now);
      p.lastSeq = c.seq || 0;
      // Fortschritt entlang der Strecke: Wer die Kurve weit außen fährt, zählt trotzdem.
      // Sprünge (Abkürzung übers Gras, Zurücksetzen) zählen nicht als Fahrt.
      const L = g.track.length,
        arc = R.nearest(g.track, p).at;
      if (p.arc == null) p.arc = arc;
      let moved = arc - p.arc;
      moved -= L * Math.round(moved / L);
      const steady = moved > 0 && moved < 25;
      for (let k = 0; steady && k < n; k++) {
        // Genau auf dem Checkpoint gelandet zählt auch (Rundung).
        let ahead = g.track.segments[checkpoints[p.nextCheckpoint]].at - p.arc;
        if (ahead < -1e-6) ahead += L;
        if (ahead > moved + 1e-6) break;
        if (p.nextCheckpoint === 0 && p.checkpoints > 0) {
          p.lap++;
          const lapTime = now - p.lapAt;
          p.bestLap =
            p.bestLap === null ? lapTime : Math.min(p.bestLap, lapTime);
          p.lapAt = now;
          if (p.lap >= g.laps) {
            p.finished = true;
            p.finishTime = now - g.startsAt;
            // Nur Menschen starten die Schlusszeit, Bots sollen niemandem das Ziel wegnehmen.
            if (!isBot(id)) g.finishAt ??= now + 15000;
          }
        }
        p.checkpoints++;
        p.nextCheckpoint = (p.nextCheckpoint + 1) % n;
        if (p.finished) break;
      }
      p.arc = arc;
      // Platz-Maß: erreichte Checkpoints plus Anteil der Strecke bis zum nächsten.
      // Rückwärts oder quer übers Feld bringt so nichts.
      const from = g.track.segments[checkpoints[(p.nextCheckpoint - 1 + n) % n]].at,
        to = g.track.segments[checkpoints[p.nextCheckpoint]].at,
        span = (((to - from) % L) + L) % L || L,
        part = (((arc - from) % L) + L) % L;
      p.progress = p.checkpoints + Math.min(0.999, part <= span ? part / span : 0);
      if (Math.abs(p.x) > 1500 || Math.abs(p.z) > 1500)
        game.input(g, id, { action: "reset" }, now);
    }
    // Windschatten: dicht hinter jemandem auf gerader Linie gibt es etwas Zug.
    const racing = Object.entries(g.players).filter(
      ([id, p]) => (isBot(id) || r.connected.has(id)) && !p.finished,
    );
    for (const [, a] of racing) {
      if (a.speed < 20) continue;
      const fx = Math.sin(a.heading),
        fz = Math.cos(a.heading);
      for (const [, b] of racing) {
        if (a === b) continue;
        const dx = b.x - a.x,
          dz = b.z - a.z,
          ahead = dx * fx + dz * fz,
          side = Math.abs(dx * fz - dz * fx);
        if (ahead > 3.5 && ahead < 16 && side < 2.6) {
          a.draftUntil = now + 250;
          break;
        }
      }
    }
    // Platzierung und Aufhol-Hilfe: wer weit hinten liegt, fährt etwas schneller.
    const order = Object.entries(g.players).sort(
      ([, a], [, b]) =>
        (b.finished - a.finished) ||
        (a.finished ? a.finishTime - b.finishTime : b.progress - a.progress),
    );
    const lead = order[0]?.[1].progress || 0;
    order.forEach(([, p], i) => {
      p.place = i + 1;
      p.catchup = p.finished ? 0 : R.clamp((lead - p.progress - 1) / 4, 0, 1);
    });
    if (g.collisions) {
      const all = Object.entries(g.players).filter(
        ([id, p]) =>
          (isBot(id) || r.connected.has(id)) && !p.finished && now >= (p.resetUntil || 0),
      );
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i][1],
            b = all[j][1],
            dx = b.x - a.x,
            dz = b.z - a.z,
            d = Math.hypot(dx, dz);
          if (d >= 3.4) continue;
          const nx = d > 0.001 ? dx / d : 1,
            nz = d > 0.001 ? dz / d : 0,
            push = (3.4 - d) / 2;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
          const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (closing > 0) {
            a.vx -= nx * closing * 0.65;
            a.vz -= nz * closing * 0.65;
            b.vx += nx * closing * 0.65;
            b.vz += nz * closing * 0.65;
            if (now - a.lastCollision > 700) {
              a.collisions++;
              b.collisions++;
              a.lastCollision = b.lastCollision = now;
            }
          }
        }
    }
    return (
      [...r.connected].every((id) => g.players[id].finished) ||
      (g.finishAt !== null && now >= g.finishAt)
    );
  },
  view: (g) => ({ players: g.players, finishAt: g.finishAt }),
  score: (g, id) =>
    g.players[id].finished
      ? 1e9 - g.players[id].finishTime
      : Math.round(g.players[id].progress * 10000),
  detail: (g, id) => {
    const p = g.players[id];
    const field = Object.keys(g.players).length,
      // Nur mit Bots: die Ergebnisliste zeigt Menschen, der echte Platz steht dann hier.
      place = Object.keys(g.players).some(isBot) ? "Platz " + p.place + " von " + field + " · " : "";
    return p.finished
      ? place + (p.finishTime / 1000).toFixed(2) + " s"
      : place +
          p.lap +
          "/" +
          g.laps +
          " Runden · " +
          Math.round(p.topSpeed * 3.6 || 0) +
          " km/h Spitze";
  },
};
module.exports = () => game;
module.exports.game = game;
