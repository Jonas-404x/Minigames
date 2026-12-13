/* Falschmaler: Alle zeichnen denselben Begriff, nur eine Person kennt bloß die Kategorie.
   Danach liegen alle Bilder nebeneinander, ihr redet kurz und tippt auf das verdächtige Bild. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure,
    PAD = window.GiGPad;
  const TURNS = 2,
    meId = () => socket.id;

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game faker";
  root.id = "faker";
  root.setAttribute("aria-label", "Falschmaler");
  root.innerHTML = `
    <header class="fmhud">
      <div class="fmstep"><small id="fmTurn">Runde 1/2</small><b id="fmPhase"></b></div>
      <div class="fmclock"><b id="fmTime">35</b><small>Sek.</small></div>
    </header>
    <main class="fmdesk">
      <div class="fmrole" id="fmRole"></div>
      <section class="fmdraw" id="fmDraw" hidden>
        <div id="fmPad"></div>
      </section>
      <div class="fmwait" id="fmWait" hidden></div>
      <p class="fmhint" id="fmHint" hidden></p>
      <section class="fmwall" id="fmWall" hidden></section>
    </main>`;
  document.body.append(root);
  const pad = PAD.mount($("fmPad"), {
    canDraw: () => view?.phase === "draw" && !me()?.submitted,
    action: `<button type="button" class="fmsend" id="fmSend">Fertig</button>`,
  });

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    raf = 0,
    phaseKey = "",
    wallKey = "",
    lastTick = -1,
    sent = false;
  const player = (id) => S.room?.players.find((p) => p.id === id) || S.room?.round?.roster?.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "Jemand";
  const colorOf = (id) => player(id)?.avatar?.figure?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  const me = () => view?.players?.[meId()];

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "faker" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    phaseKey = wallKey = "";
    pad.reset();
    root.classList.add("on");
    document.body.classList.add("in-game");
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
    if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
    view = packet.data;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const key = view.turn + "|" + view.phase;
    if (key !== phaseKey) {
      phaseKey = key;
      enterPhase();
    }
    paintWait();
    paintWall();
  });

  const PHASES = { draw: "Zeichnen", discuss: "Besprechen", vote: "Abstimmen", reveal: "Auflösung" };
  function enterPhase() {
    const v = view,
      drawing = v.phase === "draw";
    $("fmTurn").textContent = `Runde ${v.turn + 1}/${TURNS}`;
    $("fmPhase").textContent = PHASES[v.phase] || "";
    $("fmDraw").hidden = !drawing;
    $("fmWall").hidden = drawing;
    $("fmWait").hidden = true;
    root.classList.toggle("drawing", drawing);
    if (drawing) {
      sent = false;
      pad.reset();
      if (v.ownDrawing?.strokes) pad.set(v.ownDrawing);
      setTimeout(pad.resize, 0);
      SFX.ready?.();
    }
    // Rolle bzw. Aufgabe oben
    let role = "";
    if (v.role === "spectator") role = `<p>Du schaust zu.</p>`;
    else if (drawing)
      role =
        v.role === "faker"
          ? `<div class="fmtag fake">Du bist der Falschmaler</div><p>Alle anderen kennen den Begriff. Du kennst nur die Kategorie <b>${esc(v.category)}</b>. Zeichne so, dass es passt.</p>`
          : `<div class="fmtag">Kategorie ${esc(v.category)}</div><p>Zeichne <b class="fmword">${esc(v.word)}</b>. Aber nicht zu deutlich: der Falschmaler sieht dein Bild.</p>`;
    else if (v.phase === "discuss") role = `<p>Wer hat nur geraten? Redet kurz darüber.</p>`;
    else if (v.phase === "vote") role = `<p>Tipp auf das Bild, das du für gefälscht hältst.</p>`;
    $("fmRole").innerHTML = role;
    if (v.phase === "vote") SFX.pick?.(1);
    if (v.phase === "reveal") reveal();
    wallKey = "";
  }
  function reveal() {
    const v = view,
      mine = meId() === v.faker;
    const head = v.caught ? (mine ? "Erwischt!" : "Erwischt!") : mine ? "Du bist durchgekommen!" : "Entkommen!";
    $("fmRole").innerHTML = `<div class="fmtag ${v.caught ? "caught" : "fake"}">${head}</div><p><b>${esc(nameOf(v.faker))}</b> war der Falschmaler. Gesucht war <b class="fmword">${esc(v.word || "")}</b>.</p>`;
    (v.caught !== mine ? SFX.win : SFX.err)?.();
  }
  function paintWait() {
    const v = view;
    if (v.phase !== "draw") return;
    const done = me()?.submitted;
    $("fmDraw").hidden = !!done || v.role === "spectator";
    $("fmWait").hidden = !done;
    if (done) {
      const ids = Object.keys(v.players),
        n = ids.filter((id) => v.players[id].submitted).length;
      const html = `<div class="fmok">${ICON.check}</div><b>Abgegeben</b><span>${n} von ${ids.length} fertig</span>`;
      if ($("fmWait").dataset.k !== html) {
        $("fmWait").innerHTML = html;
        $("fmWait").dataset.k = html;
      }
    }
  }
  function paintWall() {
    const v = view;
    if (v.phase === "draw") return;
    const key = v.phase + v.drawingRevision + v.voted + v.faker;
    if (key === wallKey) return;
    wallKey = key;
    const ids = Object.keys(v.players),
      canVote = v.phase === "vote" && !v.voted && v.role !== "spectator";
    $("fmWall").innerHTML = ids
      .map((id) => {
        const own = id === meId(),
          fake = v.phase === "reveal" && id === v.faker,
          cls = ["fmcard", own ? "own" : "", fake ? "fake" : "", canVote && !own ? "pick" : ""].join(" ");
        const tag = canVote && !own ? "button" : "div";
        return `<${tag} class="${cls}" data-id="${esc(id)}" style="--c:${esc(colorOf(id))}"${tag === "button" ? ` type="button" aria-label="${esc(nameOf(id))} verdächtigen"` : ""}>
          <canvas width="450" height="250"></canvas>
          <span><i></i>${esc(nameOf(id))}${own ? " (du)" : ""}${fake ? " · Falschmaler" : ""}</span>
        </${tag}>`;
      })
      .join("");
    $("fmWall").querySelectorAll(".fmcard").forEach((card) => PAD.paint(card.querySelector("canvas"), v.drawings[card.dataset.id]));
    $("fmHint").hidden = !(v.phase === "vote" && v.voted);
    $("fmHint").textContent = "Stimme abgegeben. Gleich kommt die Auflösung.";
  }
  $("fmWall").addEventListener("click", (e) => {
    const card = e.target.closest(".fmcard.pick");
    if (!card || !view || view.phase !== "vote" || view.voted) return;
    socket.emit("input", { roundId, action: "vote", id: card.dataset.id });
    card.classList.add("chosen");
    SFX.tap?.();
    navigator.vibrate?.(15);
  });
  function submit() {
    if (!view || view.phase !== "draw" || me()?.submitted || sent) return;
    if (!pad.count()) {
      S.toast("Erst etwas zeichnen.", true);
      return;
    }
    sent = true;
    socket.emit("input", { roundId, action: "submit", drawing: pad.value() });
    SFX.tap?.();
    setTimeout(() => (sent = !!me()?.submitted), 1500);
  }
  root.addEventListener("click", (e) => e.target.closest("#fmSend") && submit());

  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    if (!view) return;
    const left = Math.max(0, view.until - logicalNow()),
      sec = Math.ceil(left / 1000);
    if (sec !== lastTick) {
      lastTick = sec;
      $("fmTime").textContent = sec;
      root.classList.toggle("hurry", sec <= 5 && (view.phase === "draw" ? !me()?.submitted : view.phase === "vote" && !view.voted));
    }
    // Kurz vor Schluss wird abgegeben, was auf dem Blatt ist
    if (view.phase === "draw" && left < 1500 && pad.count() && !me()?.submitted && !sent) submit();
  }

  window.GiGFaker = { state: () => ({ active, view, strokes: pad.count() }) };
})();
