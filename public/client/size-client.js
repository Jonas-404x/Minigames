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

  // Eigene GiG-Umrisse, je Form ein 100×100-Feld (wird auf das Seitenverhältnis gezogen).
  const SHAPES = {
    ball: '<circle cx="50" cy="50" r="48"/>',
    tennis: '<circle cx="50" cy="50" r="48"/><path class="ln" d="M18 10Q80 50 18 90M82 10Q20 50 82 90"/>',
    football: '<circle cx="50" cy="50" r="48"/><path class="ln" d="m50 28 22 16-9 26H37l-9-26zM50 28V3M72 44l25-8M63 70l16 21M37 70 21 91M28 44 3 36"/>',
    basketball: '<circle cx="50" cy="50" r="48"/><path class="ln" d="M2 50h96M50 2v96M15 15q60 35 0 70M85 15q-60 35 0 70"/>',
    volleyball: '<circle cx="50" cy="50" r="48"/><path class="ln" d="M50 50 90 20M50 50 5 30M50 50v48M12 20q15 50 38 62M50 9q-8 30 40 60"/>',
    ring: '<circle cx="50" cy="50" r="44" class="ring"/>',
    table: '<path d="M2 20h96v10H2zm8 10h7v65h-7zm73 0h7v65h-7z"/>',
    court: '<rect x="1" y="1" width="98" height="98" rx="2"/><path class="ln" d="M50 1v98M1 25h98M1 75h98"/>',
    barbell: '<path d="M0 45h100v10H0zM12 5h8v90h-8zm10 10h8v70h-8zm48 0h8v70h-8zm10-10h8v90h-8z"/>',
    airliner: '<path d="m0 64 10-22 27-3 19-36 9 1-7 35 21 1L92 5h6l-4 43 6 12-9 14H15z"/><circle cx="26" cy="83" r="7"/><circle cx="75" cy="83" r="7"/>',
    "plane-front": '<path d="M0 65 40 44 47 38V1h6v37l7 6 40 21v10L60 64l-3 26H43l-3-26L0 75z"/><circle cx="30" cy="77" r="10"/><circle cx="70" cy="77" r="10"/>',
    rocket: '<path d="M50 0 72 22v58l28 20H64l-6-12H42l-6 12H0l28-20V22z"/><path class="ln" d="M30 35h40M30 66h40"/>',
    tower: '<path d="M48 0h4l6 43 9 18v8h-8l12 17 29 14H66L50 78 34 100H0l29-14 12-17h-8v-8l9-18z"/>',
    whale: '<path d="M0 43Q12 4 55 24l25 22 13-40 7 2-5 45 5 40-8 4-14-32-29 13Q17 94 0 65z"/><path d="m40 60 12 38 11-11-10-26z"/>',
    orca: '<path d="M0 57Q15 15 45 30L57 0l7 37 19 16 14-32 3 5-5 38 5 32-9 2-12-20Q40 100 0 76z"/>',
    humpback: '<path d="M0 40Q20 1 60 35L82 48l16-40 2 4-5 45 5 37-7 3-14-28-27 16Q12 99 0 62z"/><path d="m32 62 18 38 20-7-23-28z"/>',
    phone: '<rect x="1" y="1" width="98" height="98" rx="13"/><rect class="hole" x="10" y="7" width="80" height="85" rx="8"/>',
    paper: '<rect x="1" y="1" width="98" height="98" rx="1"/><path class="ln" d="M13 18h74M13 30h74M13 42h50"/>',
    ruler: '<path d="M0 5h100v90H0z"/><path class="ln" d="M10 5v40M20 5v20M30 5v20M40 5v20M50 5v40M60 5v20M70 5v20M80 5v20M90 5v40"/>',
    station: '<path d="M0 0h20v44h60V0h20v100H80V56H20v44H0zM36 30h28v40H36z"/>',
    shuttle: '<path d="M0 56 12 38 42 34 70 0h9L67 33l15 4L93 8h7v52l-6 15H12z"/><path d="m40 50 40 45H65L30 65z"/>',
    "f1-front": '<path d="M35 25h30l10 40h20v15H5V65h20zM6 45h20v45H6zm68 0h20v45H74zM35 0h30v15H35z"/>',
    car: '<path d="M2 54h20l15-30h28l15 30h18v24H2z"/><circle cx="22" cy="80" r="14"/><circle cx="79" cy="80" r="14"/>',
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
    H = 250,
    GROUND = 222;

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
        <defs><pattern id="zGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="rgb(255 248 236/.05)"/></pattern></defs>
        <rect width="${W}" height="${GROUND}" fill="url(#zGrid)"/>
        <path d="M0 ${GROUND + 0.5}H${W}" stroke="rgb(255 248 236/.35)" stroke-width="1.2"/>
        <g id="zRef" class="zobj ref"></g><g id="zGhosts"></g><g id="zTgt" class="zobj tgt"></g>
        <g id="zMarks"></g>
      </svg>
      <div class="zgrip" id="zGrip" aria-hidden="true"><span>⇲</span></div>
    </div>
    <div class="zlabels"><div class="zl ref"><i></i><span><b id="zRefName"></b><small id="zRefSize"></small></span></div><div class="zl tgt"><i></i><span><b id="zTgtName"></b><small id="zTgtSize"></small></span></div></div>
    <div class="zctl" id="zCtl">
      <button type="button" class="zb" data-step="-1" aria-label="Kleiner">${ICON.minus}</button>
      <input type="range" id="zRange" min="0" max="1000" step="1" aria-label="Größe schätzen">
      <button type="button" class="zb" data-step="1" aria-label="Größer">${ICON.plus}</button>
    </div>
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
    $("zRef").innerHTML = SHAPES[ref.shape] || SHAPES.paper;
    $("zTgt").innerHTML = SHAPES[tgt.shape] || SHAPES.paper;
    $("zGhosts").innerHTML = "";
    $("zRes").hidden = true;
    root.classList.remove("revealed", "locked");
    $("zLock").textContent = "Schätzung abgeben";
    setRange();
    paintGuess();
  }
  function enterPhase() {
    phase = view.phase;
    if (phase === "reveal") reveal();
  }

  /* ---------- Schätzen ---------- */
  const toRange = (r) => Math.round((Math.log(r / MIN) / Math.log(MAX / MIN)) * 1000);
  const fromRange = (v) => MIN * Math.pow(MAX / MIN, v / 1000);
  function setRange() {
    $("zRange").value = toRange(ratio);
    $("zRange").style.setProperty("--p", toRange(ratio) / 10 + "%");
  }
  function setRatio(r, fromRange = false) {
    if (locked || phase !== "estimate") return;
    ratio = clamp(r, MIN, MAX);
    touched = true;
    if (!fromRange) setRange();
    else $("zRange").style.setProperty("--p", toRange(ratio) / 10 + "%");
    paintGuess();
    const t = performance.now();
    if (t - lastTick > 70) {
      lastTick = t;
      SFX.type?.(Math.round(toRange(ratio) / 90));
    }
  }
  function paintGuess() {
    if (!view) return;
    $("zGuess").innerHTML = `Deine Schätzung: <b>${metres(ratio * view.reference.m)}</b> <span>${times(ratio)}</span>`;
  }
  $("zRange").addEventListener("input", (e) => setRatio(fromRange(Number(e.target.value)), true));
  root.querySelectorAll("[data-step]").forEach((b) =>
    b.addEventListener("click", () => setRatio(ratio * (Number(b.dataset.step) > 0 ? 1.1 : 1 / 1.1))),
  );
  // Ziehen auf der Bühne: nach rechts oder oben wird größer
  {
    const stage = $("zStage");
    let drag = null;
    stage.addEventListener("pointerdown", (e) => {
      if (locked || phase !== "estimate") return;
      drag = { x: e.clientX, y: e.clientY, r: ratio };
      stage.setPointerCapture(e.pointerId);
      root.classList.add("dragging");
    });
    stage.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const k = 3.2 / Math.max(240, stage.clientWidth);
      setRatio(drag.r * Math.exp((e.clientX - drag.x - (e.clientY - drag.y)) * k));
    });
    const end = () => {
      drag = null;
      root.classList.remove("dragging");
    };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }
  addEventListener("keydown", (e) => {
    if (!active || S.dialogOpen() || e.target.closest?.("input[type=text],textarea")) return;
    const f = e.shiftKey ? 1.25 : 1.04;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") setRatio(ratio * f);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") setRatio(ratio / f);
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
      .filter(([id, p]) => id !== meId() && p.answer?.guess)
      .map(([id, p]) => `<g class="ghost" data-r="${p.answer.guess}" style="--c:${esc(colorOf(id))}">${SHAPES[tgt.shape] || SHAPES.paper}</g>`)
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
  function place(g, p, x, size, unit, left) {
    const d = dims(p, size),
      w = Math.max(0.6, d.w * unit),
      h = Math.max(0.6, d.h * unit);
    g.setAttribute("transform", `translate(${left} ${GROUND - h}) scale(${w / 100} ${h / 100})`);
    return { w, h, x: left, y: GROUND - h };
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
    // Angezeigte Größe gleitet zur gewählten, in der Auflösung zur richtigen
    const ref = view.reference,
      tgt = view.target;
    let want = ratio;
    if (phase === "reveal") {
      const k = clamp((performance.now() - revealAt - 250) / 1100, 0, 1),
        e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
        from = view.players[meId()]?.answer?.guess || 1;
      want = Math.exp(Math.log(from) + (Math.log(view.correct) - Math.log(from)) * e);
      shown = want;
    } else shown = Math.exp(Math.log(shown) + (Math.log(want) - Math.log(shown)) * Math.min(1, 0.35));
    // Maßstab: alles muss auf die Bühne passen, auch die Umrisse der anderen
    const sizes = [shown];
    if (phase === "reveal") for (const p of Object.values(view.players)) if (p.answer?.guess) sizes.push(p.answer.guess);
    const ra = dims(ref, 1),
      wMax = Math.max(...sizes.map((s) => dims(tgt, s).w)),
      hMax = Math.max(ra.h, ...sizes.map((s) => dims(tgt, s).h)),
      unit = Math.min((W - 40) / (ra.w + wMax + 0.12 * Math.max(ra.w, wMax)), (GROUND - 14) / hMax),
      gap = Math.max(14, 0.12 * Math.max(ra.w, wMax) * unit),
      x0 = (W - (ra.w + wMax) * unit - gap) / 2;
    const a = place($("zRef"), ref, 0, 1, unit, x0),
      b = place($("zTgt"), tgt, 0, shown, unit, x0 + ra.w * unit + gap);
    for (const g of $("zGhosts").children) place(g, tgt, 0, Number(g.dataset.r), unit, b.x);
    // Winzige Dinge bekommen einen Kreis, damit man sie findet
    const ring = (o) => (o.w < 8 && o.h < 8 ? `<circle cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" r="${10 + Math.max(o.w, o.h)}" class="zring"/>` : "");
    $("zMarks").innerHTML = ring(a) + ring(b);
    const grip = $("zGrip");
    grip.style.left = ((b.x + b.w) / W) * 100 + "%";
    grip.style.top = (b.y / H) * 100 + "%";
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

  window.GiGSize2 = { state: () => ({ active, view, ratio, locked, phase }) };
})();
