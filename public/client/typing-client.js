/* Tastenfieber: Alle tippen denselben Text. Jedes richtige Wort schiebt die eigene Figur
   über die Laufbahn; im Text zeigen farbige Marken, wo die anderen gerade tippen. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, rpc, socket } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    meId = () => socket.id;

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "game typing";
  root.id = "typing";
  root.setAttribute("aria-label", "Tastenfieber");
  root.innerHTML = `
    <header class="thud">
      <div class="tstat"><b id="tWpm">0</b><small>Wörter/Min</small></div>
      <div class="ttime" aria-hidden="true"><i id="tTime"></i></div>
      <div class="tstat r"><b id="tCount">0/0</b><small>Wörter</small></div>
    </header>
    <ol class="tlanes" id="tLanes"></ol>
    <div class="tpaper"><div class="tscroll" id="tPaper"><p class="ttext" id="tText" aria-live="off"></p></div></div>
    <label class="tinput" id="tBox">
      <span class="sr">Tippen</span>
      <input id="tIn" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" inputmode="text">
      <span class="tdone" id="tDone" hidden>Ziel erreicht</span>
    </label>
    <p class="thint" id="tHint">Tippe das markierte Wort, Leertaste schickt es ab. Groß und klein zählt.</p>`;
  document.body.append(root);
  const input = $("tIn");

  /* ---------- Zustand ---------- */
  let active = false,
    roundId = null,
    words = [],
    view = null,
    index = 0, // eigener Stand, sofort weitergeschaltet
    spans = [],
    snapAt = 0,
    snapServer = 0,
    startAt = 0,
    lanesKey = "",
    raf = 0,
    mistakes = 0,
    lastPaint = -1;
  const player = (id) => S.room?.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name || "?";
  const figOf = (id) => player(id)?.avatar?.figure;
  const colorOf = (id) => figOf(id)?.top || FIG.DEFAULT.top;
  const logicalNow = () => snapServer + (performance.now() - snapAt);

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "typing" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
    if (active) {
      const playing = room.phase === "playing";
      input.disabled = !playing || index >= words.length;
      if (playing && !S.dialogOpen() && document.activeElement !== input && index < words.length) input.focus({ preventScroll: true });
    }
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    words = room.round.meta?.words || [];
    startAt = room.round.startsAt;
    snapServer = room.serverNow || startAt;
    snapAt = performance.now();
    view = null;
    index = 0;
    mistakes = 0;
    queue.length = 0;
    lastOk = performance.now();
    lanesKey = "";
    lastPaint = -1;
    input.value = "";
    input.disabled = true;
    root.classList.add("on");
    root.classList.remove("finished");
    document.body.classList.add("in-game");
    $("tDone").hidden = true;
    $("tHint").hidden = false;
    $("tText").innerHTML = words.map((w, i) => `<span class="w" data-i="${i}">${esc(w)}</span>`).join(" ");
    spans = [...$("tText").querySelectorAll(".w")];
    paintText();
    paintLanes();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    active = false;
    roundId = null;
    root.classList.remove("on");
    input.blur();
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
    const mine = view.players[meId()];
    // Der Server ist maßgeblich, aber nur vorwärts: der eigene Stand ist oft schon weiter
    if (mine && mine.index > index) {
      index = mine.index;
      paintText();
    }
    paintLanes();
  });

  /* ---------- Tippen ---------- */
  function current() {
    return words[index] || "";
  }
  async function submit(typed) {
    typed = typed.normalize("NFC");
    const word = current();
    if (!word || !typed) return;
    if (typed !== word) {
      mistakes++;
      SFX.err();
      $("tBox").classList.remove("shake");
      void $("tBox").offsetWidth;
      $("tBox").classList.add("shake");
      rpc("input", { roundId, word: typed });
      return;
    }
    const at = index;
    index++;
    input.value = "";
    $("tHint").hidden = true;
    SFX.type(at);
    if (index >= words.length) finish();
    paintText();
    paintLanes();
    queue.push(word);
    pump();
  }
  // Der Server nimmt pro Wort erst nach Länge × 30 ms das nächste an (gegen Skripte).
  // Wer schneller tippt, wird hier kurz gepuffert statt abgelehnt.
  const queue = [];
  let sending = false,
    lastOk = 0;
  async function pump() {
    if (sending) return;
    sending = true;
    const round = roundId;
    let tries = 0;
    while (queue.length && active && roundId === round && tries < 40) {
      const word = queue[0],
        wait = lastOk + word.length * 30 + 25 - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const r = await rpc("input", { roundId: round, word });
      if (r?.ok) {
        lastOk = performance.now();
        queue.shift();
      } else if (typeof r?.index === "number" && words[r.index] === word) {
        tries++;
        await new Promise((res) => setTimeout(res, 120)); // noch zu früh, gleich nochmal
      } else break; // Runde vorbei oder Stand passt nicht mehr
    }
    sending = false;
  }
  function finish() {
    input.disabled = true;
    root.classList.add("finished");
    $("tDone").hidden = false;
    SFX.win();
  }
  input.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      submit(input.value.trim());
    }
  });
  input.addEventListener("input", () => {
    // Handy-Tastaturen schicken die Leertaste oft nur als Text: dort abtrennen
    let v = input.value.normalize("NFC");
    if (/\s/.test(v)) {
      // Alle fertigen Wörter abschicken; beim ersten falschen anhalten, der Rest bleibt stehen
      const parts = v.split(/\s+/),
        rest = parts.pop();
      for (let k = 0; k < parts.length; k++) {
        if (!parts[k]) continue;
        if (parts[k] !== current()) {
          input.value = parts.slice(k).join(" ");
          submit(parts[k]);
          paintText();
          return;
        }
        submit(parts[k]);
      }
      input.value = rest;
      paintText();
      return;
    }
    // Letztes Wort braucht keine Leertaste
    if (index === words.length - 1 && v === current()) submit(v);
    $("tHint").hidden = index > 0 || v.length > 0;
    paintText();
  });
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    if (!input.disabled) setTimeout(() => input.focus({ preventScroll: true }));
  });

  /* ---------- Anzeige ---------- */
  function paintText() {
    const typed = input.value;
    spans.forEach((s, i) => {
      s.className = "w" + (i < index ? " done" : i === index ? " cur" : "");
    });
    const cur = spans[index];
    if (cur) {
      const word = words[index];
      let ok = 0;
      while (ok < typed.length && typed[ok] === word[ok]) ok++;
      const bad = typed.length > ok;
      cur.innerHTML =
        `<span class="ok">${esc(word.slice(0, ok))}</span>` +
        (bad ? `<span class="bad">${esc(word.slice(ok, typed.length) || " ")}</span>` : "") +
        `<span class="caret"></span>` +
        esc(word.slice(Math.max(ok, typed.length)));
      cur.classList.toggle("wrong", bad);
      if (lastPaint !== index) {
        lastPaint = index;
        // Mitscrollen, damit die aktuelle Zeile sichtbar bleibt
        const paper = $("tPaper"),
          top = cur.offsetTop - paper.clientHeight / 2 + 20;
        paper.scrollTo({ top: Math.max(0, top), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    }
    // Wo die anderen gerade sind
    spans.forEach((s) => s.removeAttribute("data-mark") || s.style.removeProperty("--mc"));
    if (view)
      for (const [id, p] of Object.entries(view.players)) {
        if (id === meId() || !spans[p.index]) continue;
        spans[p.index].setAttribute("data-mark", nameOf(id));
        spans[p.index].style.setProperty("--mc", colorOf(id));
      }
    $("tCount").textContent = `${index}/${words.length}`;
  }
  function paintLanes() {
    const ids = view ? Object.keys(view.players) : (S.room?.round?.roster || []).map((p) => p.id);
    const key = ids.map((id) => id + (id === meId() ? index : view?.players[id]?.index || 0)).join();
    if (key === lanesKey) return;
    const first = !lanesKey;
    lanesKey = key;
    if (first || $("tLanes").children.length !== ids.length)
      $("tLanes").innerHTML = ids
        .map(
          (id) =>
            `<li class="${id === meId() ? "me" : ""}" data-id="${esc(id)}" style="--c:${esc(colorOf(id))}"><b>${esc(nameOf(id))}</b><span class="track"><i class="trail"></i><span class="runner">${FIG.svg(figOf(id), 30, { noBase: true })}</span><span class="flag" aria-hidden="true"></span></span><em></em></li>`,
        )
        .join("");
    for (const li of $("tLanes").children) {
      const id = li.dataset.id,
        n = id === meId() ? index : view?.players[id]?.index || 0,
        k = words.length ? n / words.length : 0;
      li.style.setProperty("--k", k);
      li.querySelector("em").textContent = n;
      li.classList.toggle("won", n >= words.length && words.length > 0);
    }
    if (view) paintText();
  }
  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const room = S.room;
    if (!room?.round) return;
    const now = logicalNow(),
      total = room.round.endsAt - room.round.startsAt;
    $("tTime").style.transform = `scaleX(${clamp((room.round.endsAt - now) / total, 0, 1)})`;
    const mins = Math.max(1 / 60, (Math.min(now, room.round.endsAt) - startAt) / 60000);
    const chars = words.slice(0, index).join(" ").length;
    $("tWpm").textContent = now > startAt ? Math.round(chars / 5 / mins) : 0;
  }

  window.GiGTyping = { state: () => ({ active, words, index, view, mistakes }) };
})();
