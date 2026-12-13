/* Puttpanik: Minigolf in der Draufsicht. Alle spielen gleichzeitig ihre eigene Runde über
   sechs Bahnen; wer auf derselben Bahn ist, sieht die anderen Bälle. Die Physik kommt aus
   golf-shared.js, genau wie auf dem Server. Der eigene Ball rollt lokal sofort los. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure,
    G = window.GiGGolf;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    meId = () => socket.id,
    PULL = 210; // so weit ziehen (Weltpixel) = voller Schlag

  const THEMES = {
    garden: { turf: "#4f9a57", turf2: "#468d4e", edge: "#2f5e36", wall: "#c9a27a", wallTop: "#e3c49c", bg: "#2c4a2f" },
    lagoon: { turf: "#4aa58a", turf2: "#42977e", edge: "#24584b", wall: "#e8dcc2", wallTop: "#fff6e2", bg: "#1f4b54" },
    sunset: { turf: "#7c9a4a", turf2: "#718d43", edge: "#4a5d2c", wall: "#b4553a", wallTop: "#d9784f", bg: "#5a2f2c" },
    dunes: { turf: "#8fa75a", turf2: "#849b52", edge: "#5f7038", wall: "#c99a5b", wallTop: "#e4bd7f", bg: "#6b5235" },
    night: { turf: "#2f6b5b", turf2: "#2a6152", edge: "#163b33", wall: "#59607a", wallTop: "#7e86a6", bg: "#141a2c" },
    coast: { turf: "#5d9c62", turf2: "#548f59", edge: "#33603a", wall: "#a7a19a", wallTop: "#cfc9c0", bg: "#29475c" },
  };

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game golfg";
  root.id = "golf";
  root.setAttribute("aria-label", "Puttpanik");
  root.innerHTML = `
    <canvas id="gfCanvas"></canvas>
    <header class="gfhud">
      <div class="gfhole"><small id="gfNo">Loch 1/6</small><b id="gfName"></b></div>
      <div class="gfshots"><small>Schläge</small><b id="gfShots">0</b><span id="gfPar">Par 3</span></div>
    </header>
    <ol class="gfcard" id="gfCard"></ol>
    <div class="gfpop" id="gfPop"></div>
    <div class="gfend" id="gfEnd" hidden></div>
    <p class="gfhint" id="gfHint">Ziehen und loslassen: je weiter, desto fester. Pfeiltasten und Leertaste gehen auch.</p>`;
  document.body.append(root);
  const canvas = $("gfCanvas"),
    ctx = canvas.getContext("2d");

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    own = null, // lokaler Ball
    ownMode = "server", // server | rolling | wait
    aim = null, // {dx, dy} in Weltkoordinaten, Länge 0..1
    dragging = null,
    keyAim = { angle: -0.4, power: 0.45, on: false },
    raf = 0,
    lastT = 0,
    dpr = 1,
    view2 = { s: 1, ox: 0, oy: 0, rot: false },
    trail = [],
    splash = null,
    cardKey = "",
    cardCount = -1,
    lastResultAt = 0,
    hudKey = "",
    swing = null; // Schwung des Schlägers nach einem Schlag
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const figOf = (id) => player(id)?.avatar?.figure;
  const colorOf = (id) => figOf(id)?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  const gameT = () => (view ? view.t + (performance.now() - snapAt) / 1000 : 0);

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "golf" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    own = null;
    ownMode = "server";
    aim = dragging = null;
    trail = [];
    splash = null;
    cardKey = hudKey = "";
    cardCount = -1;
    lastResultAt = 0;
    root.classList.add("on");
    document.body.classList.add("in-game");
    $("gfHint").hidden = false;
    $("gfEnd").hidden = true;
    resize();
    cancelAnimationFrame(raf);
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    active = false;
    roundId = null;
    root.classList.remove("on");
    if (!document.querySelector(".game.on")) document.body.classList.remove("in-game");
    cancelAnimationFrame(raf);
  }
  S.on("room", sync);
  S.on("left", () => active && stop());
  S.on("perf", () => active && resize());
  addEventListener("resize", () => active && resize());
  function resize() {
    dpr = S.perf?.() ? 1 : Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    layout();
  }
  // Querformat: Bahn liegt quer. Hochkant: Bahn um 90° gedreht, Start unten, Loch oben.
  function layout() {
    const W = canvas.width,
      H = canvas.height,
      many = view ? Object.keys(view.players).length > 1 : false,
      top = (many ? 112 : 76) * dpr,
      bottom = 28 * dpr,
      rot = H > W * 1.1,
      fw = rot ? G.H : G.W,
      fh = rot ? G.W : G.H,
      s = Math.min((W - 24 * dpr) / fw, (H - top - bottom) / fh);
    view2 = { s, rot, ox: (W - fw * s) / 2, oy: top + (H - top - bottom - fh * s) / 2 };
  }
  function toWorld(cx, cy) {
    const r = canvas.getBoundingClientRect(),
      sx = (cx - r.left) * dpr,
      sy = (cy - r.top) * dpr,
      { s, ox, oy, rot } = view2;
    return rot ? { x: G.W - (sy - oy) / s, y: (sx - ox) / s } : { x: (sx - ox) / s, y: (sy - oy) / s };
  }

  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
    view = packet.data;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const s = view.players[meId()];
    if (!s) return;
    if (!own || own.hole !== s.hole) {
      if (own && s.hole > own.hole) holed(s);
      own = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, hole: s.hole, waterAt: s.waterAt };
      ownMode = "server";
      trail = [];
    } else if (s.waterAt > (own.waterAt || 0)) {
      own.waterAt = s.waterAt;
      splashAt(own.x, own.y);
      Object.assign(own, { x: s.x, y: s.y, vx: 0, vy: 0 });
      ownMode = "server";
      trail = [];
    } else if (ownMode === "server") Object.assign(own, { x: s.x, y: s.y, vx: s.vx, vy: s.vy });
    else if (ownMode === "wait" || (ownMode === "rolling" && Math.hypot(s.vx, s.vy) < 1 && Math.hypot(own.vx, own.vy) < 1)) {
      // Beide liegen: auf den Server einrasten (meist nur Bruchteile eines Pixels)
      Object.assign(own, { x: s.x, y: s.y, vx: s.vx, vy: s.vy });
      ownMode = "server";
    }
    paintCard();
  });

  /* ---------- Schlagen ---------- */
  const me = () => view?.players[meId()];
  function canShoot() {
    const p = me();
    return (
      active &&
      p &&
      !p.finished &&
      S.room?.phase === "playing" &&
      logicalNow() >= Math.max(S.room.round.startsAt, p.readyAt) &&
      own &&
      Math.hypot(own.vx, own.vy) < 7 &&
      ownMode !== "wait"
    );
  }
  function shoot(dx, dy) {
    if (!canShoot()) return;
    const v = G.launch(dx, dy);
    if (!v) return;
    socket.emit("input", { roundId, action: "shoot", dx, dy });
    const len = Math.hypot(dx, dy) || 1;
    swing = { at: performance.now(), x: own.x, y: own.y, ux: dx / len, uy: dy / len, pull: len };
    Object.assign(own, v);
    ownMode = "rolling";
    trail = [{ x: own.x, y: own.y }];
    aim = null;
    $("gfHint").hidden = true;
    SFX.shoot?.();
    navigator.vibrate?.(12);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!canShoot()) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    dragging = { id: e.pointerId, start: toWorld(e.clientX, e.clientY) };
    aim = null;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const p = toWorld(e.clientX, e.clientY),
      dx = (dragging.start.x - p.x) / PULL,
      dy = (dragging.start.y - p.y) / PULL,
      len = Math.hypot(dx, dy);
    aim = len < 0.045 ? null : { dx: dx / Math.max(1, len), dy: dy / Math.max(1, len) };
  });
  const release = (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    dragging = null;
    if (aim && e.type === "pointerup") shoot(aim.dx, aim.dy);
    aim = null;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    dragging = aim = null;
  });
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen()) return;
    const k = e.key;
    if (k === "Escape" && (dragging || keyAim.on)) {
      dragging = aim = null;
      keyAim.on = false;
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(k)) return;
    e.preventDefault();
    if (!canShoot()) return;
    if (!keyAim.on && own) {
      // Startrichtung: aufs Loch
      const h = G.courses[own.hole].hole;
      keyAim = { angle: Math.atan2(h.y - own.y, h.x - own.x), power: keyAim.power, on: true };
    }
    const f = e.shiftKey ? 4 : 1;
    if (k === "ArrowLeft") keyAim.angle -= 0.03 * f;
    else if (k === "ArrowRight") keyAim.angle += 0.03 * f;
    else if (k === "ArrowUp") keyAim.power = clamp(keyAim.power + 0.03 * f, 0.06, 1);
    else if (k === "ArrowDown") keyAim.power = clamp(keyAim.power - 0.03 * f, 0.06, 1);
    else if (k === " ") {
      keyAim.on = false;
      shoot(Math.cos(keyAim.angle) * keyAim.power, Math.sin(keyAim.angle) * keyAim.power);
      return;
    }
    aim = { dx: Math.cos(keyAim.angle) * keyAim.power, dy: Math.sin(keyAim.angle) * keyAim.power };
  });

  /* ---------- Ereignisse ---------- */
  function pop(html, cls) {
    const el = $("gfPop");
    el.innerHTML = html;
    el.className = "gfpop";
    void el.offsetWidth;
    el.className = "gfpop show " + (cls || "");
  }
  const NAMES = { "-3": "Albatros!", "-2": "Eagle!", "-1": "Birdie!", 0: "Par", 1: "Bogey", 2: "Doppel-Bogey" };
  function holed(s) {
    const r = s.lastResult;
    if (!r || r.at === lastResultAt) return;
    lastResultAt = r.at;
    const d = r.strokes - r.par,
      word = r.strokes === 1 ? "Hole in One!" : NAMES[d] || `+${d}`;
    pop(`${word}<small>${r.strokes} ${r.strokes === 1 ? "Schlag" : "Schläge"} · Par ${r.par}</small>`, d < 0 || r.strokes === 1 ? "good" : d > 1 ? "meh" : "");
    (d <= 0 ? SFX.win : SFX.lap)?.();
    navigator.vibrate?.([20, 40, 20]);
  }
  function splashAt(x, y) {
    splash = { x, y, t: 0 };
    SFX.crumble?.();
    pop("Platsch! <small>+1 Strafschlag</small>", "meh");
  }

  /* ---------- Zeichnen ---------- */
  function frame(t) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (own && ownMode === "rolling") {
      const r = G.stepBall(own, dt, G.courses[own.hole], gameT());
      if (r.impact) SFX.tap?.();
      if (r.cup || r.water) {
        ownMode = "wait";
        if (r.water) own.vx = own.vy = 0;
      }
      trail.push({ x: own.x, y: own.y });
      if (trail.length > 40) trail.shift();
    }
    draw();
    paintHud();
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  }
  function draw() {
    const W = canvas.width,
      H = canvas.height,
      hole = own?.hole ?? me()?.hole ?? 0,
      course = G.courses[Math.min(hole, G.courses.length - 1)],
      th = THEMES[course.theme] || THEMES.garden,
      { s, ox, oy, rot } = view2,
      time = gameT(),
      now = performance.now() / 1000,
      lite = S.perf?.();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, W, H);
    // Weltkoordinaten
    ctx.save();
    if (rot) {
      ctx.translate(ox, oy + G.W * s);
      ctx.rotate(-Math.PI / 2);
    } else ctx.translate(ox, oy);
    ctx.scale(s, s);
    // Rasen mit Mähstreifen und Rand
    ctx.fillStyle = th.edge;
    rr(-14, -14, G.W + 28, G.H + 28, 22);
    ctx.fill();
    ctx.fillStyle = th.turf;
    ctx.fillRect(0, 0, G.W, G.H);
    ctx.fillStyle = th.turf2;
    for (let x = 0; x < G.W; x += 90) ctx.fillRect(x, 0, 45, G.H);
    // Sand
    for (const b of course.sand) {
      ctx.fillStyle = "#e6cf98";
      rr(b.x, b.y, b.w, b.h, 18);
      ctx.fill();
      if (!lite) {
        ctx.fillStyle = "rgba(160,120,60,.25)";
        for (let i = 0; i < (b.w * b.h) / 260; i++) {
          const px = b.x + 8 + ((i * 37.3) % (b.w - 16)),
            py = b.y + 8 + ((i * 53.1) % (b.h - 16));
          ctx.fillRect(px, py, 2, 2);
        }
      }
    }
    // Beschleuniger: Pfeile laufen in Schubrichtung
    for (const b of course.boosts || []) {
      ctx.fillStyle = "rgba(255,248,236,.13)";
      rr(b.x, b.y, b.w, b.h, 12);
      ctx.fill();
      ctx.save();
      rr(b.x, b.y, b.w, b.h, 12);
      ctx.clip();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(Math.atan2(b.dy, b.dx));
      const span = Math.hypot(b.w, b.h),
        off = ((now * 70) % 34) - span / 2;
      ctx.strokeStyle = "rgba(242,182,50,.85)";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let x = off; x < span / 2; x += 34) {
        ctx.beginPath();
        ctx.moveTo(x - 9, -14);
        ctx.lineTo(x + 4, 0);
        ctx.lineTo(x - 9, 14);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Wasser mit Wellen
    for (const b of course.water) {
      ctx.fillStyle = "#3b82b8";
      rr(b.x, b.y, b.w, b.h, 16);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const yy = b.y + ((i + 0.5) * b.h) / 4,
          ph = now * 1.4 + i;
        ctx.beginPath();
        for (let x = b.x + 12; x < b.x + b.w - 12; x += 6) ctx.lineTo(x, yy + Math.sin(x * 0.06 + ph) * 3);
        ctx.stroke();
      }
    }
    // Loch mit Fahne
    const hx = course.hole.x,
      hy = course.hole.y;
    ctx.fillStyle = "rgba(255,255,255,.18)";
    ctx.beginPath();
    ctx.arc(hx, hy, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1b1410";
    ctx.beginPath();
    ctx.arc(hx, hy, 12, 0, Math.PI * 2);
    ctx.fill();
    // Wände mit Schatten und Oberkante
    G.walls(course, time).forEach((b, i) => {
      const gate = i >= course.walls.length;
      ctx.fillStyle = "rgba(0,0,0,.22)";
      rr(b.x + 5, b.y + 6, b.w, b.h, 5);
      ctx.fill();
      ctx.fillStyle = gate ? "#e8662c" : th.wall;
      rr(b.x, b.y, b.w, b.h, 5);
      ctx.fill();
      if (gate) {
        // Warnstreifen auf beweglichen Toren
        ctx.save();
        rr(b.x, b.y, b.w, b.h, 5);
        ctx.clip();
        ctx.strokeStyle = "rgba(255,248,236,.55)";
        ctx.lineWidth = 6;
        for (let k = -b.w; k < b.h + b.w; k += 16) {
          ctx.beginPath();
          ctx.moveTo(b.x, b.y + k);
          ctx.lineTo(b.x + b.w, b.y + k + b.w);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      ctx.fillStyle = th.wallTop;
      rr(b.x + 3, b.y + 3, b.w - 6, Math.min(8, b.h - 6), 3);
      ctx.fill();
    });
    // Schräge Banden
    ctx.lineCap = "round";
    for (const r of course.rails || []) {
      const t = (r.t || 7) * 2;
      ctx.strokeStyle = "rgba(0,0,0,.22)";
      ctx.lineWidth = t;
      ctx.beginPath();
      ctx.moveTo(r.x1 + 5, r.y1 + 6);
      ctx.lineTo(r.x2 + 5, r.y2 + 6);
      ctx.stroke();
      ctx.strokeStyle = th.wall;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();
      ctx.strokeStyle = th.wallTop;
      ctx.lineWidth = Math.max(3, t * 0.35);
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();
    }
    // Pilz-Bumper
    for (const b of course.bumpers) {
      ctx.fillStyle = "rgba(0,0,0,.22)";
      ctx.beginPath();
      ctx.arc(b.x + 4, b.y + 6, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e8662c";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4ead8";
      for (const [a, d] of [[0.3, 0.45], [2.4, 0.5], [4.3, 0.4]]) {
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * b.r * d, b.y + Math.sin(a) * b.r * d, b.r * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Fahne (über allem, flattert, zeigt immer nach oben auf dem Bildschirm)
    ctx.save();
    ctx.translate(hx, hy);
    if (rot) ctx.rotate(Math.PI / 2);
    ctx.translate(-hx, -hy);
    ctx.strokeStyle = "#f4ead8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx, hy - 56);
    ctx.stroke();
    ctx.fillStyle = "#e8662c";
    ctx.beginPath();
    ctx.moveTo(hx, hy - 56);
    const wave = Math.sin(now * 5) * 4;
    ctx.quadraticCurveTo(hx + 18, hy - 50 + wave, hx + 32, hy - 46);
    ctx.lineTo(hx, hy - 36);
    ctx.fill();
    ctx.restore();
    // Spritzer
    if (splash) {
      splash.t += 1 / 60;
      ctx.strokeStyle = `rgba(255,255,255,${1 - splash.t})`;
      ctx.lineWidth = 3;
      for (const k of [1, 1.7]) {
        ctx.beginPath();
        ctx.arc(splash.x, splash.y, 6 + splash.t * 40 * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (splash.t > 1) splash = null;
    }
    // Andere Bälle auf derselben Bahn
    if (view)
      for (const [id, p] of Object.entries(view.players)) {
        if (id === meId() || p.finished || p.hole !== hole) continue;
        const q = { ...p };
        const el = Math.min(0.2, (performance.now() - snapAt) / 1000);
        if (Math.hypot(q.vx, q.vy) > 1 && el > 0) G.stepBall(q, el, course, view.t);
        ball(q.x, q.y, colorOf(id), 0.55, nameOf(id), s);
      }
    // Spur und eigener Ball
    if (trail.length > 1) {
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      trail.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    }
    const p = me();
    if (own && p && !p.finished && !(ownMode === "wait" && Math.hypot(own.x - hx, own.y - hy) < 2)) {
      if (aim) drawAim(course, time);
      ball(own.x, own.y, colorOf(meId()), 1, null, s);
      if (canShoot() || aim) club(course, now);
      // Bereit-Ring, wenn man schlagen kann
      if (canShoot() && !aim) {
        ctx.strokeStyle = `rgba(255,255,255,${0.35 + Math.sin(now * 4) * 0.2})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(own.x, own.y, G.R + 9 + Math.sin(now * 4) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Schwung nach dem Schlag: der Schläger schwingt durch und blendet aus
    if (swing) {
      const k = (performance.now() - swing.at) / 1000;
      if (k > 0.6) swing = null;
      else {
        const back = 12 + swing.pull * 46,
          d = k < 0.08 ? back * (1 - k / 0.08) : -Math.min(G.R + 30, (k - 0.08) * 300);
        ctx.globalAlpha = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.3;
        putter(swing.x, swing.y, -swing.ux, -swing.uy, d);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  // Putter in der Draufsicht: Kopf quer hinter dem Ball, Schaft zum Spieler hin
  function putter(x, y, ux, uy, d) {
    const hx = x + ux * (G.R + 7 + d),
      hy = y + uy * (G.R + 7 + d),
      px = -uy,
      py = ux;
    // Schaft: vom Kopf schräg nach hinten zur Hand
    const gx = hx - ux * 30 + px * 64,
      gy = hy - uy * 30 + py * 64;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(0,0,0,.25)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(hx + 3, hy + 5);
    ctx.lineTo(gx + 3, gy + 5);
    ctx.stroke();
    ctx.strokeStyle = "#cfd4db";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(gx, gy);
    ctx.stroke();
    // Griff
    ctx.strokeStyle = "#2b1f17";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(hx + (gx - hx) * 0.72, hy + (gy - hy) * 0.72);
    ctx.lineTo(gx, gy);
    ctx.stroke();
    // Kopf
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(Math.atan2(uy, ux));
    ctx.fillStyle = "rgba(0,0,0,.25)";
    rr(-4, -13 + 4, 9, 26, 3);
    ctx.fill();
    ctx.fillStyle = "#e9ecef";
    rr(-5, -14, 9, 28, 3);
    ctx.fill();
    ctx.fillStyle = "#8a929c";
    rr(-5, -14, 3, 28, 2);
    ctx.fill();
    ctx.restore();
  }
  function club(course, now) {
    let ux, uy, d;
    if (aim) {
      const len = Math.hypot(aim.dx, aim.dy) || 1;
      ux = -aim.dx / len;
      uy = -aim.dy / len;
      d = 4 + len * 46;
    } else {
      const h = course.hole,
        a = Math.atan2(h.y - own.y, h.x - own.x);
      ux = -Math.cos(a);
      uy = -Math.sin(a);
      d = 2 + Math.sin(now * 2.2) * 1.5;
    }
    putter(own.x, own.y, ux, uy, d);
  }
  function ball(x, y, color, alpha, label, s) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(0,0,0,.28)";
    ctx.beginPath();
    ctx.arc(x + 2.5, y + 3.5, G.R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fbf7ee";
    ctx.beginPath();
    ctx.arc(x, y, G.R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, G.R * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (label) {
      ctx.save();
      ctx.translate(x, y - G.R - 6);
      if (view2.rot) ctx.rotate(Math.PI / 2);
      ctx.font = `600 ${Math.round(12)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.fillText(label, 0, view2.rot ? 18 : 0);
      ctx.restore();
    }
  }
  function drawAim(course, time) {
    const len = Math.hypot(aim.dx, aim.dy);
    // Vorschau nur bis kurz nach der ersten Bande: hilft beim Zielen, spielt aber nicht für dich
    const pts = G.preview(own, aim.dx, aim.dy, course, time);
    let cut = pts.length,
      seen = 0;
    for (let i = 1; i < pts.length; i++)
      if (pts[i].impact && ++seen === 1) {
        cut = Math.min(pts.length, i + 6);
        break;
      }
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for (let i = 1; i < cut; i += 2) {
      ctx.globalAlpha = 1 - i / cut;
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Zugband hinter dem Ball, Farbe zeigt die Stärke
    const back = { x: own.x - aim.dx * PULL * 0.5, y: own.y - aim.dy * PULL * 0.5 };
    ctx.strokeStyle = len > 0.8 ? "#e8662c" : len > 0.45 ? "#f2b632" : "#f4ead8";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(own.x, own.y);
    ctx.lineTo(back.x, back.y);
    ctx.stroke();
  }

  /* ---------- HUD und Scorecard ---------- */
  function paintHud() {
    const p = me();
    if (!p) return;
    const hole = Math.min(p.hole, G.courses.length - 1),
      c = G.courses[hole],
      key = p.hole + "|" + p.holeShots + "|" + p.finished + "|" + view.finishAt;
    if (key === hudKey) return;
    hudKey = key;
    $("gfNo").textContent = p.finished ? "Fertig" : `Loch ${p.hole + 1}/${G.courses.length}`;
    $("gfName").textContent = p.finished ? "Alle Bahnen gespielt" : c.name;
    $("gfShots").textContent = p.finished ? p.shots : p.holeShots;
    const par = G.courses.slice(0, p.hole).reduce((n, x) => n + x.par, 0),
      used = p.card.reduce((n, v) => n + v, 0),
      diff = used - par;
    $("gfPar").textContent = p.finished ? (diff === 0 ? "Par" : (diff > 0 ? "+" : "") + diff) : `Par ${c.par}`;
    if (view.finishAt) {
      $("gfEnd").hidden = false;
      $("gfEnd").textContent = p.finished ? "Fertig! Die anderen haben noch kurz Zeit." : "Jemand ist durch: noch 30 Sekunden!";
    }
  }
  function paintCard() {
    const ids = Object.keys(view.players);
    const key = ids.map((id) => id + view.players[id].hole + "/" + view.players[id].shots + view.players[id].finished).join();
    if (key === cardKey) return;
    cardKey = key;
    const par = (h) => G.courses.slice(0, h).reduce((n, c) => n + c.par, 0);
    const rows = ids
      .map((id) => {
        const p = view.players[id],
          used = p.card.reduce((n, v) => n + v, 0);
        return { id, p, diff: used - par(p.hole) };
      })
      .sort((a, b) => b.p.hole - a.p.hole || a.diff - b.diff);
    if (cardCount !== ids.length) {
      cardCount = ids.length;
      $("gfCard").hidden = ids.length < 2;
      layout();
    }
    $("gfCard").innerHTML = rows
      .map(
        ({ id, p, diff }) =>
          `<li class="${id === meId() ? "me" : ""}" style="--c:${esc(colorOf(id))}"><i></i><b>${esc(nameOf(id))}</b><span>${p.finished ? "✓" : "Loch " + (p.hole + 1)}</span><em>${p.hole ? (diff === 0 ? "E" : (diff > 0 ? "+" : "") + diff) : "–"}</em></li>`,
      )
      .join("");
  }

  window.GiGGolfClient = {
    state: () => ({ active, view, own, ownMode, view2 }),
    toScreen: (x, y) => {
      const { s, ox, oy, rot } = view2,
        r = canvas.getBoundingClientRect();
      return rot ? { x: r.left + (ox + y * s) / dpr, y: r.top + (oy + (G.W - x) * s) / dpr } : { x: r.left + (ox + x * s) / dpr, y: r.top + (oy + y * s) / dpr };
    },
  };
})();
