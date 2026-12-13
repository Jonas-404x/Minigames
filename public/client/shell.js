/* Spiel-Rahmen für alle Spiele: Menü-Knopf im Spiel, Podest mit Restzeit-Leiste
   und der weiche Übergang zurück in die Lobby. Die einzelnen Spiele zeichnen nur
   ihr Spielfeld; alles Gemeinsame passiert hier. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;

  /* ---------- Menü-Knopf und Verlassen ---------- */
  const menuBtn = document.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "gmenu";
  menuBtn.id = "gameMenu";
  menuBtn.setAttribute("aria-label", "Spielmenü");
  menuBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg><span>Menü</span>`;
  document.body.append(menuBtn);

  const inGame = () => document.body.classList.contains("in-game");
  // Leistungsmodus: weniger Landschaft und Pixel für schwache Geräte, gilt für alle Spiele.
  S.perf = () => localStorage.getItem("gig-perf") === "on";
  S.setPerf = (on) => {
    localStorage.setItem("gig-perf", on ? "on" : "off");
    S.emit("perf", on);
  };

  function leaveText() {
    const room = S.room;
    if (!room?.round) return "Du gehst zurück ins Hauptmenü.";
    if (room.phase === "results") return "Du gehst zurück ins Hauptmenü und verlässt die Lobby.";
    if (room.round.practice) return "Das Training endet und du verlässt die Lobby.";
    const inRound = room.round.roster?.length ?? room.players.length;
    if (inRound <= 2) return "Ihr seid nur zu zweit: Die Runde endet dann auch für die andere Person.";
    return "Die anderen spielen ohne dich weiter. Du verlässt die Lobby.";
  }
  function openMenu() {
    if (S.dialogOpen()) return;
    const wrap = S.openDialog(
      "game-menu",
      "gm",
      `<div class="box panel"><h2>Menü</h2><p class="sub">${esc(leaveText())}</p>
        <button type="button" class="perfrow" data-perf aria-pressed="${S.perf()}"><span><b>Leistungsmodus</b><small>Weniger Landschaft, läuft flüssiger auf schwachen Geräten.</small></span><span class="tog"><i></i></span></button>
        <div class="row2"><button class="btn quiet" type="button" data-close autofocus>Weiterspielen</button><button class="btn" type="button" data-leave>Zum Hauptmenü</button></div></div>`,
    );
    wrap.querySelector("[data-leave]").addEventListener("click", leave);
    const perf = wrap.querySelector("[data-perf]");
    perf.addEventListener("click", () => {
      const on = !S.perf();
      perf.setAttribute("aria-pressed", String(on));
      S.setPerf(on);
      S.toast(on ? "Leistungsmodus an" : "Leistungsmodus aus");
    });
  }
  async function leave() {
    S.closeDialog(true);
    const r = await S.rpc("lobby", { action: "leave" });
    if (!r.ok) return S.toast(r.error || "Verlassen hat nicht geklappt.", true);
    hideResults(true);
    S.room = null;
    S.emit("left");
  }
  menuBtn.addEventListener("click", openMenu);
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !inGame() || S.dialogOpen()) return;
    e.preventDefault();
    openMenu();
  });
  S.leaveGame = leave;

  /* ---------- Podest mit Restzeit ---------- */
  const layer = document.createElement("div");
  layer.className = "reslayer";
  layer.id = "results";
  layer.hidden = true;
  document.body.append(layer);
  let shownKey = "",
    hideTimer = 0;

  function paintResults(room) {
    const res = room.lastResult;
    if (!res) return;
    const key = res.roundId || res.endedAt || JSON.stringify(res.rows?.map((r) => r.id));
    if (key === shownKey && !layer.hidden) return;
    shownKey = key;
    clearTimeout(hideTimer);
    const me = S.socket.id;
    const rows = (res.rows || []).slice().sort((a, b) => a.rank - b.rank);
    const podium = [rows[1], rows[0], rows[2]].filter(Boolean);
    const heights = { 1: 120, 2: 86, 3: 62 };
    // Im Training gegen Bots stehen nur Menschen in der Liste. Den echten Platz liefert dann das Detail ("Platz 2 von 3 · …").
    const real = (p) => Number(/^Platz (\d+) von/.exec(p?.detail || "")?.[1]) || p?.rank;
    const solo = rows.length === 1 && real(rows[0]) > 1;
    const won = rows[0]?.id === me && !solo;
    // Restzeit aus der Server-Antwort: returnAt und serverNow kommen aus derselben Uhr.
    const left = Math.max(0, (room.returnAt ?? 0) - (room.serverNow ?? 0));
    const secs = Math.ceil(left / 1000);
    const title = S.gameById?.(res.game)?.name || "";
    layer.innerHTML = `<div class="in">
      <p class="eyebrow">${esc(title)}</p>
      <h2>${won ? "Du gewinnst!" : solo ? (rows[0].id === me ? "Du wirst " : esc(rows[0].name) + " wird ") + real(rows[0]) + "." : esc(rows[0]?.name || "") + " gewinnt"}</h2>
      <div class="podium">${podium
        .map((p, i) => `<div class="pl" style="animation-delay:${[0.15, 0, 0.3][i]}s">${FIG.svg(p.avatar?.figure, 54)}<b>${esc(p.name)}</b><div class="blk" style="height:${heights[solo ? real(p) : p.rank] || 50}px">${solo ? real(p) : p.rank}</div></div>`)
        .join("")}</div>
      <div class="rows">${rows.map((p) => `<div class="${p.id === me ? "me" : ""}"><span class="r">${solo ? real(p) : p.rank}.</span><b>${esc(p.name)}</b><span class="d">${esc(p.detail || "")}</span></div>`).join("")}</div>
      <p class="note">${res.practice ? "Training: keine Coins. Für Coins braucht ihr mindestens zwei Leute." : "Coins gibt es, wenn du angemeldet bist."}</p>
      <div class="back" role="timer" aria-live="off"><div class="bar"><i></i></div><span>Zurück in die Lobby in <b>${secs}</b> s</span></div>
    </div>`;
    layer.hidden = false;
    layer.classList.remove("out");
    requestAnimationFrame(() => layer.classList.add("on"));
    const fill = layer.querySelector(".bar i"),
      num = layer.querySelector(".back b");
    fill.style.transitionDuration = left + "ms";
    requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.transform = "scaleX(0)")));
    const until = performance.now() + left;
    const tick = () => {
      if (layer.hidden || shownKey !== key) return;
      const s = Math.max(0, Math.ceil((until - performance.now()) / 1000));
      num.textContent = s;
      if (s > 0) setTimeout(tick, 200);
    };
    tick();
    if (won) SFX.win();
  }
  function hideResults(instant) {
    if (layer.hidden) return;
    clearTimeout(hideTimer);
    if (instant) {
      layer.hidden = true;
      layer.classList.remove("on", "out");
      return;
    }
    layer.classList.add("out");
    hideTimer = setTimeout(() => {
      layer.hidden = true;
      layer.classList.remove("on", "out");
    }, 520);
  }

  /* ---------- Übergang Spiel → Lobby ---------- */
  let lastPhase = null;
  S.on("room", (room) => {
    const phase = room?.phase || null;
    if (phase === "results") paintResults(room);
    else if (lastPhase === "results" && phase === "lobby") {
      // Lobby kommt sanft von unten, das Podest blendet darüber aus.
      document.body.classList.add("back-in");
      setTimeout(() => document.body.classList.remove("back-in"), 900);
      SFX.enter();
      hideResults(false);
    } else if (phase !== "results") hideResults(true);
    lastPhase = phase;
  });
  S.on("left", () => {
    lastPhase = null;
    hideResults(true);
  });

  /* ---------- Countdown vor jeder Runde ----------
     Der Server wartet nach dem Start drei Sekunden. Ohne Anzeige wirkt das Spiel in dieser
     Zeit kaputt. Kuppelkrawall und Grand Prix zeigen ihren eigenen Countdown. */
  const OWN_COUNTDOWN = new Set(["arena", "race"]);
  const cd = document.createElement("div");
  cd.className = "cdown";
  cd.setAttribute("aria-live", "assertive");
  cd.hidden = true;
  document.body.append(cd);
  let cdRound = null,
    cdShown = null,
    cdTimer = 0;
  function cdTick() {
    const room = S.room,
      r = room?.round;
    if (!r || r.id !== cdRound || !["countdown", "playing"].includes(room.phase)) return cdHide();
    const left = Math.ceil((r.startsAt - S.serverNow()) / 1000);
    if (left > 0) {
      if (left !== cdShown && left <= 5) {
        cdShown = left;
        const g = S.gameById?.(r.game);
        cd.innerHTML = `<div><small>${esc(g?.name || "")}</small><b>${left}</b>${g?.controls ? `<span>${esc(g.controls)}</span>` : ""}</div>`;
        cd.hidden = false;
        cd.classList.remove("go");
        SFX.count?.(false);
      }
      cdTimer = setTimeout(cdTick, 60);
    } else if (cdShown !== "go") {
      cdShown = "go";
      cd.innerHTML = "<div><b>Los!</b></div>";
      cd.classList.add("go");
      SFX.go?.();
      cdTimer = setTimeout(cdHide, 650);
    }
  }
  function cdHide() {
    clearTimeout(cdTimer);
    cd.hidden = true;
  }
  S.on("room", (room) => {
    const r = room?.round;
    if (room?.phase !== "countdown" || !r || OWN_COUNTDOWN.has(r.game) || r.id === cdRound) return;
    cdRound = r.id;
    cdShown = null;
    clearTimeout(cdTimer);
    cdTick();
  });
  S.on("left", cdHide);
})();
