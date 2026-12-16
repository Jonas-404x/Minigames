/* Malheur: Eine Person zeichnet, alle anderen raten. Die Zeichnung läuft als Strich-Liste
   über den Server (Weltfläche 900×500); der eigene Strich erscheint sofort. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const W = 900,
    H = 500,
    meId = () => socket.id;
  // Farbindex wie auf dem Server (0..9); 9 ist Papier und dient als Radierer
  const COLORS = ["#2b1f17", "#e8662c", "#e5a630", "#3f9a5a", "#3d6fa3", "#6b4a7a", "#8a5a36", "#f2a3b3", "#9b9188", "#fffaf1"];
  const NAMES = ["Tinte", "Orange", "Ocker", "Grün", "Blau", "Pflaume", "Braun", "Rosa", "Grau"];
  const SIZES = [4, 8, 14, 22];
  const ERASER = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4-4 11-11 7 7-8 8z"/><path d="M7 21h13M9.5 9.5l7 7"/></svg>';

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game malheur";
  root.id = "draw";
  root.setAttribute("aria-label", "Malheur");
  root.innerHTML = `
    <header class="mhhud">
      <div class="mhwho"><small id="mhTurn">Runde 1</small><b id="mhDrawer"></b></div>
      <div class="mhword" id="mhWord" aria-live="polite"></div>
      <div class="mhclock"><b id="mhTime">45</b><small>Sek.</small></div>
    </header>
    <div class="mhmain">
      <div class="mhstage" id="mhStage">
      <div class="mhpaper" id="mhPaper">
        <canvas id="mhCanvas" aria-label="Zeichenfläche"></canvas>
        <div class="mhpick" id="mhPick" hidden>
          <p>Was zeichnest du?</p>
          <div class="mhopts" id="mhOpts"></div>
          <small id="mhPickHint">Oder einfach losmalen: dann bleibt der erste.</small>
        </div>
        <div class="mhreveal" id="mhReveal" hidden></div>
        <div class="mhtimebar" aria-hidden="true"><i id="mhBar"></i></div>
      </div>
      <div class="mhtools" id="mhTools" hidden>
        <div class="mhcolors" role="radiogroup" aria-label="Farbe">${NAMES.map((n, i) => `<button type="button" role="radio" class="mhc" data-c="${i}" style="--c:${COLORS[i]}" aria-label="${n}"></button>`).join("")}</div>
        <div class="mhsizes" role="radiogroup" aria-label="Stiftgröße">${SIZES.map((s, i) => `<button type="button" role="radio" class="mhs" data-s="${i}" aria-label="Größe ${i + 1}"><i style="--d:${Math.max(4, s * 0.9)}px"></i></button>`).join("")}</div>
        <button type="button" class="mhtool" id="mhErase" aria-pressed="false" title="Radierer">${ERASER}</button>
        <button type="button" class="mhtool" id="mhClear" title="Alles löschen">${ICON.x}</button>
      </div>
      </div>
      <aside class="mhside">
        <ol class="mhscores" id="mhScores"></ol>
        <ul class="mhlog" id="mhLog" aria-live="polite"></ul>
        <form class="mhguess" id="mhGuess" autocomplete="off">
          <input id="mhInput" maxlength="70" placeholder="Dein Tipp …" aria-label="Begriff raten" enterkeyhint="send" autocapitalize="off" spellcheck="false">
          <button type="submit" aria-label="Tipp senden">${ICON.play}</button>
        </form>
      </aside>
    </div>`;
  document.body.append(root);
  const canvas = $("mhCanvas"),
    ctx = canvas.getContext("2d"),
    ink = document.createElement("canvas"),
    ictx = ink.getContext("2d");

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    strokes = [], // bestätigte Striche vom Server
    painted = 0, // so viele davon sind schon auf `ink`
    pending = [], // eigene Striche, die noch nicht zurückkamen
    clearId = 0,
    turnKey = "",
    color = 0,
    sizeI = 1,
    erasing = false,
    pen = null,
    raf = 0,
    dpr = 1,
    logKey = "",
    scoreKey = "",
    guessedMe = false,
    pickedTurn = -1,
    lastClose = false,
    lastTick = -1,
    queue = [],
    resyncAt = 0,
    sentAt = 0,
    dirty = true;
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const colorOf = (id) => player(id)?.avatar?.figure?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  const amDrawer = () => !!view && view.drawer === meId() && view.phase === "drawing";

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "draw" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    strokes = [];
    pending = [];
    queue = [];
    painted = 0;
    clearId = 0;
    turnKey = logKey = scoreKey = "";
    pickedTurn = -1;
    pen = null;
    root.classList.add("on");
    document.body.classList.add("in-game");
    resize();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    active = false;
    roundId = null;
    root.classList.remove("on", "drawer");
    if (!document.querySelector(".game.on")) document.body.classList.remove("in-game");
    cancelAnimationFrame(raf);
  }
  S.on("room", sync);
  S.on("left", () => active && stop());
  S.on("perf", () => active && resize());
  addEventListener("resize", () => active && resize());
  new ResizeObserver(() => active && resize()).observe($("mhPaper"));

  // Papier immer 9:5, so groß wie der Platz erlaubt
  function resize() {
    const box = $("mhPaper").getBoundingClientRect();
    if (!box.width || !box.height) return;
    dpr = S.perf?.() ? 1 : Math.min(2, devicePixelRatio || 1);
    const w = Math.round(box.width * dpr),
      h = Math.round(box.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const iw = Math.max(W, Math.min(1800, w)),
      ih = Math.round((iw * H) / W);
    if (ink.width !== iw) {
      ink.width = iw;
      ink.height = ih;
      painted = 0;
      ictx.clearRect(0, 0, iw, ih);
    }
    dirty = true;
  }
  function seg(c, s, scale) {
    const [x1, y1, x2, y2, col, size] = s;
    c.strokeStyle = COLORS[col] || COLORS[0];
    c.lineWidth = (size || 5) * scale;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    c.moveTo(x1 * scale, y1 * scale);
    c.lineTo(x2 * scale, y2 * scale + (x1 === x2 && y1 === y2 ? 0.01 : 0));
    c.stroke();
  }
  function paintInk() {
    const k = ink.width / W;
    if (painted > strokes.length) {
      ictx.clearRect(0, 0, ink.width, ink.height);
      painted = 0;
    }
    for (; painted < strokes.length; painted++) seg(ictx, strokes[painted], k);
  }

  /* ---------- Server ---------- */
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.log) return;
    const v = packet.data,
      prev = view;
    view = v;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const key = v.turn + "|" + v.phase;
    if (v.clearId !== clearId || (prev && prev.turn !== v.turn)) {
      clearId = v.clearId;
      strokes = [];
      painted = Infinity;
      if (prev && prev.turn !== v.turn) pending = [];
    }
    // Striche einsetzen: der Server schickt ab strokeOffset
    const before = strokes.length;
    if (v.strokeOffset <= strokes.length) {
      strokes.length = v.strokeOffset;
      for (const s of v.strokes) strokes.push(s);
    } else if (performance.now() - resyncAt > 900) {
      // Es fehlen Striche dazwischen: den ganzen Stand anfordern
      resyncAt = performance.now();
      socket.emit("input", { roundId, action: "resync" });
    }
    const added = strokes.length - before;
    if (added > 0 && pending.length && v.drawer === meId()) pending.splice(0, Math.min(pending.length, added));
    if (strokes.length < painted) painted = Infinity;
    if (key !== turnKey) newPhase(prev, v);
    turnKey = key;
    // Knapp daneben
    if (v.close && !lastClose) {
      S.toast("Knapp daneben!");
      SFX.tap?.();
    }
    lastClose = v.close;
    const solved = v.guessed.includes(meId());
    if (solved && !guessedMe) {
      SFX.win?.();
      navigator.vibrate?.([20, 40, 20]);
    }
    guessedMe = solved;
    paintSide();
    dirty = true;
  });
  function newPhase(prev, v) {
    const me = meId(),
      drawing = v.phase === "drawing";
    root.classList.toggle("drawer", drawing && v.drawer === me);
    $("mhTools").hidden = !(drawing && v.drawer === me);
    $("mhGuess").hidden = v.drawer === me;
    $("mhTurn").textContent = `Bild ${v.turn + 1} von ${Object.keys(v.players).length}`;
    $("mhDrawer").textContent = v.drawer === me ? "Du zeichnest" : `${nameOf(v.drawer)} zeichnet`;
    $("mhReveal").hidden = drawing;
    if (!drawing) {
      const n = v.guessed.length;
      $("mhReveal").innerHTML = `<small>Gesucht war</small><b>${esc(v.word || "")}</b><span>${n ? `${n} ${n === 1 ? "hat" : "haben"} es erraten` : "Niemand hat es erraten"}</span>`;
      SFX.ready?.();
    } else {
      pen = null;
      erasing = false;
      paintTools();
      if (v.drawer === me) SFX.pick?.(0);
      else setTimeout(() => !matchMedia("(pointer:coarse)").matches && $("mhInput").focus({ preventScroll: true }), 50);
    }
    setTimeout(resize, 0);
  }
  function paintSide() {
    const v = view,
      me = meId();
    // Begriff / Lücken
    const word = v.word && v.drawer === me ? v.word : v.phase === "reveal" ? v.word : null;
    $("mhWord").innerHTML = word
      ? `<b>${esc(word)}</b>`
      : `<span class="mhmask">${[...v.mask].map((c) => (c === " " ? "<i class='sp'></i>" : `<i>${c === "_" ? "" : esc(c)}</i>`)).join("")}</span><small>${[...v.mask].filter((c) => c !== " ").length} Buchstaben</small>`;
    if (guessedMe && v.phase === "drawing" && v.drawer !== me) $("mhWord").insertAdjacentHTML("beforeend", "<em>Erraten!</em>");
    // Auswahl für die zeichnende Person
    const opts = v.options && pickedTurn !== v.turn ? v.options : null;
    $("mhPick").hidden = !opts;
    if (opts) {
      const html = opts.map((w, i) => `<button type="button" class="mhopt${w === v.word ? " on" : ""}" data-i="${i}">${esc(w)}</button>`).join("");
      if ($("mhOpts").dataset.k !== html) {
        $("mhOpts").innerHTML = html;
        $("mhOpts").dataset.k = html;
      }
    }
    // Punkte
    const rows = Object.entries(v.players).sort((a, b) => b[1].score - a[1].score);
    const sk = rows.map(([id, p]) => id + p.score + v.guessed.includes(id) + v.drawer).join();
    if (sk !== scoreKey) {
      scoreKey = sk;
      $("mhScores").innerHTML = rows
        .map(
          ([id, p]) =>
            `<li class="${id === me ? "me" : ""}${v.guessed.includes(id) ? " ok" : ""}${id === v.drawer ? " dr" : ""}" style="--c:${esc(colorOf(id))}"><i></i><b>${esc(nameOf(id))}</b><span>${id === v.drawer ? ICON.pencil : v.guessed.includes(id) ? ICON.check : ""}</span><em>${p.score}</em></li>`,
        )
        .join("");
    }
    // Chat
    const lk = v.log.length + "|" + (v.log.at(-1)?.text || "");
    if (lk !== logKey) {
      const grew = logKey && v.log.length;
      logKey = lk;
      $("mhLog").innerHTML = v.log
        .map((l) =>
          l.system
            ? `<li class="sys">${esc(l.text)}</li>`
            : `<li class="${l.solved ? "ok" : ""}" style="--c:${esc(colorOf(l.id))}"><b>${esc(nameOf(l.id))}</b> ${esc(l.text)}</li>`,
        )
        .join("");
      $("mhLog").scrollTop = $("mhLog").scrollHeight;
      if (grew && v.log.at(-1)?.solved && v.log.at(-1).id !== me) SFX.coin?.();
    }
  }
  $("mhOpts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b || !amDrawer()) return;
    socket.emit("input", { roundId, action: "choose", index: +b.dataset.i });
    $("mhOpts").querySelectorAll(".mhopt").forEach((x) => x.classList.toggle("on", x === b));
    // Gewählt: Feld weg, Begriff oben gleich anzeigen
    pickedTurn = view.turn;
    $("mhPick").hidden = true;
    $("mhWord").innerHTML = `<b>${esc(b.textContent)}</b>`;
    SFX.pick?.(+b.dataset.i);
  });

  /* ---------- Zeichnen ---------- */
  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  // Striche gebündelt senden, höchstens ~30 Pakete pro Sekunde
  function send(s) {
    pending.push(s);
    queue.push(s);
    flush();
  }
  function flush() {
    if (!queue.length || performance.now() - sentAt < 33) return;
    socket.emit("input", { roundId, action: "stroke", strokes: queue.splice(0, 60) });
    sentAt = performance.now();
  }
  const curColor = () => (erasing ? 9 : color);
  const curSize = () => (erasing ? Math.max(14, SIZES[sizeI] * 1.6) : SIZES[sizeI]);
  canvas.addEventListener("pointerdown", (e) => {
    if (!amDrawer() || e.button > 0) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    const p = toWorld(e);
    pen = { id: e.pointerId, x: p.x, y: p.y, moved: false };
    pickedTurn = view.turn;
    $("mhPick").hidden = true;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pen || e.pointerId !== pen.id) return;
    const list = e.getCoalescedEvents?.();
    for (const ev of list?.length ? list : [e]) {
      const p = toWorld(ev);
      if (Math.hypot(p.x - pen.x, p.y - pen.y) < 5) continue;
      send([Math.round(pen.x), Math.round(pen.y), Math.round(p.x), Math.round(p.y), curColor(), curSize()]);
      pen.x = p.x;
      pen.y = p.y;
      pen.moved = true;
    }
    dirty = true;
  });
  const lift = (e) => {
    if (!pen || e.pointerId !== pen.id) return;
    const p = toWorld(e);
    if (!pen.moved || Math.hypot(p.x - pen.x, p.y - pen.y) > 1)
      send([Math.round(pen.x), Math.round(pen.y), Math.round(p.x), Math.round(p.y), curColor(), curSize()]);
    pen = null;
    dirty = true;
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  function pickColor(i) {
    color = i;
    erasing = false;
    paintTools();
  }
  function paintTools() {
    root.querySelectorAll(".mhc").forEach((b) => b.setAttribute("aria-checked", String(!erasing && +b.dataset.c === color)));
    root.querySelectorAll(".mhs").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.s === sizeI)));
    $("mhErase").setAttribute("aria-pressed", String(erasing));
    root.style.setProperty("--pen", erasing ? "#c9bfb3" : COLORS[color]);
  }
  $("mhTools").addEventListener("click", (e) => {
    const c = e.target.closest("[data-c]"),
      s = e.target.closest("[data-s]");
    if (c) pickColor(+c.dataset.c);
    else if (s) {
      sizeI = +s.dataset.s;
      paintTools();
    } else if (e.target.closest("#mhErase")) {
      erasing = !erasing;
      paintTools();
    } else if (e.target.closest("#mhClear") && amDrawer()) {
      socket.emit("input", { roundId, action: "clear" });
      strokes = [];
      pending = [];
      queue = [];
      painted = Infinity;
      dirty = true;
      SFX.crumble?.();
    }
  });
  paintTools();
  addEventListener("keydown", (e) => {
    if (!active || !amDrawer() || S.dialogOpen() || e.target.closest?.("input,textarea")) return;
    if (/^[1-9]$/.test(e.key)) pickColor(+e.key - 1);
    else if (e.key === "e" || e.key === "E") {
      erasing = !erasing;
      paintTools();
    } else if (e.key === "[" || e.key === "]") {
      sizeI = Math.max(0, Math.min(SIZES.length - 1, sizeI + (e.key === "]" ? 1 : -1)));
      paintTools();
    }
  });

  /* ---------- Raten ---------- */
  let lastGuessAt = 0;
  $("mhGuess").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("mhInput"),
      text = inp.value.trim();
    if (!text || !view || view.phase !== "drawing" || guessedMe || view.drawer === meId()) return;
    // Server nimmt höchstens alle 500 ms einen Tipp an
    const wait = Math.max(0, 520 - (performance.now() - lastGuessAt));
    lastGuessAt = performance.now() + wait;
    setTimeout(() => socket.emit("input", { roundId, action: "guess", text }), wait);
    inp.value = "";
  });

  /* ---------- Bild ---------- */
  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    flush();
    if (view) {
      const left = Math.max(0, view.turnEnds - logicalNow()),
        sec = Math.ceil(left / 1000),
        total = view.phase === "drawing" ? 45000 : 3000;
      if (sec !== lastTick) {
        lastTick = sec;
        $("mhTime").textContent = sec;
        root.classList.toggle("hurry", view.phase === "drawing" && sec <= 10);
        if (view.phase === "drawing" && sec <= 5 && sec > 0) SFX.count?.();
      }
      $("mhBar").style.transform = `scaleX(${Math.min(1, left / total)})`;
      if (view.options && logicalNow() > view.chooseEnds) $("mhPick").hidden = true;
    }
    if (!dirty) return;
    dirty = false;
    paintInk();
    const w = canvas.width,
      h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS[9];
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(ink, 0, 0, w, h);
    const k = w / W;
    for (const s of pending) seg(ctx, s, k);
  }

  window.GiGDraw = { state: () => ({ active, view, strokes: strokes.length, pending: pending.length, queue: queue.length }) };
})();
