/* Kantensprung: Lauf über die Dächer. Lücken überspringen, Rohre überspringen,
   unter Wäscheleinen ducken. Alle laufen dieselbe Strecke; die anderen erscheinen
   als halbdurchsichtige Geister. Die eigene Figur wird lokal vorausberechnet
   (gleiche Physik wie der Server), damit Sprünge sofort reagieren. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    meId = () => socket.id,
    SPEED = 245,
    GRAV = 1450,
    FLOOR = 420;

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game runner";
  root.id = "runner";
  root.setAttribute("aria-label", "Kantensprung");
  root.innerHTML = `
    <canvas id="ksCanvas"></canvas>
    <div class="kshud">
      <div class="kslives" id="ksLives" aria-label="Leben"></div>
      <div class="ksprog" id="ksProg"><i class="ksflag"></i></div>
      <div class="ksdist"><b id="ksDist">0</b><small>m</small></div>
    </div>
    <div class="kspop" id="ksPop"></div>
    <div class="kspad" id="ksPad">
      <button type="button" class="ksbtn duck" id="ksDuck">Ducken</button>
      <button type="button" class="ksbtn jump" id="ksJump">Springen</button>
    </div>
    <p class="kshint" id="ksHint">Leertaste springt (zweimal für Doppelsprung), ↓ hält dich unten.</p>`;
  document.body.append(root);
  const canvas = $("ksCanvas"),
    ctx = canvas.getContext("2d");

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    course = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    me = null, // lokal vorausberechnet
    ducking = false,
    ctrlTimer = 0,
    raf = 0,
    lastT = 0,
    dpr = 1,
    shake = 0,
    dust = [],
    progKey = "",
    hudKey = "";
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const figOf = (id) => player(id)?.avatar?.figure;
  const colorOf = (id) => figOf(id)?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  const figs = new Map();
  function figImage(id) {
    const key = id + JSON.stringify(figOf(id) || {});
    if (!figs.has(key)) {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(FIG.svg(figOf(id), 120, { noBase: true }).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
      figs.set(key, img);
    }
    return figs.get(key);
  }

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "runner" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    course = room.round.meta || { obstacles: [], finish: 10000 };
    view = null;
    me = { x: 100, y: FLOOR, vy: 0, jumps: 0, grounded: true, lastJump: 0, lives: 3, alive: true, duck: false };
    dust = [];
    progKey = hudKey = "";
    root.classList.add("on");
    root.classList.toggle("touchy", matchMedia("(pointer:coarse)").matches);
    root.classList.remove("dead");
    document.body.classList.add("in-game");
    $("ksHint").hidden = false;
    buildSkyline();
    resize();
    cancelAnimationFrame(raf);
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    active = false;
    roundId = null;
    setDuck(false);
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
  }
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
    view = packet.data;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const s = view.players[meId()];
    if (!s || !me) return;
    // Treffer, Leben und Zurücksetzen entscheidet der Server: dann sofort übernehmen
    if (s.lives !== me.lives || s.alive !== me.alive) {
      const lost = s.lives < me.lives;
      Object.assign(me, { x: s.x, y: s.y, vy: s.vy, jumps: s.jumps, grounded: s.grounded, lives: s.lives, alive: s.alive });
      if (lost) {
        shake = 16;
        SFX.crumble?.() || SFX.err();
        pop(s.alive ? (s.lives === 1 ? "Letztes Leben!" : "Autsch! Zurück zum Kontrollpunkt") : "Raus!", "bad");
        navigator.vibrate?.(60);
      }
      root.classList.toggle("dead", !s.alive);
      return;
    }
    // Sonst nur sanft nachziehen: x läuft auf beiden Seiten gleich schnell
    const sx = s.x + (s.alive ? SPEED * (logicalNow() - packet.serverNow) / 1000 : 0);
    if (Math.abs(sx - me.x) > 60) me.x = sx;
    else me.x += (sx - me.x) * 0.15;
  });

  /* ---------- Eingabe ---------- */
  function jump() {
    if (!active || !me?.alive || S.room?.phase !== "playing" || logicalNow() < S.room.round.startsAt) return;
    const t = performance.now();
    if (me.jumps >= 2 || t - me.lastJump < 160) return;
    me.vy = me.jumps === 0 ? -530 : -470;
    me.jumps++;
    me.grounded = false;
    me.lastJump = t;
    socket.emit("input", { roundId, action: "jump" });
    SFX.pick?.(me.jumps === 1 ? 2 : 4);
    puff(me.x, FLOOR, 5);
    $("ksHint").hidden = true;
  }
  function setDuck(on) {
    if (ducking === on) return;
    ducking = on;
    clearInterval(ctrlTimer);
    const send = () => roundId && socket.emit("input", { roundId, kind: "controls", throttle: ducking ? -1 : 0 });
    send();
    // Der Server vergisst Steuerung nach 450 ms: solange gedrückt, regelmäßig erneuern
    if (on) ctrlTimer = setInterval(send, 150);
  }
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen()) return;
    if (["Space", "ArrowUp", "KeyW"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) jump();
    } else if (["ArrowDown", "KeyS"].includes(e.code)) {
      e.preventDefault();
      setDuck(true);
    }
  });
  addEventListener("keyup", (e) => {
    if (active && ["ArrowDown", "KeyS"].includes(e.code)) setDuck(false);
  });
  addEventListener("blur", () => setDuck(false));
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    jump();
  });
  $("ksJump").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    jump();
  });
  const duckBtn = $("ksDuck");
  duckBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setDuck(true);
    try {
      duckBtn.setPointerCapture(e.pointerId);
    } catch {}
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) duckBtn.addEventListener(ev, () => setDuck(false));

  /* ---------- Effekte ---------- */
  function pop(html, cls) {
    const el = $("ksPop");
    el.innerHTML = html;
    el.className = "kspop";
    void el.offsetWidth;
    el.className = "kspop show " + cls;
  }
  function puff(x, y, n) {
    if (S.perf?.()) return;
    for (let i = 0; i < n; i++) dust.push({ x, y, vx: -40 - Math.random() * 60, vy: -20 - Math.random() * 50, t: 0 });
  }

  /* ---------- Lokale Physik (wie auf dem Server) ---------- */
  const inGap = (x) => course.obstacles.some((o) => o.type === "gap" && x > o.x && x < o.x + o.w);
  function step(dt) {
    if (!me.alive) return;
    me.x += SPEED * dt;
    me.duck = ducking && me.grounded;
    const gap = inGap(me.x);
    me.vy += GRAV * dt;
    me.y += me.vy * dt;
    if (me.y >= FLOOR && !gap && me.vy >= 0) {
      if (!me.grounded && me.vy > 300) puff(me.x, FLOOR, 4);
      me.y = FLOOR;
      me.vy = 0;
      me.jumps = 0;
      me.grounded = true;
    } else me.grounded = false;
    if (me.y > 700) me.y = 700; // fällt, bis der Server den Treffer meldet
  }

  /* ---------- Kulisse ---------- */
  let skyline = [];
  function buildSkyline() {
    // Feste Zufallsfolge pro Runde, damit alle dieselbe Stadt sehen
    let s = 0;
    for (const c of roundId || "x") s = (s * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    skyline = [0.18, 0.4].map((f) => {
      const b = [];
      for (let x = -200; x < 4000; ) {
        const w = 40 + rnd() * 90;
        b.push({ x, w, h: 60 + rnd() * (f < 0.3 ? 220 : 150), lit: Array.from({ length: 6 }, () => rnd() > 0.55) });
        x += w + rnd() * 14;
      }
      return { f, b };
    });
  }

  /* ---------- Zeichnen ---------- */
  function frame(t) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    const room = S.room;
    if (me && room?.phase === "playing" && logicalNow() >= room.round.startsAt) step(dt);
    draw(dt);
    paintHud();
  }
  function draw(dt) {
    const W = canvas.width,
      H = canvas.height,
      touch = root.classList.contains("touchy");
    // Auf schmalen Handys etwas näher ran: rund 1,5 s Vorausblick reichen
    const scale = Math.min(H / (touch ? 520 : 470), W / (touch ? 540 : 640)),
      camX = (me?.x || 100) - (W / scale) * 0.28,
      baseY = H - (touch ? 150 : 70) * dpr - (560 - FLOOR) * scale * 0.55,
      X = (x) => (x - camX) * scale,
      Y = (y) => baseY - (FLOOR - y) * scale;
    // Himmel: Abendrot
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#3a2f5c");
    g.addColorStop(0.55, "#e0785a");
    g.addColorStop(1, "#f4c98a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,226,160,.85)";
    ctx.beginPath();
    ctx.arc(W * 0.72, Y(FLOOR) - 150 * scale, 46 * scale, 0, Math.PI * 2);
    ctx.fill();
    // Ferne Stadt in zwei Ebenen
    if (!S.perf?.())
      for (const L of skyline) {
        const off = (camX * L.f) % 4000;
        ctx.fillStyle = L.f < 0.3 ? "rgba(74,52,90,.55)" : "rgba(58,38,64,.8)";
        for (const b of L.b) {
          const bx = (b.x - off) * scale * 0.8;
          if (bx > W || bx + b.w * scale < -10) continue;
          const by = Y(FLOOR) + 30 * scale - b.h * scale * 0.8;
          ctx.fillRect(bx, by, b.w * scale * 0.8, H);
          if (L.f > 0.3) {
            ctx.fillStyle = "rgba(255,214,140,.55)";
            b.lit.forEach((on, i) => on && ctx.fillRect(bx + (6 + (i % 2) * 18) * scale * 0.8, by + (10 + (i >> 1) * 22) * scale * 0.8, 8 * scale * 0.8, 10 * scale * 0.8));
            ctx.fillStyle = "rgba(58,38,64,.8)";
          }
        }
      }
    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake * dpr, (Math.random() - 0.5) * shake * dpr);
      shake *= 0.86;
    }
    if (!course) return ctx.restore();
    // Dächer: zwischen den Lücken durchgehend
    const left = camX - 40,
      right = camX + W / scale + 40,
      gaps = course.obstacles.filter((o) => o.type === "gap" && o.x + o.w > left && o.x < right);
    let x0 = Math.min(left, 0);
    const roofs = [];
    for (const gp of gaps) {
      roofs.push([x0, gp.x]);
      x0 = gp.x + gp.w;
    }
    roofs.push([x0, right]);
    for (const [a, b] of roofs) {
      if (b < left) continue;
      ctx.fillStyle = "#2b2230";
      ctx.fillRect(X(a), Y(FLOOR), (b - a) * scale, H);
      ctx.fillStyle = "#4b3a4a";
      ctx.fillRect(X(a), Y(FLOOR), (b - a) * scale, 7 * scale);
      // Fenster in der Hauswand
      ctx.fillStyle = "rgba(255,214,140,.35)";
      for (let wx = Math.ceil(a / 60) * 60 + 14; wx < b - 24; wx += 60) ctx.fillRect(X(wx), Y(FLOOR) + 26 * scale, 16 * scale, 22 * scale);
    }
    // Hindernisse
    for (const o of course.obstacles) {
      if (o.x + o.w < left || o.x > right || o.type === "gap") continue;
      if (o.type === "spike") {
        // Lüftungsrohre mit Hauben
        const n = Math.max(1, Math.round(o.w / 26)),
          w = o.w / n;
        for (let i = 0; i < n; i++) {
          const px = X(o.x + i * w);
          ctx.fillStyle = "#8a8f9a";
          ctx.fillRect(px + w * 0.2 * scale, Y(FLOOR - 32), w * 0.6 * scale, 32 * scale);
          ctx.fillStyle = "#b9bec8";
          ctx.fillRect(px + w * 0.08 * scale, Y(FLOOR - 40), w * 0.84 * scale, 9 * scale);
          ctx.fillStyle = "#e8662c";
          ctx.fillRect(px + w * 0.2 * scale, Y(FLOOR - 20), w * 0.6 * scale, 3 * scale);
        }
      } else if (o.type === "beam") {
        // Wäscheleine mit Laken: Unterkante bei 399, also ducken
        ctx.strokeStyle = "#4b3a4a";
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(X(o.x - 8), Y(FLOOR));
        ctx.lineTo(X(o.x - 8), Y(330));
        ctx.moveTo(X(o.x + o.w + 8), Y(FLOOR));
        ctx.lineTo(X(o.x + o.w + 8), Y(330));
        ctx.stroke();
        ctx.lineWidth = 1.5 * scale;
        ctx.beginPath();
        ctx.moveTo(X(o.x - 8), Y(336));
        ctx.quadraticCurveTo(X(o.x + o.w / 2), Y(350), X(o.x + o.w + 8), Y(336));
        ctx.stroke();
        const cols = ["#f4ead8", "#7fd6b8", "#f2b632", "#e86a2c"];
        const n = Math.max(2, Math.round(o.w / 34)),
          w = o.w / n;
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = cols[(i + Math.round(o.x)) % cols.length];
          const sway = Math.sin(performance.now() / 400 + i) * 2;
          ctx.fillRect(X(o.x + i * w + 2) + sway, Y(345), (w - 4) * scale, (399 - 345) * scale);
        }
      }
    }
    // Ziel
    if (course.finish < right) {
      const fx = X(course.finish);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 ? "#2b2230" : "#f4ead8";
        ctx.fillRect(fx, Y(FLOOR) - (i + 1) * 12 * scale, 10 * scale, 12 * scale);
        ctx.fillStyle = i % 2 ? "#f4ead8" : "#2b2230";
        ctx.fillRect(fx + 10 * scale, Y(FLOOR) - (i + 1) * 12 * scale, 10 * scale, 12 * scale);
      }
    }
    // Geister der anderen
    if (view)
      for (const [id, p] of Object.entries(view.players)) {
        if (id === meId()) continue;
        const px = p.x + (p.alive && S.room?.phase === "playing" ? (SPEED * (performance.now() - snapAt)) / 1000 : 0);
        if (px < left || px > right) continue;
        drawRunner(id, px, p.y, p.duck, p.alive ? 0.4 : 0.15, scale, X, Y, p.grounded);
      }
    // Staub
    dust = dust.filter((d) => (d.t += dt) < 0.5);
    for (const d of dust) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      ctx.fillStyle = `rgba(255,240,220,${0.6 - d.t})`;
      ctx.beginPath();
      ctx.arc(X(d.x), Y(d.y), (3 + d.t * 10) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    if (me) drawRunner(meId(), me.x, me.y, me.duck, me.alive ? 1 : 0.35, scale, X, Y, me.grounded);
    ctx.restore();
  }
  function drawRunner(id, x, y, duck, alpha, scale, X, Y, grounded) {
    const img = figImage(id),
      size = 58 * scale,
      t = performance.now() / 1000;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(X(x), Y(y));
    // Schatten
    if (y <= FLOOR + 2) {
      ctx.fillStyle = "rgba(0,0,0,.25)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 14 * scale, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const bob = grounded ? Math.abs(Math.sin(t * 14 + x * 0.01)) * 3 * scale : 0,
      lean = grounded ? 0.08 : -0.12;
    ctx.rotate(lean);
    if (duck) ctx.scale(1.15, 0.55);
    // Ein Name über dem Geist, damit man weiß, wer das ist
    if (img.complete && img.naturalWidth) ctx.drawImage(img, -size / 2, -size - bob, size, size);
    else {
      ctx.fillStyle = colorOf(id);
      ctx.fillRect(-10 * scale, -38 * scale, 20 * scale, 38 * scale);
    }
    ctx.restore();
    if (alpha < 1 && alpha > 0.2) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.font = `600 ${Math.round(11 * scale)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.fillText(nameOf(id), X(x), Y(y) - size - 4 * scale);
      ctx.restore();
    }
  }
  function paintHud() {
    if (!me || !course) return;
    $("ksDist").textContent = Math.max(0, Math.round((me.x - 100) / 10));
    const key = me.lives + "|" + me.alive;
    if (key !== hudKey) {
      hudKey = key;
      $("ksLives").innerHTML = [0, 1, 2].map((i) => `<i class="${i < me.lives ? "on" : ""}"></i>`).join("");
    }
    // Fortschrittsleiste mit allen Läufern
    const ids = view ? Object.keys(view.players) : [meId()];
    const pk = ids.length;
    if (progKey !== String(pk)) {
      progKey = String(pk);
      $("ksProg").innerHTML = '<i class="ksflag"></i>' + ids.map((id) => `<span data-id="${esc(id)}" class="${id === meId() ? "me" : ""}" style="--c:${esc(colorOf(id))}"></span>`).join("");
    }
    for (const el of $("ksProg").querySelectorAll("span")) {
      const id = el.dataset.id,
        x = id === meId() ? me.x : view?.players[id]?.x || 100;
      el.style.left = clamp((x - 100) / (course.finish - 100), 0, 1) * 100 + "%";
      el.classList.toggle("out", !(id === meId() ? me.alive : view?.players[id]?.alive));
    }
  }

  window.GiGRunner = {
    state: () => ({ active, me, view, course }),
    next: () => course?.obstacles.find((o) => o.x + o.w > (me?.x || 0)),
  };
})();
