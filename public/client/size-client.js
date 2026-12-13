/* Size it up: Zieh den Gegenstand auf die Größe, die du schätzt. Alle schätzen verdeckt,
   danach wächst er auf die echte Größe und alle Schätzungen erscheinen als Umrisse. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, rpc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const MIN = 0.05,
    MAX = 20,
    clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    meId = () => socket.id;

  // Eigene GiG-Zeichnungen, je Form ein 100×100-Feld (wird auf das Seitenverhältnis gezogen).
  // c = Grundfarbe, d = Farbe der Linien. Licht und Schatten legt draw() darüber.
  const SHAPES = {
    ball: { c: "#f6f1e7", d: "#c9bfae", s: '<circle cx="50" cy="50" r="48"/>', x: '<path class="ln" d="M12 40q38-14 76 0"/>' },
    tennis: { c: "#d4e24b", d: "#fbf8ee", s: '<circle cx="50" cy="50" r="48"/>', x: '<path class="ln w" d="M18 10Q80 50 18 90M82 10Q20 50 82 90"/>' },
    football: { c: "#f6f1e7", d: "#2a2a2e", s: '<circle cx="50" cy="50" r="48"/>', x: '<path class="pt" d="m50 30 19 14-7 22H38l-7-22z"/><path class="ln" d="M50 30V5M69 44l24-8M62 66l15 20M38 66 23 86M31 44 7 36"/>' },
    basketball: { c: "#e2792f", d: "#4a2412", s: '<circle cx="50" cy="50" r="48"/>', x: '<path class="ln" d="M2 50h96M50 2v96M15 15q60 35 0 70M85 15q-60 35 0 70"/>' },
    volleyball: { c: "#f3e7c4", d: "#2f62b0", s: '<circle cx="50" cy="50" r="48"/>', x: '<path class="ln" d="M50 50 90 20M50 50 5 30M50 50v48M12 20q15 50 38 62M50 9q-8 30 40 60"/>' },
    ring: { c: "#e2572b", d: "#a83a18", s: '<path fill-rule="evenodd" d="M50 2a48 48 0 1 1 0 96 48 48 0 1 1 0-96zm0 9a39 39 0 1 0 0 78 39 39 0 1 0 0-78z"/>', x: '<path class="ln" d="M20 40l60 20M20 60l60-20M50 11v78"/>' },
    table: { c: "#2f6fa8", d: "#fbf8ee", s: '<path d="M2 20h96v10H2zm8 10h7v65h-7zm73 0h7v65h-7z"/>', x: '<path class="ln w" d="M50 20v10M2 21h96"/>' },
    court: { c: "#3f8f6a", d: "#fbf8ee", s: '<rect x="1" y="1" width="98" height="98" rx="2"/>', x: '<path class="ln w" d="M4 4h92v92H4zM50 4v92M4 25h92M4 75h92M27 25v50M73 25v50"/>' },
    barbell: { c: "#8a919c", d: "#3a3f47", s: '<path d="M0 45h100v10H0zM12 5h8v90h-8zm10 10h8v70h-8zm48 0h8v70h-8zm10-10h8v90h-8z"/>', x: '<path class="ln" d="M16 5v90M84 5v90"/>' },
    airliner: { c: "#eef1f5", d: "#3b6fb0", s: '<path d="m0 64 10-22 27-3 19-36 9 1-7 35 21 1L92 5h6l-4 43 6 12-9 14H15z"/><circle cx="26" cy="83" r="7"/><circle cx="75" cy="83" r="7"/>', x: '<path class="ln" d="M12 58h80M20 50h3m6 0h3m6 0h3m6 0h3m6 0h3m6 0h3"/><path class="pt" d="M92 5h6l-4 43h-7z"/>' },
    "plane-front": { c: "#eef1f5", d: "#3b6fb0", s: '<path d="M0 65 40 44 47 38V1h6v37l7 6 40 21v10L60 64l-3 26H43l-3-26L0 75z"/><circle cx="30" cy="77" r="10"/><circle cx="70" cy="77" r="10"/>', x: '<path class="pt" d="M47 1h6v20h-6z"/><circle class="pt" cx="50" cy="60" r="6"/>' },
    rocket: { c: "#f1f0ea", d: "#2a2a2e", s: '<path d="M50 0 72 22v58l28 20H64l-6-12H42l-6 12H0l28-20V22z"/>', x: '<path class="ln" d="M30 35h40M30 66h40M28 50h44"/><path class="pt" d="M50 0 72 22H28z"/>' },
    tower: { c: "#8f6b4e", d: "#5c412d", s: '<path d="M48 0h4l6 43 9 18v8h-8l12 17 29 14H66L50 78 34 100H0l29-14 12-17h-8v-8l9-18z"/>', x: '<path class="ln" d="M42 43h16M33 61h34M45 22l10 10M55 22 45 32M38 50l24 8M62 50l-24 8"/>' },
    whale: { c: "#4f6f9a", d: "#c7d6e6", s: '<path d="M0 43Q12 4 55 24l25 22 13-40 7 2-5 45 5 40-8 4-14-32-29 13Q17 94 0 65z"/><path d="m40 60 12 38 11-11-10-26z"/>', x: '<path class="pt" d="M2 58q30 12 58 4l-2 8Q30 80 4 66z"/><circle class="ey" cx="14" cy="47" r="2.5"/>' },
    orca: { c: "#23252b", d: "#f4f1ea", s: '<path d="M0 57Q15 15 45 30L57 0l7 37 19 16 14-32 3 5-5 38 5 32-9 2-12-20Q40 100 0 76z"/>', x: '<path class="pt" d="M3 66q25 14 50 2l-4 10Q25 88 6 74zM18 40q8-4 14 1-7 4-14-1z"/>' },
    humpback: { c: "#3d4f66", d: "#b9c6d4", s: '<path d="M0 40Q20 1 60 35L82 48l16-40 2 4-5 45 5 37-7 3-14-28-27 16Q12 99 0 62z"/><path d="m32 62 18 38 20-7-23-28z"/>', x: '<path class="ln" d="M4 54q25 10 50 4M6 60q24 9 46 3"/><circle class="ey" cx="12" cy="44" r="2.5"/>' },
    phone: { c: "#2a2d34", d: "#5b8fd1", s: '<rect x="1" y="1" width="98" height="98" rx="13"/>', x: '<rect class="pt" x="8" y="6" width="84" height="88" rx="8"/><rect class="hl2" x="38" y="9" width="24" height="5" rx="2.5"/>' },
    paper: { c: "#fbf8f1", d: "#b8ad9a", s: '<rect x="1" y="1" width="98" height="98" rx="1"/>', x: '<path class="ln" d="M13 18h74M13 30h74M13 42h74M13 54h50"/>' },
    ruler: { c: "#e8c547", d: "#5a4512", s: '<path d="M0 5h100v90H0z"/>', x: '<path class="ln" d="M10 5v40M20 5v20M30 5v20M40 5v20M50 5v40M60 5v20M70 5v20M80 5v20M90 5v40"/>' },
    station: { c: "#c9ced6", d: "#2f4f8a", s: '<path d="M0 0h20v44h60V0h20v100H80V56H20v44H0zM36 30h28v40H36z"/>', x: '<path class="pt" d="M2 2h16v40H2zm80 0h16v40H82zM2 58h16v40H2zm80 0h16v40H82z"/>' },
    shuttle: { c: "#f2f2ef", d: "#2a2a2e", s: '<path d="M0 56 12 38 42 34 70 0h9L67 33l15 4L93 8h7v52l-6 15H12z"/><path d="m40 50 40 45H65L30 65z"/>', x: '<path class="pt" d="M0 56 12 38h8l-6 18zM12 72h82l-6 3H12z"/>' },
    "f1-front": { c: "#d63a2f", d: "#1d1d22", s: '<path d="M35 25h30l10 40h20v15H5V65h20zM35 0h30v15H35z"/>', x: '<path class="pt" d="M6 45h20v45H6zm68 0h20v45H74z"/><path class="ln w" d="M40 35h20"/>' },
    car: { c: "#c93a32", d: "#1d1d22", s: '<path d="M2 54h20l15-30h28l15 30h18v24H2z"/>', x: '<path class="hl2" d="M41 30h22l11 22H30z"/><circle class="pt" cx="22" cy="80" r="14"/><circle class="pt" cx="79" cy="80" r="14"/><circle class="hl2" cx="22" cy="80" r="5"/><circle class="hl2" cx="79" cy="80" r="5"/>' },
  };
  const shapeOf = (p) => SHAPES[p.shape] || SHAPES.paper;
  // Grundform, Licht von links oben, Details, dann ein Umriss in der Rollenfarbe
  const draw = (p) => {
    const sh = shapeOf(p);
    return `<g style="--f:${sh.c};--d:${sh.d}"><g class="base">${sh.s}</g><g class="shade">${sh.s}</g>${sh.x || ""}<g class="edge">${sh.s}</g></g>`;
  };
  // Breite und Höhe eines Gegenstands bei Messgröße x (in Einheiten der Vorlage)
  const dims = (p, x) => (p.measure === "Höhe" ? { w: x * p.aspect, h: x } : { w: x, h: x * p.aspect });
  const num = (v, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  function metres(m) {
    if (m < 0.01) return num(m * 1000, 1) + " mm";
    if (m < 1) return num(m * 100, m < 0.1 ? 1 : 0) + " cm";
    if (m < 1000) return num(m, m < 10 ? 2 : m < 100 ? 1 : 0) + " m";
    return num(m / 1000, 2) + " km";
  }
  const times = (r) => (r >= 1 ? num(r, r < 10 ? 1 : 0) + "×" : r >= 0.2 ? num(r, 2) + "×" : "1/" + num(1 / r, 0));
  const W = 400,
    LEFT = 34;
  // Höhe der Bühne folgt dem Fenster, damit nichts verzerrt oder gequetscht wird
  let H = 260,
    GROUND = 238;

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game size";
  root.id = "size";
  root.setAttribute("aria-label", "Size it up");
  root.innerHTML = `
    <header class="zhud">
      <div class="zstep"><small>Paar</small><b id="zStep">1/5</b></div>
      <div class="ztime" aria-hidden="true"><i id="zTime"></i></div>
      <div class="zscore"><small>Punkte</small><b id="zScore">0</b></div>
    </header>
    <p class="zq" id="zQ"></p>
    <div class="zstage" id="zStage">
      <svg id="zSvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Größenvergleich">
        <defs><linearGradient id="zShade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient></defs>
        <g id="zGrid" class="zgrid"></g>
        <path id="zGround" class="zground"/>
        <g id="zRef" class="zobj ref"></g><g id="zTgt" class="zobj tgt"></g><g id="zGhosts"></g>
        <g id="zMarks"></g>
      </svg>
      <div class="zzoom"><button type="button" class="zb" data-zoom="-1" aria-label="Rauszoomen">${ICON.minus}</button><button type="button" class="zb" data-zoom="1" aria-label="Reinzoomen">${ICON.plus}</button></div>
      <p class="zhint" id="zHint">Zieh den Griff hoch oder runter. Das Teil selbst kannst du verschieben.</p>
    </div>
    <div class="zlabels"><div class="zl ref"><i></i><span><b id="zRefName"></b><small id="zRefSize"></small></span></div><div class="zl tgt"><i></i><span><b id="zTgtName"></b><small id="zTgtSize"></small></span></div></div>
    <div class="zact"><p class="zguess" id="zGuess"></p><button type="button" class="btn big" id="zLock">Schätzung abgeben</button></div>
    <div class="zres" id="zRes" hidden></div>
    <div class="dcast zcast" id="zCast"></div>`;
  document.body.append(root);

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snaps = [],
    index = -1,
    phase = null,
    ratio = 1,
    shown = 1,
    zoom = 1,
    zoomShown = 1,
    tx = null,
    edgeAt = 0,
    lastY = 0,
    touched = false,
    locked = false,
    autoSent = false,
    revealAt = 0,
    raf = 0,
    castKey = "",
    lastTick = 0;
  function logicalNow() {
    const s = snaps[snaps.length - 1];
    return s ? s.serverNow + (performance.now() - s.at) : 0;
  }
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const figOf = (id) => player(id)?.avatar?.figure;
  const colorOf = (id) => figOf(id)?.top || FIG.DEFAULT.top;

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "sizeup" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    snaps = [];
    index = -1;
    phase = null;
    castKey = "";
    root.classList.add("on");
    document.body.classList.add("in-game");
    $("zQ").textContent = "Gleich geht’s los …";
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
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.reference || packet.data.index === undefined) return;
    snaps.push({ at: performance.now(), serverNow: packet.serverNow });
    if (snaps.length > 20) snaps.shift();
    view = packet.data;
    if (view.index !== index) newTask();
    if (view.phase !== phase) enterPhase();
    paintCast();
  });

  /* ---------- Neue Aufgabe ---------- */
  function newTask() {
    index = view.index;
    phase = null;
    ratio = shown = 1;
    touched = locked = autoSent = false;
    const ref = view.reference,
      tgt = view.target,
      what = { Länge: "lang", Höhe: "hoch", Breite: "breit", Durchmesser: "groß", Spannweite: "breit" }[tgt.measure] || "groß";
    $("zStep").textContent = `${index + 1}/5`;
    $("zQ").innerHTML = `Wie ${what} ist <b>${esc(tgt.name)}</b> neben <b>${esc(ref.name)}</b>?`;
    $("zRefName").textContent = ref.name;
    $("zRefSize").textContent = `${ref.measure} ${metres(ref.m)}`;
    $("zTgtName").textContent = tgt.name;
    $("zTgtSize").textContent = `${tgt.measure} ?`;
    $("zRef").innerHTML = draw(ref);
    $("zTgt").innerHTML = draw(tgt) + '<g class="zhandle"><line class="zhl"/><circle class="zhc" r="1"/></g>';
    fitStage();
    fitZoom();
    tx = null;
    $("zGhosts").innerHTML = "";
    $("zRes").hidden = true;
    root.classList.remove("revealed", "locked");
    $("zLock").textContent = "Schätzung abgeben";
    $("zHint").classList.remove("gone");
    paintGuess();
  }
  function enterPhase() {
    phase = view.phase;
    if (phase === "reveal") reveal();
  }

  /* ---------- Schätzen ---------- */
  // Maßstab: Pixel je Einheit der Vorlage. Er ändert sich nur, wenn man selbst zoomt.
  const refDims = () => dims(view.reference, 1);
  function zoomBounds() {
    const r = refDims();
    return { max: Math.min((GROUND - 20) / r.h, (W - 2 * LEFT) / r.w), min: Math.max(3 / r.h, 3 / r.w, 0.0001) };
  }
  function fitZoom() {
    const r = refDims(),
      b = zoomBounds();
    // Vorlage füllt etwa ein Viertel der Höhe: Platz für größere und kleinere Teile
    zoom = zoomShown = clamp(Math.min((GROUND * 0.27) / r.h, (W * 0.26) / r.w), b.min, b.max);
  }
  function setZoom(z) {
    const b = zoomBounds();
    zoom = clamp(z, b.min, b.max);
  }
  function setRatio(r) {
    if (locked || phase !== "estimate") return;
    ratio = clamp(r, MIN, MAX);
    touched = true;
    paintGuess();
    const t = performance.now();
    if (t - lastTick > 70) {
      lastTick = t;
      SFX.type?.(Math.round((Math.log(ratio / MIN) / Math.log(MAX / MIN)) * 11));
    }
  }
  function paintGuess() {
    if (!view) return;
    $("zGuess").innerHTML = `Deine Schätzung: <b>${metres(ratio * view.reference.m)}</b> <span>${times(ratio)}</span>`;
    $("zTgtSize").textContent = phase === "reveal" ? $("zTgtSize").textContent : `${view.target.measure} ≈ ${metres(ratio * view.reference.m)}`;
  }
  root.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => setZoom(zoom * (Number(b.dataset.zoom) > 0 ? 1.5 : 1 / 1.5))));
  let resizeEdge = () => {},
    tgtBox = null;
  // Ziehen: am Griff ändert sich die Höhe, am Teil selbst die Position
  {
    const svg = $("zSvg"),
      stage = $("zStage");
    let drag = null;
    const toSvg = (e) => {
      const m = svg.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    };
    stage.addEventListener("pointerdown", (e) => {
      if (locked || phase !== "estimate" || !view || e.target.closest(".zb")) return;
      const p = toSvg(e),
        b = tgtBox;
      if (!b) return;
      const nearHandle = Math.hypot(p.x - (b.x + b.w / 2), p.y - b.y) < 22 || (p.y < b.y + 10 && p.y > b.y - 16 && p.x > b.x - 8 && p.x < b.x + b.w + 8);
      const onBody = p.x >= b.x - 6 && p.x <= b.x + b.w + 6 && p.y >= b.y - 6 && p.y <= GROUND + 6;
      if (nearHandle) drag = { kind: "size" };
      else if (onBody) drag = { kind: "move", dx: p.x - b.x };
      else drag = { kind: "size" };
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {}
      root.classList.add("dragging", "drag-" + drag.kind);
      $("zHint").classList.add("gone");
      move(e);
    });
    const move = (e) => {
      if (!drag) return;
      const p = toSvg(e);
      lastY = p.y;
      if (drag.kind === "size") {
        const hWorld = Math.max(0.5, GROUND - p.y) / zoom;
        setRatio(hWorld / dims(view.target, 1).h);
      } else {
        const w = dims(view.target, ratio).w * zoom;
        tx = (clamp(p.x - drag.dx, -w + 20, W - 20) - LEFT) / zoom;
      }
    };
    stage.addEventListener("pointermove", move);
    const end = () => {
      if (drag) root.classList.remove("dragging", "drag-" + drag.kind);
      drag = null;
      edgeAt = 0;
    };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    // Am oberen Rand festhalten: die Bühne zoomt langsam raus, damit große Dinge passen
    resizeEdge = () => {
      if (drag?.kind !== "size") return;
      const t = performance.now();
      if (lastY < 14) {
        if (!edgeAt) edgeAt = t;
        else if (t - edgeAt > 260) {
          edgeAt = t;
          const before = zoom;
          setZoom(zoom / 1.18);
          if (zoom !== before) setRatio(((GROUND - lastY) / zoom) / dims(view.target, 1).h);
        }
      } else edgeAt = 0;
    };
    stage.addEventListener(
      "wheel",
      (e) => {
        if (!active || phase !== "estimate") return;
        e.preventDefault();
        setZoom(zoom * (e.deltaY > 0 ? 1 / 1.12 : 1.12));
      },
      { passive: false },
    );
  }
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen() || e.target.closest?.("input[type=text],textarea")) return;
    const f = e.shiftKey ? 1.25 : 1.04;
    if (e.key === "ArrowUp") setRatio(ratio * f);
    else if (e.key === "ArrowDown") setRatio(ratio / f);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") tx = (tx ?? 0) + ((e.key === "ArrowRight" ? 8 : -8) / zoom);
    else if (e.key === "+" || e.key === "=") setZoom(zoom * 1.25);
    else if (e.key === "-") setZoom(zoom / 1.25);
    else if (e.key === "Enter") lock();
    else return;
    e.preventDefault();
  });
  $("zLock").addEventListener("click", () => lock());
  async function lock(auto = false) {
    if (locked || phase !== "estimate" || !view) return;
    locked = true;
    root.classList.add("locked");
    const r = await rpc("input", { action: "size-lock", index, ratio, roundId });
    if (r?.ok === false && !auto) {
      locked = false;
      root.classList.remove("locked");
      S.toast(r.error || "Das hat nicht geklappt.", true);
      return;
    }
    SFX.ready?.();
    $("zLock").textContent = "Abgegeben · warte auf die anderen";
  }

  /* ---------- Auflösung ---------- */
  function reveal() {
    revealAt = performance.now();
    locked = true;
    root.classList.add("revealed");
    const correct = view.correct,
      tgt = view.target,
      me = view.players[meId()]?.answer;
    $("zTgtSize").textContent = `${tgt.measure} ${metres(tgt.m)}`;
    // Umrisse aller Schätzungen
    $("zGhosts").innerHTML = Object.entries(view.players)
      .filter(([, p]) => p.answer?.guess)
      .map(([id, p]) => `<g class="ghost${id === meId() ? " mine" : ""}" data-r="${p.answer.guess}" style="--c:${id === meId() ? "#ff8a3d" : esc(colorOf(id))}">${shapeOf(tgt).s}</g>`)
      .join("");
    const rows = Object.entries(view.players)
      .map(([id, p]) => ({ id, a: p.answer || { score: 0, guess: null, error: null }, total: p.score || 0 }))
      .sort((a, b) => b.a.score - a.a.score);
    const off = (e) => (e === null ? "keine Schätzung" : e === 0 ? "genau richtig" : `${Math.abs(e)} % zu ${e > 0 ? "groß" : "klein"}`);
    $("zRes").innerHTML = `
      <p class="ztruth">Richtig: <b>${metres(tgt.m)}</b> <span>${times(correct)} so ${tgt.measure === "Höhe" ? "hoch" : "groß"} wie die Vorlage</span></p>
      ${me ? `<p class="zmine ${me.score >= 80 ? "good" : me.score >= 40 ? "ok" : "bad"}">Du lagst ${off(me.error)} <b data-count="${me.score}">+0</b></p>` : ""}
      <ol class="zrows">${rows
        .map(
          (r, i) => `<li class="${r.id === meId() ? "me" : ""}" style="--i:${i}"><span class="f">${FIG.svg(figOf(r.id), 26, { noBase: true })}</span><b>${esc(nameOf(r.id))}</b><small>${r.a.guess ? times(r.a.guess) + " · " + off(r.a.error) : "keine Schätzung"}</small><em>+${r.a.score}</em></li>`,
        )
        .join("")}</ol>`;
    $("zRes").hidden = false;
    const mine = view.players[meId()];
    $("zScore").textContent = mine?.score ?? 0;
    if (me) (me.score >= 80 ? SFX.win : me.score >= 40 ? SFX.lap : SFX.err)?.();
    const counter = root.querySelector("[data-count]");
    if (counter) {
      const goal = Number(counter.dataset.count),
        t0 = performance.now() + 700;
      const step = (t) => {
        const k = clamp((t - t0) / 700, 0, 1);
        counter.textContent = "+" + Math.round(goal * (1 - Math.pow(1 - k, 3)));
        if (k < 1 && active) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  /* ---------- Zeichnen ---------- */
  function place(g, p, size, unit, left) {
    const d = dims(p, size),
      w = Math.max(0.6, d.w * unit),
      h = Math.max(0.6, d.h * unit);
    g.setAttribute("transform", `translate(${left} ${GROUND - h}) scale(${w / 100} ${h / 100})`);
    return { w, h, x: left, y: GROUND - h };
  }
  // Raster in schönen Schritten der Vorlagengröße, beschriftet als Vielfache
  let gridKey = "";
  function fitStage() {
    const st = $("zStage"),
      w = st.clientWidth,
      h = st.clientHeight;
    if (!w || !h) return;
    const nh = Math.round(clamp((W * h) / w, 150, 520));
    if (nh === H) return;
    H = nh;
    GROUND = H - 22;
    $("zSvg").setAttribute("viewBox", `0 0 ${W} ${H}`);
    $("zGround").setAttribute("d", `M0 ${GROUND + 0.5}H${W}`);
    gridKey = "";
  }
  addEventListener("resize", () => active && fitStage());
  function paintGrid(unit) {
    const nice = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
    const step = nice.find((n) => n * unit >= 16) || 100,
      px = step * unit,
      key = px.toFixed(2) + "/" + H;
    if (key === gridKey) return;
    gridKey = key;
    let out = "";
    for (let i = 0, y = GROUND; y > -1; i++, y -= px) {
      const v = i * step,
        major = step < 1 && step >= 0.1 ? Math.abs(v - Math.round(v)) < 1e-6 : i % 5 === 0;
      out += `<path class="${major && i ? "mj" : ""}" d="M0 ${y.toFixed(1)}H${W}"/>`;
      if (major && i && y > 10) out += `<text x="${W - 6}" y="${(y - 3).toFixed(1)}">${times(i * step)}</text>`;
    }
    for (let i = 0, x = LEFT; x < W + 1; i++, x += px) out += `<path d="M${x.toFixed(1)} 0V${GROUND}"/>`;
    for (let x = LEFT - px; x > -1; x -= px) out += `<path d="M${x.toFixed(1)} 0V${GROUND}"/>`;
    $("zGrid").innerHTML = out;
  }
  function frame(t) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    if (!view) return;
    const now = logicalNow();
    // Zeitleiste und automatische Abgabe kurz vor Schluss
    const left = Math.max(0, view.until - now),
      total = phase === "reveal" ? 7000 : 28000;
    $("zTime").style.transform = `scaleX(${clamp(left / total, 0, 1)})`;
    root.classList.toggle("hurry", phase === "estimate" && left < 6000);
    if (phase === "estimate" && !locked && !autoSent && touched && left < 700) {
      autoSent = true;
      lock(true);
    }
    fitStage();
    resizeEdge();
    const ref = view.reference,
      tgt = view.target,
      ra = refDims();
    // Angezeigte Größe folgt dem Finger direkt; in der Auflösung wächst sie zur richtigen
    if (phase === "reveal") {
      const k = clamp((performance.now() - revealAt - 250) / 1100, 0, 1),
        e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
        from = view.players[meId()]?.answer?.guess || 1;
      shown = Math.exp(Math.log(from) + (Math.log(view.correct) - Math.log(from)) * e);
      // In der Auflösung passt die Bühne sich an: Wahrheit und alle Schätzungen sichtbar
      const sizes = [view.correct, from];
      for (const p of Object.values(view.players)) if (p.answer?.guess) sizes.push(p.answer.guess);
      const hMax = Math.max(ra.h, ...sizes.map((s) => dims(tgt, s).h)),
        wNeed = (tx ?? ra.w + 0.15) + Math.max(...sizes.map((s) => dims(tgt, s).w));
      const fit = Math.min((GROUND - 16) / hMax, (W - LEFT - 12) / Math.max(ra.w, wNeed));
      if (fit < zoom) zoom = fit;
    } else shown = ratio;
    zoomShown = Math.exp(Math.log(zoomShown) + (Math.log(zoom) - Math.log(zoomShown)) * 0.25);
    const unit = zoomShown;
    if (tx === null) tx = ra.w + Math.max(0.12 * ra.w, 18 / unit);
    paintGrid(unit);
    const a = place($("zRef"), ref, 1, unit, LEFT),
      b = place($("zTgt").firstElementChild, tgt, shown, unit, LEFT + tx * unit);
    tgtBox = b;
    for (const g of $("zGhosts").children) place(g, tgt, Number(g.dataset.r), unit, b.x);
    // Griff oben am eigenen Teil
    const hl = $("zTgt").querySelector(".zhl"),
      hc = $("zTgt").querySelector(".zhc");
    if (hl) {
      const cx = b.x + b.w / 2;
      hl.setAttribute("x1", b.x - 6);
      hl.setAttribute("x2", b.x + b.w + 6);
      hl.setAttribute("y1", b.y);
      hl.setAttribute("y2", b.y);
      hc.setAttribute("cx", cx);
      hc.setAttribute("cy", b.y);
      hc.setAttribute("r", 7);
    }
    root.classList.toggle("overlap", b.x < a.x + a.w && b.x + b.w > a.x);
    // Winzige Dinge bekommen einen Kreis, damit man sie findet
    const ring = (o) => (o.w < 8 && o.h < 8 ? `<circle cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" r="${10 + Math.max(o.w, o.h)}" class="zring"/>` : "");
    $("zMarks").innerHTML = ring(a) + ring(b);
  }

  /* ---------- Spielerleiste ---------- */
  function paintCast() {
    const ids = Object.keys(view.players),
      key = ids.map((id) => id + view.players[id].submitted + (view.players[id].score ?? "")).join() + phase;
    if (key === castKey) return;
    castKey = key;
    $("zCast").innerHTML = ids
      .map((id) => {
        const p = view.players[id],
          done = p.submitted || phase === "reveal";
        return `<div class="dc ${id === meId() ? "me" : ""}">${FIG.svg(figOf(id), 34, { noBase: true })}<b>${esc(nameOf(id))}</b><small>${p.score ?? ""}</small><em class="${done ? "ok" : "wait"}">${done ? ICON.check || "✓" : "…"}</em></div>`;
      })
      .join("");
    const mine = view.own;
    root.classList.toggle("practice", mine && !mine.ranked);
    if (mine?.locked && !locked) {
      locked = true;
      root.classList.add("locked");
      $("zLock").textContent = "Abgegeben · warte auf die anderen";
    }
  }

  window.GiGSize2 = { state: () => ({ active, view, ratio, locked, phase, zoom, tx, box: tgtBox }) };
})();
