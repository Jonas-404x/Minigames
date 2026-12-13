/* Kuppelkrawall im Browser: Zeichnen, Steuerung, Vorhersage der eigenen Figur, Trickwahl, Ergebnis. */
(function () {
  "use strict";
  const S = window.GiG.client,
    AS = window.ArenaShared,
    FIG = window.GiGFigure,
    SFX = window.GiGSfx,
    { $, esc, rpc, socket, toast } = S;
  const canvas = $("arenaCanvas"),
    ctx = canvas.getContext("2d");
  const TRICK_ICON = { bounce: "↯", heavy: "⬢", double: "⁑", quick: "»", boomerang: "◠", wave: "◎", goo: "●", bridge: "▦" };
  const NAMES_BOT = { "bot:1": "Bot Kalle", "bot:2": "Bot Pia", "bot:3": "Bot Rudi" };
  const BOT_FIG = {
    "bot:1": { top: "#5a5a5a", hair: "buzz", hairC: "#5a5a5a", skin: "#d9dde3", eyes: "sleepy", mouth: "smirk", base: "cream" },
    "bot:2": { top: "#4a382b", hair: "none", skin: "#d9dde3", acc: "glasses", base: "cream" },
    "bot:3": { top: "#6b5646", hair: "spiky", hairC: "#5a5a5a", skin: "#d9dde3", eyes: "wink", base: "cream" },
  };

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    snaps = [], // {at (performance.now), serverNow, data}
    view = null,
    seenEvents = new Set(),
    fx = [],
    shake = 0,
    lastPhase = null,
    lastRound = 0,
    countdownShown = -1,
    pred = null, // eigene Figur, lokal vorhergesagt
    seq = 0,
    myPick = null;
  const input = { up: 0, down: 0, left: 0, right: 0, mx: 0, my: 0, aimX: innerWidth / 2, aimY: innerHeight / 2, fire: false, stickX: 0, stickY: 0, touchAim: null };
  const meId = () => socket.id;

  function logicalNow() {
    const s = snaps[snaps.length - 1];
    if (!s) return 0;
    return s.serverNow + (performance.now() - s.at);
  }
  function roundTime() {
    return view ? logicalNow() - view.roundStart : 0;
  }

  /* ---------- Figuren als Bilder ---------- */
  const figCache = new Map();
  function figImage(id) {
    const p = S.room?.players.find((x) => x.id === id);
    const f = p?.avatar?.figure || BOT_FIG[id] || FIG.DEFAULT;
    const key = id + JSON.stringify(f);
    let img = figCache.get(key);
    if (!img) {
      img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160" viewBox="0 -8 60 80">${FIG.body(f, { ring: "#fff8ec" })}</svg>`);
      figCache.set(key, img);
      if (figCache.size > 64) figCache.delete(figCache.keys().next().value);
    }
    return img;
  }
  const nameOf = (id) => S.room?.players.find((x) => x.id === id)?.name || NAMES_BOT[id] || "?";
  const colorOf = (id) => {
    const p = S.room?.players.find((x) => x.id === id);
    return p?.avatar?.figure?.top || BOT_FIG[id]?.top || "#cdb9a4";
  };

  /* ---------- Ein- und Ausblenden ---------- */
  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "arena" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && !active) start(room);
    else if (!on && active) stop();
    if (on && room.round.id !== roundId) start(room);
    if (active) paintOverlay();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    snaps = [];
    view = null;
    seenEvents = new Set();
    fx = [];
    pred = null;
    lastPhase = null;
    lastRound = 0;
    myPick = null;
    countdownShown = -1;
    document.body.classList.add("in-game");
    document.body.classList.toggle("is-touch", matchMedia("(pointer:coarse)").matches);
    resize();
  }
  function stop() {
    active = false;
    roundId = null;
    document.body.classList.remove("in-game");
    $("overlay").innerHTML = "";
    $("banner").innerHTML = "";
    $("hud").innerHTML = "";
    $("abil").innerHTML = "";
    releaseKeys();
  }
  S.on("room", sync);
  S.on("left", stop);
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data) return;
    const s = { at: performance.now(), serverNow: packet.serverNow, data: packet.data };
    snaps.push(s);
    if (snaps.length > 30) snaps.shift();
    view = packet.data;
    onSnapshot();
  });

  /* ---------- Neue Daten vom Server ---------- */
  function onSnapshot() {
    const me = view.players.find((p) => p.id === meId());
    // Phasenwechsel
    if (view.phase !== lastPhase || view.round !== lastRound) {
      if (view.phase === "ready" || (view.phase === "play" && lastPhase == null)) pred = null;
      if (view.phase === "pick") myPick = view.picked?.[meId()] ? true : null;
      lastPhase = view.phase;
      lastRound = view.round;
      paintOverlay();
    }
    // Ereignisse einmal abspielen
    for (const e of view.events || []) {
      if (seenEvents.has(e.id)) continue;
      seenEvents.add(e.id);
      if (logicalNow() - e.at > 1200) continue;
      playEvent(e, me);
    }
    if (seenEvents.size > 400) seenEvents = new Set([...seenEvents].slice(-200));
    // Eigene Figur abgleichen
    if (me && me.alive && view.phase === "play") {
      if (!pred) pred = { x: me.x, y: me.y, vx: 0, vy: 0, kx: 0, ky: 0 };
      else {
        const lead = Math.min(0.15, (S.clock.rtt || 80) / 2000);
        const sx = me.x + me.vx * lead,
          sy = me.y + me.vy * lead;
        const ex = sx - pred.x,
          ey = sy - pred.y,
          err = Math.hypot(ex, ey);
        if (err > 1.6) Object.assign(pred, { x: me.x, y: me.y, vx: 0, vy: 0, kx: 0, ky: 0 });
        else {
          pred.x += ex * 0.22;
          pred.y += ey * 0.22;
          // Schubser vom Server sofort übernehmen
          const dvx = me.vx - (pred.vx + pred.kx),
            dvy = me.vy - (pred.vy + pred.ky);
          if (Math.hypot(dvx, dvy) > 2.5) {
            pred.kx += dvx * 0.8;
            pred.ky += dvy * 0.8;
          }
        }
      }
    } else if (!me?.alive) pred = null;
  }
  function playEvent(e, me) {
    const mine = e.who === meId(),
      byMe = e.by === meId();
    if (e.type === "hit") {
      fx.push({ kind: "burst", x: e.x, y: e.y, t: 0, color: "#fff8ec" });
      if (mine) shake = 0.35;
      if (mine || byMe) SFX.hit();
    } else if (e.type === "fall") {
      fx.push({ kind: "puff", x: e.x, y: e.y, t: 0 });
      SFX.fall();
      if (byMe) fx.push({ kind: "text", x: e.x, y: e.y, t: 0, text: "KO!" });
    } else if (e.type === "wave") {
      fx.push({ kind: "ring", x: e.x, y: e.y, t: 0 });
      SFX.trick();
      if (!mine && me && Math.hypot(me.x - e.x, me.y - e.y) < 2.6) shake = 0.4;
    } else if (e.type === "dash") {
      if (mine) SFX.dash();
    } else if (e.type === "bridge") {
      SFX.trick();
    } else if (e.type === "rescue") {
      fx.push({ kind: "text", x: AS.W / 2, y: AS.H / 2 - 1, t: 0, text: nameOf(e.who) + " gerettet!" });
      SFX.trick();
    } else if (e.type === "round") {
      if (e.winner === meId()) SFX.win();
    }
  }

  /* ---------- Steuerung ---------- */
  function releaseKeys() {
    Object.assign(input, { up: 0, down: 0, left: 0, right: 0, fire: false, stickX: 0, stickY: 0, touchAim: null });
  }
  const KEYS = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right" };
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen()) return;
    if (KEYS[e.code]) {
      input[KEYS[e.code]] = 1;
      e.preventDefault();
    } else if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
      e.preventDefault();
      if (!e.repeat) doDash();
    } else if (e.code === "KeyQ" || e.code === "KeyE") {
      if (!e.repeat) doTrick();
    } else if (/^Digit[123]$/.test(e.code) && view?.phase === "pick") {
      const offer = view.offers?.[meId()]?.[Number(e.code.slice(-1)) - 1];
      if (offer) pick(offer);
    }
  });
  addEventListener("keyup", (e) => {
    if (KEYS[e.code]) input[KEYS[e.code]] = 0;
  });
  addEventListener("blur", releaseKeys);
  document.addEventListener("visibilitychange", () => document.hidden && releaseKeys());
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = canvas.getBoundingClientRect();
    input.aimX = e.clientX - r.left;
    input.aimY = e.clientY - r.top;
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = canvas.getBoundingClientRect();
    input.aimX = e.clientX - r.left;
    input.aimY = e.clientY - r.top;
    if (e.button === 2) return doTrick();
    if (e.button === 0) {
      input.fire = true;
      doShoot();
    }
  });
  addEventListener("pointerup", (e) => {
    if (e.pointerType === "mouse" && e.button === 0) input.fire = false;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // Touch: linker Stick zum Laufen, Knöpfe rechts. Zielen geht automatisch auf den nächsten Gegner.
  const stick = $("stick");
  let stickId = null;
  stick.parentElement.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.target.closest(".tbtn")) return;
    const r = stick.getBoundingClientRect();
    if (e.clientX > innerWidth / 2) return;
    stickId = e.pointerId;
    stick.style.left = Math.max(10, e.clientX - r.width / 2) + "px";
    stick.style.bottom = Math.max(10, innerHeight - e.clientY - r.height / 2) + "px";
    stick.setPointerCapture?.(e.pointerId);
    moveStick(e);
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    if (e.clientX < innerWidth / 2 && stickId == null) {
      stickId = e.pointerId;
      const r = stick.getBoundingClientRect();
      stick.style.left = Math.max(10, e.clientX - r.width / 2) + "px";
      stick.style.bottom = Math.max(10, innerHeight - e.clientY - r.height / 2) + "px";
      canvas.setPointerCapture?.(e.pointerId);
      moveStick(e);
    }
  });
  function moveStick(e) {
    const r = stick.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2),
      dy = (e.clientY - cy) / (r.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > 1) {
      dx /= l;
      dy /= l;
    }
    input.stickX = dx;
    input.stickY = dy;
    stick.firstElementChild.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
  }
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    input.stickX = input.stickY = 0;
    stick.firstElementChild.style.transform = "";
  };
  addEventListener("pointermove", (e) => e.pointerId === stickId && moveStick(e));
  addEventListener("pointerup", endStick);
  addEventListener("pointercancel", endStick);
  let fireHeld = false;
  $("tFire").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    fireHeld = true;
    doShoot();
  });
  addEventListener("pointerup", () => (fireHeld = false));
  $("tDash").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    doDash();
  });
  $("tTrick").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    doTrick();
  });

  function moveAxis() {
    let mx = input.right - input.left + input.stickX,
      my = input.down - input.up + input.stickY;
    const l = Math.hypot(mx, my);
    if (l > 1) {
      mx /= l;
      my /= l;
    }
    return [mx, my];
  }
  function myState() {
    return view?.players.find((p) => p.id === meId());
  }
  function nearestFoe(me) {
    let best = null,
      bd = Infinity;
    for (const p of view.players) {
      if (p.id === me.id || !p.alive || p.gone) continue;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }
  function aimAngle() {
    const me = myState();
    if (!me) return 0;
    const pos = pred || me;
    if (document.body.classList.contains("is-touch")) {
      const foe = nearestFoe(me);
      if (foe) {
        const lead = Math.hypot(foe.x - pos.x, foe.y - pos.y) / AS.SHOT_SPEED;
        return Math.atan2(foe.y + foe.vy * lead - pos.y, foe.x + foe.vx * lead - pos.x);
      }
      const [mx, my] = moveAxis();
      return Math.hypot(mx, my) > 0.2 ? Math.atan2(my, mx) : me.aim;
    }
    const [sx, sy] = toScreen(pos.x, pos.y);
    return Math.atan2(input.aimY - sy, input.aimX - sx);
  }
  let shotReadyAt = 0,
    dashReadyAt = 0;
  function canAct() {
    const me = myState();
    return active && view?.phase === "play" && me && me.alive && S.room?.phase === "playing";
  }
  function doShoot() {
    if (!canAct() || performance.now() < shotReadyAt) return;
    shotReadyAt = performance.now() + AS.SHOT_COOLDOWN * 1000 + 15;
    const a = aimAngle();
    socket.emit("input", { action: "shoot", aim: AS.encodeAim(a), roundId });
    SFX.shoot();
    if (pred) fx.push({ kind: "flash", x: pred.x + Math.cos(a) * 0.5, y: pred.y + Math.sin(a) * 0.5, t: 0 });
  }
  function doDash() {
    if (!canAct() || performance.now() < dashReadyAt) return;
    const me = myState();
    if (me.cdDash > 0.05) return;
    dashReadyAt = performance.now() + 400;
    const [mx, my] = moveAxis();
    socket.emit("input", { action: "dash", mx, my, roundId });
    if (pred) {
      let dx = mx,
        dy = my;
      if (Math.hypot(dx, dy) < 0.2) {
        dx = Math.cos(aimAngle());
        dy = Math.sin(aimAngle());
      }
      const l = Math.hypot(dx, dy) || 1;
      pred.kx += (dx / l) * AS.DASH_SPEED;
      pred.ky += (dy / l) * AS.DASH_SPEED;
    }
  }
  function doTrick() {
    if (!canAct()) return;
    const me = myState();
    if (!me.active || me.cdTrick > 0.05) return;
    socket.emit("input", { action: "trick", roundId });
  }
  async function pick(trick) {
    if (myPick || !view || view.phase !== "pick") return;
    myPick = trick;
    SFX.pick(2);
    paintOverlay();
    const r = await rpc("input", { action: "pick", trick, roundId });
    if (!r.ok) {
      myPick = null;
      toast("Die Wahl kam nicht an. Nochmal versuchen.", true);
      paintOverlay();
    }
  }

  // Steuerung regelmäßig senden (der Server setzt sie nach 450 ms ohne Paket zurück)
  setInterval(() => {
    if (!canAct()) return;
    const [mx, my] = moveAxis();
    socket.emit("input", { kind: "controls", roundId, axis: mx, throttle: my, target: AS.encodeAim(aimAngle()), seq: ++seq });
    if ((input.fire || fireHeld) && performance.now() >= shotReadyAt) doShoot();
  }, 50);

  /* ---------- Zeichnen ---------- */
  let dpr = 1,
    cw = 0,
    ch = 0,
    scale = 40,
    ox = 0,
    oy = 0;
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    cw = canvas.clientWidth;
    ch = canvas.clientHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const top = 70,
      bottom = document.body.classList.contains("is-touch") ? 30 : 80;
    scale = Math.max(12, Math.min((cw - 32) / AS.W, (ch - top - bottom) / AS.H));
    ox = (cw - AS.W * scale) / 2;
    oy = top + (ch - top - bottom - AS.H * scale) / 2;
  }
  addEventListener("resize", () => active && resize());
  const toScreen = (x, y) => [ox + x * scale, oy + y * scale];

  function interp(id, now) {
    // Andere Figuren ~100 ms in der Vergangenheit zwischen zwei Paketen
    const target = now - 100;
    let a = null,
      b = null;
    for (let i = snaps.length - 1; i >= 0; i--) {
      if (snaps[i].at <= target) {
        a = snaps[i];
        b = snaps[i + 1] || null;
        break;
      }
    }
    if (!a) a = snaps[0];
    const pa = a?.data.players.find((p) => p.id === id);
    if (!pa) return null;
    if (!b) return pa;
    const pb = b.data.players.find((p) => p.id === id);
    if (!pb || pa.alive !== pb.alive) return pb || pa;
    const k = Math.max(0, Math.min(1, (target - a.at) / Math.max(1, b.at - a.at)));
    return { ...pb, x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k };
  }

  const RING_COLORS = ["#c9a477", "#d8b98c", "#e6d0a8", "#efe0c2", "#f6ecd6"];
  function drawBoard(t) {
    const bridges = view.bridges || [];
    for (let cx = 0; cx < AS.W; cx++)
      for (let cy = 0; cy < AS.H; cy++) {
        const ring = AS.ringOf(cx, cy),
          at = AS.collapseAt(ring);
        const bridged = bridges.some((b) => Math.abs(cx - b.cx) <= 1 && Math.abs(cy - b.cy) <= 1 && t < b.until);
        let [x, y] = toScreen(cx, cy);
        const s = scale;
        if (t >= at && !bridged) {
          const k = (t - at) / 450;
          if (k < 1) {
            ctx.globalAlpha = 1 - k;
            const shrink = s * 0.5 * k;
            roundRect(x + 2 + shrink, y + 2 + shrink + k * s * 0.4, s - 4 - shrink * 2, s - 4 - shrink * 2, 6, RING_COLORS[ring]);
            ctx.globalAlpha = 1;
          }
          continue;
        }
        let color = bridged && t >= at ? "#a8784d" : RING_COLORS[Math.min(4, ring)];
        if (!bridged && t > at - AS.WARN_MS && t < at) {
          const blink = Math.sin((t - (at - AS.WARN_MS)) / 70) > 0;
          color = blink ? "#e8662c" : color;
          x += Math.sin(t / 23 + cx * 3) * 1.2;
          y += Math.cos(t / 29 + cy * 5) * 1.2;
        }
        roundRect(x + 1.5, y + 3.5, s - 3, s - 3, 7, "rgba(26,18,13,.35)");
        roundRect(x + 1.5, y + 1.5, s - 3, s - 3, 7, color);
        if ((cx + cy) % 2 === 0) roundRect(x + 1.5, y + 1.5, s - 3, s - 3, 7, "rgba(255,255,255,.07)");
      }
  }
  function roundRect(x, y, w, h, r, fill) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function drawBlocks() {
    for (const b of AS.BLOCKS) {
      const [x, y] = toScreen(b.x, b.y);
      roundRect(x, y + 6, b.w * scale, b.h * scale, 8, "rgba(26,18,13,.4)");
      roundRect(x, y, b.w * scale, b.h * scale, 8, "#6b3f22");
      roundRect(x + 3, y + 3, b.w * scale - 6, Math.max(4, b.h * scale * 0.35), 5, "rgba(255,255,255,.12)");
    }
  }
  function drawPuddles(now) {
    for (const u of view.puddles || []) {
      const [x, y] = toScreen(u.x, u.y);
      ctx.beginPath();
      ctx.ellipse(x, y, u.r * scale, u.r * scale * 0.8, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(79,179,154,.55)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - u.r * scale * 0.3, y - u.r * scale * 0.2, 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,.35)";
      ctx.fill();
    }
  }
  function drawShots(now) {
    const s = snaps[snaps.length - 1];
    const dt = s ? Math.min(0.1, (now - s.at) / 1000) : 0;
    for (const shot of view.shots || []) {
      const x0 = shot.x + shot.vx * dt,
        y0 = shot.y + shot.vy * dt;
      const [x, y] = toScreen(x0, y0);
      if (shot.kind === "boomerang") {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(now / 60);
        ctx.fillStyle = colorOf(shot.owner);
        ctx.beginPath();
        ctx.ellipse(0, 0, scale * 0.34, scale * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2b1f17";
        ctx.fillRect(-scale * 0.08, -scale * 0.22, scale * 0.16, scale * 0.22);
        ctx.restore();
        continue;
      }
      const [tx, ty] = toScreen(x0 - shot.vx * 0.05, y0 - shot.vy * 0.05);
      ctx.strokeStyle = "rgba(255,248,236,.35)";
      ctx.lineWidth = scale * 0.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, scale * AS.SHOT_RADIUS * 1.25, 0, Math.PI * 2);
      ctx.fillStyle = "#fff8ec";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 1.5, y - 1.5, scale * 0.06, 0, Math.PI * 2);
      ctx.fillStyle = colorOf(shot.owner);
      ctx.fill();
    }
  }
  function drawPlayers(now) {
    const list = view.players
      .map((p) => {
        if (p.id === meId() && pred && p.alive) return { ...p, x: pred.x, y: pred.y, mine: true };
        const q = interp(p.id, now) || p;
        return { ...q, mine: p.id === meId() };
      })
      .filter((p) => !p.gone || p.alive)
      .sort((a, b) => a.y - b.y);
    const ln = logicalNow();
    for (const p of list) {
      let alpha = 1,
        sink = 0,
        sc = 1;
      if (!p.alive) {
        if (p.fellAt == null) continue;
        const k = (ln - p.fellAt) / 650;
        if (k >= 1 || k < 0) continue;
        alpha = 1 - k;
        sc = 1 - k * 0.6;
        sink = k * scale * 0.8;
      }
      const [x, y] = toScreen(p.x, p.y);
      const w = scale * 1.2 * sc,
        h = w * (160 / 120);
      ctx.globalAlpha = alpha;
      // Ring unter der eigenen Figur
      if (p.mine && p.alive) {
        ctx.beginPath();
        ctx.ellipse(x, y + scale * 0.05, scale * 0.5, scale * 0.24, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "#e8662c";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (p.rescue && p.alive) {
        ctx.beginPath();
        ctx.ellipse(x, y + scale * 0.05, scale * 0.62, scale * 0.3, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(242,207,134,.9)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Zielrichtung
      if (p.alive) {
        const a = p.mine ? aimAngle() : p.aim;
        ctx.strokeStyle = p.mine ? "rgba(232,102,44,.85)" : "rgba(255,248,236,.35)";
        ctx.lineWidth = p.mine ? 3 : 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * scale * 0.5, y + Math.sin(a) * scale * 0.5);
        ctx.lineTo(x + Math.cos(a) * scale * (p.mine ? 0.95 : 0.75), y + Math.sin(a) * scale * (p.mine ? 0.95 : 0.75));
        ctx.stroke();
      }
      const img = figImage(p.id);
      if (img.complete && img.naturalWidth) ctx.drawImage(img, x - w / 2, y - h * 0.86 + sink, w, h);
      // Name
      if (p.alive) {
        ctx.font = `600 ${Math.max(11, scale * 0.3)}px "IBM Plex Sans", system-ui`;
        ctx.textAlign = "center";
        const label = p.mine ? "Du" : nameOf(p.id);
        const tw = ctx.measureText(label).width + 10;
        roundRect(x - tw / 2, y - h * 0.86 - scale * 0.42, tw, scale * 0.38, 6, p.mine ? "#e8662c" : "rgba(26,18,13,.65)");
        ctx.fillStyle = "#fff8ec";
        ctx.fillText(label, x, y - h * 0.86 - scale * 0.13);
      }
      ctx.globalAlpha = 1;
    }
  }
  function drawFx(dt) {
    fx = fx.filter((f) => (f.t += dt) < (f.kind === "text" ? 1.2 : 0.6));
    for (const f of fx) {
      const [x, y] = toScreen(f.x, f.y),
        k = f.t / 0.6;
      if (f.kind === "burst") {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          ctx.fillStyle = `rgba(255,248,236,${1 - k})`;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * k * scale * 0.7, y + Math.sin(a) * k * scale * 0.7, 3 * (1 - k) + 1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (f.kind === "puff") {
        ctx.fillStyle = `rgba(205,185,164,${0.6 * (1 - k)})`;
        ctx.beginPath();
        ctx.arc(x, y, scale * (0.3 + k * 0.8), 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === "ring") {
        ctx.strokeStyle = `rgba(232,102,44,${1 - k})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, scale * 2.4 * k, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === "flash") {
        ctx.fillStyle = `rgba(255,236,190,${1 - k * 3})`;
        ctx.beginPath();
        ctx.arc(x, y, scale * 0.18 * (1 + k), 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === "text") {
        const kk = f.t / 1.2;
        ctx.globalAlpha = 1 - kk;
        ctx.font = `700 ${Math.max(16, scale * 0.55)}px "IBM Plex Sans", system-ui`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff8ec";
        ctx.strokeStyle = "rgba(26,18,13,.7)";
        ctx.lineWidth = 4;
        ctx.strokeText(f.text, x, y - kk * scale);
        ctx.fillText(f.text, x, y - kk * scale);
        ctx.globalAlpha = 1;
      }
    }
  }

  let lastFrame = performance.now(),
    lastCrumble = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!active) return;
    if (canvas.clientWidth !== cw || canvas.clientHeight !== ch) resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#2b1f17";
    ctx.fillRect(0, 0, cw, ch);
    const g = ctx.createRadialGradient(cw * 0.5, ch * 0.4, 50, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.7);
    g.addColorStop(0, "#4b3627");
    g.addColorStop(1, "#1c140e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    if (!view) {
      paintHud();
      return;
    }
    // Eigene Figur sofort bewegen (gleiche Physik wie der Server)
    const me = myState();
    if (pred && me?.alive && view.phase === "play" && S.room?.phase === "playing") {
      const [mx, my] = moveAxis();
      const slow = (view.puddles || []).some((u) => u.owner !== me.id && Math.hypot(pred.x - u.x, pred.y - u.y) < u.r);
      AS.stepPlayer(pred, mx, my, dt, { quick: me.passives.includes("quick"), slow });
    }
    if (shake > 0) shake = Math.max(0, shake - dt);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 16, (Math.random() - 0.5) * shake * 16);
    const t = view.phase === "play" ? roundTime() : view.phase === "end" ? Math.max(0, view.phaseUntil - AS.ROUND_END_MS - view.roundStart) : 0;
    // Einsturz-Geräusch, wenn ein Ring fällt
    if (view.phase === "play") {
      for (let ring = 0; ring < AS.MAX_RING; ring++) {
        const at = AS.collapseAt(ring);
        if (t >= at && t < at + 200 && lastCrumble !== ring + view.round * 10) {
          lastCrumble = ring + view.round * 10;
          SFX.crumble();
        }
      }
    }
    drawBoard(view.phase === "ready" ? 0 : t);
    drawPuddles(now);
    drawBlocks();
    drawShots(now);
    drawPlayers(now);
    drawFx(dt);
    ctx.restore();
    paintHud();
  }
  requestAnimationFrame(frame);

  /* ---------- HUD, Banner, Overlays ---------- */
  let hudKey = "";
  function paintHud() {
    if (!active) return;
    const room = S.room;
    const ln = logicalNow();
    const parts = [];
    if (view) {
      const left = Math.max(0, Math.ceil((view.phaseUntil - ln) / 1000));
      const phaseText = view.phase === "play" ? `${left}s` : view.phase === "pick" ? "Trickwahl" : "";
      const board = [...view.players]
        .filter((p) => !p.gone || p.points)
        .sort((a, b) => b.points - a.points || b.kos - a.kos)
        .map(
          (p) => `<div class="${p.alive || view.phase !== "play" ? "" : "out"} ${p.id === meId() ? "me" : ""}"><span>${esc(p.id === meId() ? "Du" : nameOf(p.id))}</span><span class="pips">${"<i></i>".repeat(Math.min(9, p.points))}</span><span class="pt">${p.points}</span></div>`,
        )
        .join("");
      parts.push(`<div class="round">${view.round === view.rounds ? "Finale" : "Runde " + view.round}<small>${view.round}/${view.rounds} ${phaseText}</small></div><div class="board">${board}</div>`);
    }
    const key = parts.join("");
    if (key !== hudKey) {
      hudKey = key;
      $("hud").innerHTML = key;
    }
    paintBanner(ln);
    paintAbilities();
  }
  let bannerKey = "";
  function setBanner(key, html) {
    if (key === bannerKey) return;
    bannerKey = key;
    $("banner").innerHTML = html ? `<div class="banner pop">${html}</div>` : "";
  }
  function paintBanner(ln) {
    const room = S.room;
    if (room?.phase === "countdown") {
      const left = Math.ceil((room.round.startsAt - S.serverNow()) / 1000);
      if (left !== countdownShown && left >= 0 && left <= 5) {
        countdownShown = left;
        if (left <= 3) SFX.count(left === 0);
      }
      return setBanner("cd" + left, `<b>${left > 0 ? left : "Los!"}</b><span>${room.round.practice ? "Training · ohne Coins" : "Kuppelkrawall"}</span>`);
    }
    if (!view || room?.phase !== "playing") return setBanner("", "");
    if (view.phase === "ready") {
      const left = Math.ceil((view.phaseUntil - ln) / 1000);
      if (left !== countdownShown && left >= 0 && left <= 3) {
        countdownShown = left;
        SFX.count(left === 0);
      }
      return setBanner("r" + view.round + left, `<b>${view.round === view.rounds ? "Finale" : "Runde " + view.round}</b><span>${view.round === view.rounds ? "Zählt doppelt · " : ""}${left > 0 ? "Start in " + left : "Los!"}</span>`);
    }
    if (view.phase === "end") {
      const w = view.winners[view.winners.length - 1];
      return setBanner("e" + view.round, w ? `<b>${w === meId() ? "Rundensieg!" : esc(nameOf(w))}</b><span>${w === meId() ? "+" + (view.round === view.rounds ? 2 : 1) + " Punkt" : "gewinnt Runde " + view.round}</span>` : `<b>Unentschieden</b><span>Niemand mehr auf dem Brett</span>`);
    }
    if (view.phase === "play") {
      const me = myState();
      if (me && !me.alive && !me.gone) return setBanner("out" + view.round, `<b style="font-size:40px">Runter!</b><span>Schau zu, gleich geht die nächste Runde los.</span>`);
    }
    setBanner("", "");
  }
  let abilKey = "";
  function paintAbilities() {
    const me = myState();
    if (!me || view.phase !== "play") {
      if (abilKey) $("abil").innerHTML = abilKey = "";
      return;
    }
    const cell = (label, keyName, cd, max) => `<div class="${cd > 0.05 ? "cd" : ""}"><kbd>${keyName}</kbd>${label}<i style="width:${cd > 0 ? (1 - cd / max) * 100 : 100}%"></i></div>`;
    const dashMax = AS.DASH_COOLDOWN * (me.passives.includes("quick") ? 0.7 : 1);
    let html = cell("Schuss", "Klick", me.cdShot, AS.SHOT_COOLDOWN) + cell("Sprint", "Leertaste", me.cdDash, dashMax);
    if (me.active) html += cell(AS.TRICKS[me.active].name, "Q", me.cdTrick, AS.TRICKS[me.active].cooldown);
    if (me.passives.length) html += `<div><kbd>Passiv</kbd>${me.passives.map((t) => TRICK_ICON[t] + " " + esc(AS.TRICKS[t].name)).join(", ")}</div>`;
    if (html !== abilKey) $("abil").innerHTML = abilKey = html;
    $("tTrick").hidden = !me.active;
  }

  let overlayKey = "";
  function paintOverlay() {
    const room = S.room,
      el = $("overlay");
    let key = "",
      html = "";
    if (room?.phase === "results" && room.lastResult?.game === "arena") {
      const res = room.lastResult;
      key = "res" + res.roundId;
      const rows = res.rows.slice().sort((a, b) => a.rank - b.rank);
      const podium = [rows[1], rows[0], rows[2]].filter(Boolean);
      const heights = { 1: 120, 2: 86, 3: 62 };
      html = `<div class="results"><div class="in"><h2>${rows[0]?.id === meId() ? "Du gewinnst!" : esc(rows[0]?.name || "") + " gewinnt"}</h2>
        <div class="podium">${podium.map((p, i) => `<div class="pl" style="animation-delay:${[0.15, 0, 0.3][i]}s">${FIG.svg(p.avatar?.figure, 54)}<b>${esc(p.name)}</b><div class="blk" style="height:${heights[p.rank] || 50}px">${p.rank}</div></div>`).join("")}</div>
        <div class="rows">${rows.map((p) => `<div><span class="r">${p.rank}.</span><b>${esc(p.name)}</b><span class="d">${esc(p.detail || "")}</span></div>`).join("")}</div>
        <p class="note">${res.practice ? "Training: keine Coins. Für Coins braucht ihr mindestens zwei Leute." : "Coins werden gutgeschrieben, wenn du angemeldet bist."} Gleich geht’s zurück in die Lobby.</p></div></div>`;
      if (rows[0]?.id === meId() && el.dataset.key !== key) SFX.win();
    } else if (view?.phase === "pick" && room?.phase === "playing") {
      const offers = view.offers?.[meId()] || [];
      const isTouch = document.body.classList.contains("is-touch");
      const me = myState();
      key = "pick" + view.round + (myPick || "") + offers.join();
      if (!offers.length) html = `<div class="picks"><div class="in"><h2>Trickwahl</h2><p class="sub">Die anderen wählen ihren Trick.</p></div></div>`;
      else
        html = `<div class="picks"><div class="in"><h2>Wähl einen Trick</h2><p class="sub">Für den Rest des Spiels. ${me?.rescue ? "Du liegst hinten: nächste Runde rettet dich ein Rettungsring einmal." : ""}</p>
        <div class="cards">${offers
          .map((t, i) => {
            const T = AS.TRICKS[t];
            return `<button class="card${myPick === t ? " sel" : ""}" type="button" data-trick="${t}" ${myPick ? "disabled" : ""}><span class="ic" style="font-size:26px">${TRICK_ICON[t]}</span><span class="kind">${T.kind === "active" ? "Aktiv · " + (isTouch ? "" : "Q · ") + T.cooldown + " s" : "Passiv"}${isTouch ? "" : " · Taste " + (i + 1)}</span><b>${esc(T.name)}</b><p>${esc(T.text)}</p></button>`;
          })
          .join("")}</div>
        <p class="waiting">${myPick ? "Gewählt. Warte auf die anderen …" : "Ohne Wahl nimmst du automatisch die erste Karte."}</p></div></div>`;
    }
    if (key === overlayKey) return;
    overlayKey = key;
    el.dataset.key = key;
    el.innerHTML = html;
  }
  $("overlay").addEventListener("click", (e) => {
    const c = e.target.closest("[data-trick]");
    if (c && !c.disabled) pick(c.dataset.trick);
  });
  setInterval(() => active && paintOverlay(), 250);
})();
