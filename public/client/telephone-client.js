/* Bildpost: Alle schreiben einen Satz, dann wandert jedes Blatt weiter. Wer einen Satz bekommt,
   zeichnet ihn; wer eine Zeichnung bekommt, beschreibt sie. Zum Schluss werden alle Ketten
   Stück für Stück aufgedeckt und jede Person wählt ihre Lieblingsgeschichte. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure,
    PAD = window.GiGPad;
  const meId = () => socket.id;
  const STARTERS = [
    "Ein Pinguin verkauft Eis am Nordpol",
    "Oma fährt Skateboard durch die Küche",
    "Ein Drache hat Angst vor einer Maus",
    "Der Mond isst eine Pizza",
    "Ein Hund liest die Zeitung im Café",
    "Zwei Schnecken machen ein Wettrennen",
    "Ein Roboter gießt seine Blumen",
    "Die Katze fährt mit dem Zug in den Urlaub",
  ];

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game bildpost";
  root.id = "telephone";
  root.setAttribute("aria-label", "Bildpost");
  root.innerHTML = `
    <header class="bphud">
      <div class="bpstep"><small id="bpStepNo">Blatt 1/3</small><b id="bpStepName"></b></div>
      <ol class="bptrail" id="bpTrail" aria-hidden="true"></ol>
      <div class="bpclock"><b id="bpTime">35</b><small>Sek.</small></div>
    </header>
    <main class="bpdesk">
      <section class="bpwork" id="bpWork">
        <div class="bptask" id="bpTask"></div>
        <form class="bpwrite" id="bpWrite" autocomplete="off" hidden>
          <textarea id="bpText" maxlength="100" rows="2" aria-label="Dein Satz"></textarea>
          <div class="bprow"><span id="bpCount">0/100</span><button type="button" class="bpghost" id="bpIdea">Idee</button><button type="submit" class="bpsend" id="bpSendText">Weitergeben</button></div>
        </form>
        <div class="bpdraw" id="bpDraw" hidden>
          <div id="bpPad"></div>
        </div>
        <div class="bpwait" id="bpWait" hidden></div>
      </section>
      <section class="bpgallery" id="bpGallery" hidden>
        <nav class="bptabs" id="bpTabs" aria-label="Geschichten"></nav>
        <div class="bpchain" id="bpChain" aria-live="polite"></div>
        <div class="bpvote" id="bpVote"></div>
      </section>
    </main>`;
  document.body.append(root);
  const pad = PAD.mount($("bpPad"), {
    canDraw: () => view?.phase === "create" && view.kind === "drawing" && !me()?.submitted,
    action: `<button type="button" class="bpsend" id="bpSendDraw">Weitergeben</button>`,
  });

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    view = null,
    snapAt = 0,
    snapServer = 0,
    raf = 0,
    stepKey = "",
    revision = 0, // Textänderungen; die Zeichnung zählt selbst (pad.revision)
    sentRev = 0,
    draftAt = 0,
    lastTick = -1,
    gal = null; // {chain, shown, auto, nextAt}
  const player = (id) => S.room?.players.find((p) => p.id === id) || S.room?.round?.roster?.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "Jemand";
  const colorOf = (id) => player(id)?.avatar?.figure?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);
  const me = () => view?.players?.[meId()];

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "telephone" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    view = null;
    stepKey = "";
    gal = null;
    resetPad();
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

  /* ---------- Server ---------- */
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
    view = packet.data;
    snapAt = performance.now();
    snapServer = packet.serverNow;
    const key = view.phase + "|" + view.step;
    if (key !== stepKey) {
      stepKey = key;
      enterStep();
    }
    paintWait();
  });

  // Die Kette: gerade Schritte schreiben, ungerade zeichnen
  const kindName = (step) => (step === 0 ? "Satz ausdenken" : step % 2 ? "Zeichnen" : "Beschreiben");
  function enterStep() {
    const v = view;
    $("bpWork").hidden = v.phase !== "create";
    $("bpGallery").hidden = v.phase !== "gallery";
    $("bpTrail").innerHTML = Array.from({ length: v.steps }, (_, i) => `<li class="${i < v.step || v.phase === "gallery" ? "done" : i === v.step ? "now" : ""}">${i % 2 ? ICON.pencil : "Aa"}</li>`).join("");
    if (v.phase === "gallery") {
      $("bpStepNo").textContent = "Aufdecken";
      $("bpStepName").textContent = "Was ist daraus geworden?";
      openGallery();
      SFX.ready?.();
      return;
    }
    $("bpStepNo").textContent = `Blatt ${v.step + 1}/${v.steps}`;
    $("bpStepName").textContent = kindName(v.step);
    resetPad();
    const draft = v.ownDraft;
    // Aufgabe: was beim Vorgänger herauskam
    const t = v.task;
    let task = "";
    if (v.step === 0) task = `<p class="bplead">Schreib einen Satz, der sich zeichnen lässt. Er wandert dann weiter.</p>`;
    else if (v.kind === "drawing")
      task = t?.value
        ? `<p class="bplead">Zeichne diesen Satz</p><blockquote class="bpcard">${esc(t.value)}</blockquote>`
        : `<p class="bplead">Hier kam kein Satz an. Zeichne etwas Lustiges, das andere beschreiben können.</p>`;
    else task = t?.value ? `<p class="bplead">Was ist auf dem Bild? Beschreib es in einem Satz.</p><canvas class="bpshow" id="bpShow" width="900" height="500" aria-label="Zeichnung zum Beschreiben"></canvas>` : `<p class="bplead">Hier kam keine Zeichnung an. Denk dir einen neuen Satz aus.</p>`;
    $("bpTask").innerHTML = task;
    if ($("bpShow")) PAD.paint($("bpShow"), t.value);
    $("bpWrite").hidden = v.kind !== "text";
    $("bpDraw").hidden = v.kind !== "drawing";
    $("bpWait").hidden = true;
    $("bpIdea").hidden = v.step !== 0;
    if (v.kind === "text") {
      $("bpText").value = typeof draft?.value === "string" ? draft.value : "";
      $("bpText").placeholder = v.step === 0 ? "z. B. " + STARTERS[Math.floor(Math.random() * STARTERS.length)] : "Auf dem Bild …";
      countText();
      if (!matchMedia("(pointer:coarse)").matches) setTimeout(() => $("bpText").focus({ preventScroll: true }), 60);
    } else {
      if (draft?.value?.strokes) pad.set(draft.value);
      setTimeout(pad.resize, 0);
    }
    if (v.step > 0) SFX.pick?.(v.step);
  }
  function paintWait() {
    const v = view,
      p = me();
    if (v.phase !== "create" || !p) return;
    const ids = Object.keys(v.players),
      done = ids.filter((id) => v.players[id].submitted).length;
    if (p.submitted) {
      $("bpWrite").hidden = $("bpDraw").hidden = true;
      $("bpTask").hidden = true;
      $("bpWait").hidden = false;
      const html = `<div class="bpenv">${ICON.check}</div><b>Weitergegeben</b><span>${done} von ${ids.length} fertig</span><div class="bpwho">${ids.map((id) => `<i class="${v.players[id].submitted ? "ok" : ""}" style="--c:${esc(colorOf(id))}" title="${esc(nameOf(id))}"></i>`).join("")}</div>`;
      if ($("bpWait").dataset.k !== html) {
        $("bpWait").innerHTML = html;
        $("bpWait").dataset.k = html;
      }
    } else $("bpTask").hidden = false;
  }

  /* ---------- Schreiben ---------- */
  function countText() {
    $("bpCount").textContent = `${$("bpText").value.length}/100`;
  }
  $("bpText").addEventListener("input", () => {
    countText();
    revision++;
  });
  $("bpText").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("bpWrite").requestSubmit();
    }
  });
  $("bpIdea").addEventListener("click", () => {
    $("bpText").value = STARTERS[Math.floor(Math.random() * STARTERS.length)];
    countText();
    revision++;
    $("bpText").focus();
  });
  $("bpWrite").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("bpText").value.trim();
    if (!text) {
      $("bpText").classList.remove("shake");
      void $("bpText").offsetWidth;
      $("bpText").classList.add("shake");
      return;
    }
    submit({ text });
  });
  function submit(payload) {
    if (!view || view.phase !== "create" || me()?.submitted) return;
    socket.emit("input", { roundId, action: "submit", step: view.step, ...payload });
    SFX.tap?.();
    navigator.vibrate?.(15);
  }
  // Entwurf regelmäßig sichern: läuft die Zeit ab, gilt er als Abgabe
  function saveDraft() {
    const rev = view?.kind === "drawing" ? pad.revision : revision;
    if (!view || view.phase !== "create" || me()?.submitted || rev === sentRev) return;
    // Große Bilder seltener sichern, kurz vor Schluss aber immer noch einmal
    const pause = view.until - logicalNow() < 1500 ? 400 : view.kind === "drawing" ? Math.max(1200, pad.count()) : 1200;
    if (performance.now() - draftAt < pause) return;
    draftAt = performance.now();
    sentRev = rev;
    const base = { roundId, action: "draft", step: view.step, revision: rev + view.step * 100000 };
    if (view.kind === "text") {
      const text = $("bpText").value.trim();
      if (text) socket.emit("input", { ...base, text });
    } else socket.emit("input", { ...base, drawing: pad.value() });
  }

  /* ---------- Zeichnen ---------- */
  function resetPad() {
    pad.reset();
    revision = sentRev = 0;
  }
  $("bpDraw").addEventListener("click", (e) => {
    if (!e.target.closest("#bpSendDraw")) return;
    if (!pad.count()) {
      S.toast("Erst etwas zeichnen.", true);
      return;
    }
    submit({ drawing: pad.value() });
  });

  /* ---------- Aufdecken ---------- */
  function openGallery() {
    const chains = view.gallery || [];
    // Eigene Kette zuerst? Nein: in Reihenfolge der Runde, jede Person bekommt ihren Moment
    gal = { chain: 0, shown: 0, auto: true, nextAt: performance.now() + 800, count: chains.length };
    paintTabs();
    paintChain();
  }
  function paintTabs() {
    const chains = view.gallery || [];
    $("bpTabs").innerHTML = chains
      .map((c, i) => `<button type="button" class="bptab${i === gal.chain ? " on" : ""}" data-i="${i}" style="--c:${esc(colorOf(c.owner))}"><i></i>${esc(nameOf(c.owner))}</button>`)
      .join("");
  }
  function paintChain() {
    const c = view.gallery[gal.chain];
    if (!c) return;
    const el = $("bpChain"),
      have = el.querySelectorAll(".bpentry").length;
    if (el.dataset.chain !== String(gal.chain)) {
      el.dataset.chain = gal.chain;
      el.innerHTML = `<h2>Blatt von ${esc(nameOf(c.owner))}</h2>`;
    }
    for (let i = el.querySelectorAll(".bpentry").length; i < Math.min(gal.shown, c.entries.length); i++) {
      const e = c.entries[i] || { missing: true, kind: i % 2 ? "drawing" : "text" },
        who = `<small style="--c:${esc(colorOf(e.author))}"><i></i>${esc(nameOf(e.author))} ${e.kind === "drawing" ? "zeichnete" : i ? "schrieb dazu" : "schrieb"}</small>`;
      const item = document.createElement("div");
      item.className = "bpentry " + e.kind;
      if (!e.value) item.innerHTML = `${who}<p class="bpgone">Hier blieb das Blatt leer.</p>`;
      else if (e.kind === "text") item.innerHTML = `${who}<blockquote>${esc(e.value)}</blockquote>`;
      else {
        item.innerHTML = `${who}<canvas width="900" height="500"></canvas>`;
        PAD.paint(item.querySelector("canvas"), e.value);
      }
      el.append(item);
      if (i > have - 1) SFX.pick?.(i);
      item.scrollIntoView?.({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    paintVote();
  }
  function paintVote() {
    const c = view.gallery[gal.chain],
      done = gal.shown >= c.entries.length;
    let html = "";
    if (c.owner === meId()) html = `<span>Das ist deine Geschichte.</span>`;
    else if (view.voted) html = `<span>${ICON.check} Stimme abgegeben</span>`;
    else if (done) html = `<button type="button" class="bpsend" id="bpVoteBtn">Lieblingsgeschichte</button>`;
    html += c.votes ? `<em>${c.votes} ${c.votes === 1 ? "Stimme" : "Stimmen"}</em>` : "";
    if ($("bpVote").dataset.k !== html) {
      $("bpVote").innerHTML = html;
      $("bpVote").dataset.k = html;
    }
  }
  $("bpTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    gal.chain = +b.dataset.i;
    gal.shown = view.gallery[gal.chain].entries.length; // von Hand gewählt: alles zeigen
    gal.auto = false;
    $("bpChain").dataset.chain = "";
    paintTabs();
    paintChain();
  });
  $("bpVote").addEventListener("click", (e) => {
    if (!e.target.closest("#bpVoteBtn")) return;
    socket.emit("input", { roundId, action: "vote", owner: view.gallery[gal.chain].owner });
    SFX.coin?.();
  });

  /* ---------- Schleife ---------- */
  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    if (!view) return;
    const left = Math.max(0, view.until - logicalNow()),
      sec = Math.ceil(left / 1000);
    if (sec !== lastTick) {
      lastTick = sec;
      $("bpTime").textContent = sec;
      root.classList.toggle("hurry", view.phase === "create" && sec <= 8 && !me()?.submitted);
      if (view.phase === "create" && sec <= 5 && sec > 0 && !me()?.submitted) SFX.count?.();
    }
    saveDraft();
    if (view.phase === "gallery" && gal) {
      const now = performance.now(),
        chain = view.gallery[gal.chain];
      if (gal.auto && chain && now >= gal.nextAt) {
        if (gal.shown < chain.entries.length) {
          gal.shown++;
          gal.nextAt = now + 1700;
          paintChain();
        } else if (gal.chain < view.gallery.length - 1) {
          gal.chain++;
          gal.shown = 0;
          gal.nextAt = now + 600;
          paintTabs();
          paintChain();
        } else gal.auto = false;
      } else if (now - (gal.voteAt || 0) > 400) {
        gal.voteAt = now;
        paintVote();
      }
    }
  }

  window.GiGPost = { state: () => ({ active, view, strokes: pad.count(), gal }) };
})();
