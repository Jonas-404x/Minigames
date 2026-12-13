/* Wackelturm: Blöcke pendeln, Tippen setzt sie ab. Was übersteht, fällt ab.
   Der Server rechnet; der Client zeigt den Block mit derselben Formel und schickt mit,
   wann gedrückt wurde, damit der Ping nicht über perfekt oder daneben entscheidet. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    meId = () => socket.id,
    BH = 34, // Blockhöhe in Weltpixeln
    X0 = 90,
    X1 = 840; // sichtbarer Bereich der Welt

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game stackg";
  root.id = "stack";
  root.setAttribute("aria-label", "Wackelturm");
  root.innerHTML = `
    <canvas id="kCanvas"></canvas>
    <div class="khud">
      <div class="kh"><b id="kHeight">0</b><small>Blöcke</small></div>
      <div class="klives" id="kLives" aria-label="Fehlversuche"></div>
      <div class="ktime"><i id="kTime"></i></div>
    </div>
    <div class="kpop" id="kPop"></div>
    <div class="kwind" id="kWind" hidden>Wind!</div>
    <ol class="krivals" id="kRivals"></ol>
    <button type="button" class="kdrop" id="kDrop">Setzen</button>
    <p class="khint" id="kHint">Leertaste, Klick oder Tippen setzt den Block.</p>`;
  document.body.append(root);
  const canvas = $("kCanvas"),
    ctx = canvas.getContext("2d");

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    raf = 0,
    camY = 0,
    shake = 0,
    pieces = [],
    rings = [],
    lastDrop = 0,
    pending = false,
    seenHeight = 0,
    popUntil = 0,
    dpr = 1,
    rivalsKey = "";
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const figOf = (id) => player(id)?.avatar?.figure;
  const colorOf = (id) => figOf(id)?.top || FIG.DEFAULT.top;
  const gameT = () => (view ? view.t + (performance.now() - snapAt) / 1000 : 0);
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  // Dieselbe Formel wie auf dem Server
  const blockX = (p, t) => 120 + (Math.sin((t - p.phaseAt) * (1.15 + p.height * 0.075) * (p.gust || 1)) + 1) * 0.5 * (690 - p.width);

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "stack" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    pieces = [];
    rings = [];
    lastDrop = 0;
    pending = false;
    seenHeight = 0;
    camY = 0;
    rivalsKey = "";
    root.classList.add("on");
    root.classList.toggle("touchy", matchMedia("(pointer:coarse)").matches);
    document.body.classList.add("in-game");
    $("kPop").className = "kpop";
    resize();
    cancelAnimationFrame(raf);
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
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.players || packet.data.t === undefined) return;
    view = packet.data;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const me = view.players[meId()];
    if (me?.drop && me.drop.n !== lastDrop) {
      lastDrop = me.drop.n;
      pending = false;
      landed(me);
    }
    if (me && me.height !== seenHeight) seenHeight = me.height;
    paintRivals();
  });
  addEventListener("resize", () => active && resize());
  function resize() {
    dpr = S.perf?.() ? 1 : Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  /* ---------- Eingabe ---------- */
  function drop() {
    const me = view?.players[meId()];
    if (!me || !me.alive || pending || S.room?.phase !== "playing" || logicalNow() < (S.room.round?.startsAt || 0)) return;
    pending = true;
    SFX.tap();
    socket.emit("input", { roundId, action: "drop", at: gameT() });
    setTimeout(() => (pending = false), 600);
  }
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen() || e.repeat) return;
    if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowDown") {
      e.preventDefault();
      drop();
    }
  });
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    drop();
  });
  $("kDrop").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    drop();
  });

  /* ---------- Treffer ---------- */
  function pop(html, cls) {
    const el = $("kPop");
    el.innerHTML = html;
    el.className = "kpop";
    void el.offsetWidth;
    el.className = "kpop show " + cls;
  }
  function landed(me) {
    const d = me.drop,
      y = me.height; // Ebene, auf der der Block jetzt liegt
    if (d.miss) {
      pieces.push({ x: d.x, w: d.w, y: me.height + 1, vy: 0, vx: (d.x > 400 ? 1 : -1) * 60, rot: 0, vr: (Math.random() - 0.5) * 3, c: colorOf(meId()) });
      shake = 14;
      SFX.err();
      pop(me.alive ? "Daneben! <small>Noch ein Fehlversuch</small>" : "Turm fertig", "bad");
      return;
    }
    if (d.cut) {
      pieces.push({ x: d.cut.x, w: d.cut.w, y, vy: 0, vx: (d.cut.x > me.tower.at(-1).x ? 1 : -1) * 40, rot: 0, vr: (Math.random() - 0.5) * 2.5, c: colorOf(meId()) });
      SFX.pick(y);
      if (d.cut.w > 30) shake = 5;
    }
    if (d.perfect) {
      const top = me.tower.at(-1);
      rings.push({ x: top.x + top.w / 2, w: top.w, y, t: 0 });
      SFX.pick(me.combo + 2);
      if (me.combo >= 3) SFX.trick?.();
      pop(me.combo > 1 ? `Perfekt! <b>×${me.combo}</b>` : "Perfekt!", "good");
      navigator.vibrate?.(15);
    }
  }

  /* ---------- Spielerliste ---------- */
  function paintRivals() {
    const ids = Object.keys(view.players);
    $("kRivals").hidden = ids.length < 2;
    const sorted = ids.sort((a, b) => view.players[b].height - view.players[a].height);
    const key = sorted.map((id) => id + view.players[id].height + view.players[id].alive + view.players[id].wind).join();
    if (key === rivalsKey) return;
    rivalsKey = key;
    $("kRivals").innerHTML = sorted
      .map((id) => {
        const p = view.players[id],
          blocks = p.tower
            .slice(-8)
            .map((b) => `<i style="width:${Math.max(6, (b.w / 260) * 100)}%;margin-left:${((b.x - 120) / 690) * 100}%"></i>`)
            .reverse()
            .join("");
        return `<li class="${id === meId() ? "me" : ""} ${p.alive ? "" : "out"}" style="--c:${esc(colorOf(id))}"><span class="mt">${blocks}</span><span class="f">${FIG.svg(figOf(id), 24, { noBase: true })}</span><b>${esc(nameOf(id))}</b><em>${p.height}</em></li>`;
      })
      .join("");
  }

  /* ---------- Zeichnen ---------- */
  const shadeOf = (hex, k) => FIG.shade(hex, k);
  function sky(h, W, H) {
    // Je höher der Turm, desto später der Tag: Nachmittag, Abend, Nacht mit Sternen
    const k = clamp(h / 40, 0, 1),
      mix = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const top = mix([246, 214, 168], [28, 24, 52]),
      bottom = mix([250, 236, 210], [74, 52, 78]);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgb(${top})`);
    g.addColorStop(1, `rgb(${bottom})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (k > 0.4) {
      ctx.fillStyle = `rgba(255,248,236,${(k - 0.4) * 1.2})`;
      for (let i = 0; i < 60; i++) {
        const x = (i * 97.13) % W,
          y = ((i * 53.7) % (H * 0.7)) + ((camY * 0.05) % 40);
        ctx.fillRect(x, y, 1.6, 1.6);
      }
    }
  }
  // Hügel und Wolken im Hintergrund wandern langsamer als der Turm (Tiefe)
  function scenery(W, H, ground, scale, k) {
    const night = clamp(k, 0, 1);
    // Sonne, die mit der Höhe untergeht, danach der Mond
    const sy = ground - 260 * scale + camY * scale * 0.12;
    ctx.fillStyle = night < 0.6 ? `rgba(255,226,160,${0.9 - night})` : `rgba(255,248,236,${night - 0.4})`;
    ctx.beginPath();
    ctx.arc(W * 0.78, sy + night * 120 * scale, 34 * scale, 0, Math.PI * 2);
    ctx.fill();
    const t = performance.now() / 1000;
    ctx.fillStyle = `rgba(255,255,255,${0.55 - night * 0.4})`;
    for (let i = 0; i < 4; i++) {
      const cx = (((i * 290 + t * (8 + i * 3)) % (W / scale + 300)) - 150) * scale,
        cy = ground - (300 + i * 140) * scale + camY * scale * 0.35;
      if (cy < -60 * scale || cy > H) continue;
      ctx.beginPath();
      for (const [dx, dy, r] of [[0, 0, 26], [24, -10, 22], [48, 0, 24], [22, 8, 20]]) {
        ctx.moveTo(cx + (dx + r) * scale, cy + dy * scale);
        ctx.arc(cx + dx * scale, cy + dy * scale, r * scale, 0, Math.PI * 2);
      }
      ctx.fill("nonzero");
    }
    const layers = [
      { c: night > 0.5 ? "#2f2440" : "#d9b48f", h: 150, f: 0.25, seed: 1 },
      { c: night > 0.5 ? "#3a2a3c" : "#b98d6a", h: 95, f: 0.5, seed: 4 },
    ];
    for (const L of layers) {
      const base = ground + camY * scale * L.f;
      if (base - L.h * scale > H) continue;
      ctx.fillStyle = L.c;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; ; x = Math.min(W, x + 8 * dpr)) {
        const u = x / W;
        ctx.lineTo(x, base - L.h * scale * (0.55 + 0.25 * Math.sin(u * 7 + L.seed) + 0.2 * Math.sin(u * 17 + L.seed * 2)));
        if (x >= W) break;
      }
      ctx.lineTo(W, H);
      ctx.fill();
    }
  }
  const figs = new Map();
  function figImage(id) {
    const key = id + JSON.stringify(figOf(id) || {});
    if (!figs.has(key)) {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(FIG.svg(figOf(id), 120, { noBase: true }).replace("<svg ", "<svg xmlns=\"http://www.w3.org/2000/svg\" "));
      figs.set(key, img);
    }
    return figs.get(key);
  }
  function block(x, y, w, h, c, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = shadeOf(c, -0.25);
    ctx.fillRect(x, y + h - 5, w, 5);
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h - 5);
    ctx.fillStyle = "rgba(255,255,255,.22)";
    ctx.fillRect(x, y, w, 4);
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const W = canvas.width,
      H = canvas.height,
      me = view?.players[meId()];
    const height = me?.height || 0;
    // Maßstab: Weltbreite passt aufs Bild, Blockhöhe folgt
    // Waagrecht muss die ganze Pendelbahn passen; senkrecht dürfen Blöcke auf schmalen
    // Hochkant-Bildschirmen dicker werden, damit der Turm nicht winzig ist.
    const scale = Math.min(W / (X1 - X0 + 40), (H * 0.9) / (BH * 13)),
      sy = Math.min((H * 0.72) / (BH * 13), scale * 2.2),
      ox = (W - (X1 - X0) * scale) / 2 - X0 * scale,
      ground = H - (root.classList.contains("touchy") ? 104 : 70) * dpr;
    const want = Math.max(0, height - 6) * BH;
    camY += (want - camY) * 0.08;
    const Y = (level) => ground - (level + 1) * BH * sy + camY * sy;
    sky(height, W, H);
    if (!S.perf?.()) scenery(W, H, ground, sy, clamp(height / 40, 0, 1));
    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake * dpr, (Math.random() - 0.5) * shake * dpr);
      shake *= 0.85;
    }
    // Boden mit Grasnarbe
    const gy = Y(-1) + BH * sy;
    ctx.fillStyle = "#5a4636";
    ctx.fillRect(0, gy, W, H);
    ctx.fillStyle = "#7d9a55";
    ctx.fillRect(0, gy - 4 * dpr, W, 7 * dpr);
    const c = colorOf(meId());
    if (me) {
      // Turm: Ebene 0 ist der Sockel
      const first = Math.max(0, me.height + 1 - me.tower.length);
      me.tower.forEach((b, i) => {
        const level = first + i,
          tint = shadeOf(c, ((level % 6) - 3) * 0.05 + (i === 0 && level === 0 ? -0.35 : 0));
        block(ox + b.x * scale, Y(level), b.w * scale, BH * sy, tint);
      });
      // Pendelnder Block
      if (me.alive && S.room?.phase === "playing") {
        const t = gameT(),
          x = pending ? me._frozen ?? blockX(me, t) : blockX(me, t);
        if (!pending) me._frozen = x;
        // Er schwebt mit Luft darüber, damit die Figur oben Platz hat
        const hover = Y(me.height + 1) - BH * sy * 0.9;
        block(ox + x * scale, hover, me.width * scale, BH * sy, shadeOf(c, 0.15), pending ? 0.75 : 1);
        // Führungslinien zeigen, wo der obere Block steht
        const top = me.tower.at(-1);
        ctx.strokeStyle = "rgba(255,248,236,.35)";
        ctx.setLineDash([4 * dpr, 6 * dpr]);
        ctx.lineWidth = dpr;
        for (const gx of [top.x, top.x + top.w]) {
          ctx.beginPath();
          ctx.moveTo(ox + gx * scale, hover + BH * sy);
          ctx.lineTo(ox + gx * scale, Y(me.height));
          ctx.stroke();
        }
        ctx.setLineDash([]);
        root.classList.toggle("windy", (me.gust || 1) > 1);
      } else root.classList.remove("windy");
      // Die eigene Figur steht oben auf dem Turm und wackelt bei Wind
      const top = me.tower.at(-1),
        img = figImage(meId()),
        fs = BH * sy * 1.9;
      if (img.complete && img.naturalWidth) {
        const wob = (me.gust || 1) > 1 ? Math.sin(now / 90) * 0.08 : me.alive ? 0 : 0.5;
        ctx.save();
        ctx.translate(ox + (top.x + top.w / 2) * scale, Y(me.height));
        ctx.rotate(wob);
        ctx.drawImage(img, -fs / 2, -fs, fs, fs);
        ctx.restore();
      }
    }
    // Abgeschnittene Teile fallen
    const dt = 1 / 60;
    pieces = pieces.filter((p) => p.t === undefined || p.t < 2.5);
    for (const p of pieces) {
      p.t = (p.t || 0) + dt;
      p.vy += 900 * dt;
      p.py = (p.py || 0) + p.vy * dt;
      p.x += p.vx * dt;
      p.rot += p.vr * dt;
      ctx.save();
      ctx.translate(ox + (p.x + p.w / 2) * scale, Y(p.y) + p.py * sy + (BH * sy) / 2);
      ctx.rotate(p.rot);
      block((-p.w / 2) * scale, (-BH / 2) * sy, p.w * scale, BH * sy, p.c, clamp(2.5 - p.t, 0, 1));
      ctx.restore();
    }
    // Ringe bei perfekten Treffern
    rings = rings.filter((r) => r.t < 0.6);
    for (const r of rings) {
      r.t += dt;
      ctx.strokeStyle = `rgba(255,248,236,${1 - r.t / 0.6})`;
      ctx.lineWidth = 3 * dpr;
      const grow = r.t * 60;
      ctx.strokeRect(ox + (r.x - r.w / 2 - grow) * scale, Y(r.y) - grow * scale * 0.5, (r.w + grow * 2) * scale, BH * sy + grow * scale);
    }
    ctx.restore();
    paintHud(me);
  }
  let hudKey = "";
  function paintHud(me) {
    const room = S.room;
    if (room?.round) {
      const left = clamp((room.round.endsAt - logicalNow()) / (room.round.endsAt - room.round.startsAt), 0, 1);
      $("kTime").style.transform = `scaleX(${left})`;
    }
    if (!me) return;
    const key = me.height + "|" + me.errors + "|" + me.alive + "|" + me.wind;
    if (key === hudKey) return;
    hudKey = key;
    $("kHeight").textContent = me.height;
    $("kLives").innerHTML = [0, 1].map((i) => `<i class="${i < 2 - me.errors ? "on" : ""}"></i>`).join("");
    $("kWind").hidden = !(me.wind > 0);
    $("kWind").textContent = me.wind > 0 ? "Wind kommt!" : "";
    root.classList.toggle("dead", !me.alive);
    if (me.height > 0) $("kHint").hidden = true;
  }

  window.GiGStack = {
    state: () => ({ active, view, pending }),
    // Testhilfe: wo der eigene Block gerade gezeichnet wird und wo der obere liegt
    aim: () => {
      const me = view?.players[meId()];
      return me ? { x: blockX(me, gameT()), top: me.tower.at(-1).x, alive: me.alive } : null;
    },
  };
})();
