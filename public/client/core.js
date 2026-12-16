/* Kern des neuen Clients: Verbindung, Zustand, Meldungen, Symbole, Spieleliste. */
(function () {
  "use strict";
  const socket = io({ reconnection: true });
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const ICON = {
    play: `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`,
    link: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/></svg>`,
    bot: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="4" y="8" width="16" height="11" rx="4"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
    minus: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg>`,
    check: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    pencil: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg>`,
    crown: `<svg viewBox="0 0 24 24" width="15" height="15"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/></svg>`,
    door: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></svg>`,
    x: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
    bag: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
    speaker: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/></svg>`,
  };
  const LOGO = `<svg aria-hidden="true" viewBox="0 0 28 28"><rect width="28" height="28" rx="8" fill="#e8662c"/><circle cx="10.5" cy="8.6" r="3.7" fill="#fff8ec"/><path d="M4.8 22.2c0-5.4 2.4-8.4 5.7-9.5 3.3 1.1 5.7 4.1 5.7 9.5z" fill="#fff8ec"/><circle cx="18" cy="11" r="3.4" fill="#2b1f17" stroke="#e8662c" stroke-width="1.3"/><path d="M12.6 22.2c0-4.7 2.3-7.4 5.4-8.4 3.1 1 5.4 3.7 5.4 8.4z" fill="#2b1f17" stroke="#e8662c" stroke-width="1.3" stroke-linejoin="round"/><rect x="4" y="21.4" width="20" height="2.6" rx="1.3" fill="#2b1f17"/></svg>`;
  function paintIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((el) => {
      if (el.dataset.painted) return;
      el.dataset.painted = "1";
      el.innerHTML = ICON[el.dataset.icon] || "";
    });
  }

  // Die Spiele des Spieleabends. Server-ids bleiben, Namen sind neu.
  const GAMES = [
    { id: "arena", art: "arena", name: "Kuppelkrawall", h: "ochre", tag: "2–8 · Action", short: "Murmeln schießen, ausweichen, schubsen. Der Rand bricht ein, nach jeder Runde gibt es einen neuen Trick.",
      how: [["Ziel", "Schubs die anderen vom Brett, bevor der Rand einbricht."], ["Nach jeder Runde", "Wähl einen neuen Trick. Wer hinten liegt, bekommt einen Rettungsring."], ["Finale", "Runde 7 zählt doppelt. Alles ist noch drin."]],
      minutes: "ca. 8 Min", controls: "WASD + Maus", ready: true, news: "Komplett neues Spiel, auch mit Bots" },
    { id: "sizeup", art: "size", name: "Size it up", h: "plum", tag: "2–8 · Schätzen", short: "Zieh einen Gegenstand auf die Größe, die du schätzt. Fünf neue Paare jeden Tag.",
      how: [["Schätzen", "Zieh den zweiten Gegenstand so groß, wie er neben dem ersten wirklich wäre."], ["Abgeben", "Alle schätzen verdeckt. Je näher dran, desto mehr Punkte, bis 100 pro Paar."], ["Auflösen", "Er wächst auf die echte Größe, eure Schätzungen erscheinen als Umrisse."]],
      minutes: "ca. 3 Min", controls: "Ziehen oder Pfeiltasten", ready: true, news: "Neue Bühne mit Umrissen aller Schätzungen" },
    { id: "dub", art: "dub", name: "Dub Duell", h: "orange", tag: "2–8 · Mikro", short: "Hört einen Meme-Clip und sprecht ihn nach. Gewertet werden Betonung, Tonhöhe und Timing.",
      how: [["Hören", "Ein kurzer Clip läuft. Merk dir Betonung und Tempo."], ["Nachsprechen", "Nimm deine Version auf. Hohe oder tiefe Stimme ist egal, es zählt der Verlauf."], ["Vergleich", "Alle Versionen laufen nacheinander. Ab vier Leuten wählt ihr zusätzlich einen Liebling."]],
      minutes: "ca. 2 Min pro Clip", controls: "Mikrofon", ready: true, news: "Fair für hohe Stimmen, Ergebnis mit Tonspur-Vergleich" },
    { id: "draw", art: "draw", name: "Malheur", h: "teal", tag: "3–8 · Zeichnen", short: "Einer zeichnet einen Begriff, alle anderen raten. Wer früh richtig liegt, holt mehr Punkte.", how: [["Zeichnen", "Wer dran ist, wählt aus drei Begriffen und malt ihn. Keine Buchstaben malen."], ["Raten", "Alle anderen tippen ihren Tipp ins Feld. Je früher richtig, desto mehr Punkte."], ["Hinweise", "Nach der halben Zeit erscheint ein Buchstabe, nach drei Vierteln noch einer."]],
      minutes: "1 Min pro Person", controls: "Maus oder Finger, Tastatur", ready: true, news: "Drei Begriffe zur Wahl, Buchstaben-Hinweise" },
    { id: "race", art: "race", name: "Grand Prix", h: "brick", tag: "2–8 · 3D-Rennen", short: "Seifenkisten-Rennen in 3D auf drei Strecken. Driften lädt Boost, Abkürzungen sind riskant.",
      how: [["Ziel", "Als Erstes nach allen Runden durchs Ziel."], ["Drift", "Leertaste in der Kurve halten lädt Boost. Blau ist gut, Orange besser."], ["Strecke", "Orange Felder schieben an, Windschatten zieht dich ran."]],
      minutes: "ca. 5 Min", controls: "WASD + Leertaste", ready: true, news: "Windschatten, Boost-Felder, Bots" },
    { id: "telephone", art: "relay", name: "Bildpost", h: "plum", tag: "3–8 · Kreativ", short: "Ein Satz wird zur Zeichnung, die Zeichnung wieder zum Satz. Am Ende seht ihr, was daraus wurde.", how: [["Schreiben", "Alle denken sich einen Satz aus. Dann wandert jedes Blatt eine Person weiter."], ["Zeichnen und Raten", "Bekommst du einen Satz, zeichnest du ihn. Bekommst du ein Bild, beschreibst du es."], ["Aufdecken", "Zum Schluss seht ihr jede Kette Stück für Stück und wählt eure Lieblingsgeschichte."]],
      minutes: "3–6 Min", controls: "Tastatur, Maus oder Finger", ready: true, news: "Schritt-für-Schritt-Aufdeckung, Abstimmung" },
    { id: "faker", art: "faker", name: "Falschmaler", h: "ochre", tag: "3–8 · Bluffen", short: "Alle zeichnen denselben Begriff, nur eine Person kennt bloß die Kategorie. Findet sie.",
      how: [["Zeichnen", "Alle zeichnen den Begriff. Der Falschmaler kennt nur die Kategorie und muss mitmalen."], ["Besprechen", "Alle Bilder liegen nebeneinander. Redet kurz: wer hat nur geraten?"], ["Abstimmen", "Tippt auf das verdächtige Bild. Entkommt der Falschmaler, holt er die meisten Punkte."]],
      minutes: "ca. 3 Min", controls: "Maus oder Finger", ready: true, news: "Neu im Spieleabend" },
    { id: "golf", art: "golf", name: "Puttpanik", h: "blue", tag: "2–8 · Minigolf", short: "Sechs Bahnen mit Sand, Wasser und Banden. Alle schlagen gleichzeitig.",
      how: [["Zielen", "Irgendwo aufs Feld tippen und zurückziehen. Je weiter, desto fester."], ["Schlagen", "Loslassen schlägt. Die Vorschau zeigt den Weg bis zur ersten Bande."], ["Scorecard", "Sechs Bahnen, wenigste Schläge gewinnen. Wasser kostet einen Strafschlag."]],
      minutes: "3–4 Min", controls: "Ziehen oder Pfeiltasten", ready: true, news: "Alle spielen gleichzeitig, eigene Scorecard" },
    { id: "typing", art: "typing", name: "Tastenfieber", h: "brick", tag: "2–8 · Tippen", short: "Alle tippen denselben Text um die Wette.",
      how: [["Tippen", "Alle bekommen dieselbe kurze Geschichte. Tippe das markierte Wort."], ["Abschicken", "Leertaste schickt das Wort ab. Groß und klein zählt, Satzzeichen auch."], ["Rennen", "Jedes Wort schiebt deine Figur nach vorn. Wer zuerst durch ist, beendet die Runde."]],
      minutes: "45 Sek", controls: "Tastatur", ready: true, news: "Eure Figuren rennen mit jedem Wort mit" },
    { id: "stack", art: "stack", name: "Wackelturm", h: "teal", tag: "2–8 · Timing", short: "Wandernde Blöcke stapeln. Was übersteht, wird abgeschnitten.",
      how: [["Setzen", "Der Block pendelt. Tippen, Klick oder Leertaste setzt ihn ab."], ["Schneiden", "Was übersteht, fällt ab. Genau drauf bringt Breite zurück."], ["Wind", "Ein perfekter Treffer schickt den anderen Wind: ihr nächster Block pendelt schneller."]],
      minutes: "45 Sek", controls: "Tippen oder Leertaste", ready: true, news: "Perfekte Treffer schicken den anderen Wind" },
    { id: "runner", art: "gap", name: "Kantensprung", h: "orange", tag: "2–8 · Timing", short: "Springen, doppelt springen, ducken. Timing schlägt Dauertippen.",
      how: [["Laufen", "Du rennst von allein über die Dächer. Alle laufen dieselbe Strecke."], ["Springen", "Über Lücken und Rohre springen, in der Luft geht ein zweiter Sprung."], ["Ducken", "Unter Wäscheleinen ducken. Drei Leben, danach bist du raus."]],
      minutes: "1 Min", controls: "Leertaste und ↓", ready: true, news: "Die anderen laufen als Geister mit" },
  ];
  const gameById = (id) => GAMES.find((g) => g.id === id);

  // Meldungen unten in der Mitte
  function toast(message, bad = false) {
    if (!message) return;
    const box = $("toasts"),
      t = document.createElement("div");
    t.className = "toast" + (bad ? " bad" : "");
    t.setAttribute("role", bad ? "alert" : "status");
    t.innerHTML = (bad ? "" : ICON.check) + `<span>${esc(message)}</span>`;
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    if (bad) window.GiGSfx?.err();
    setTimeout(() => {
      t.classList.add("out");
      setTimeout(() => t.remove(), 240);
    }, bad ? 4200 : 2200);
  }

  // Socket-Aufruf mit Antwort; Fehler kommen als {ok:false,error}
  function rpc(event, data, timeout = 6000) {
    return new Promise((resolve) => {
      if (!socket.connected) return resolve({ ok: false, error: "Keine Verbindung zum Server." });
      socket.timeout(timeout).emit(event, data, (err, result) =>
        resolve(err ? { ok: false, error: "Der Server antwortet gerade nicht." } : result || { ok: false }),
      );
    });
  }

  // Uhr: Abstand zur Serverzeit, aus mehreren Messungen die schnellste
  const clock = { offset: 0, rtt: 80, samples: [] };
  function syncClock() {
    if (!socket.connected) return;
    const sent = performance.now();
    socket.timeout(2500).emit("clock", {}, (err, value) => {
      if (err || !value || !Number.isFinite(value.now)) return;
      const rtt = performance.now() - sent;
      clock.samples.push({ rtt, offset: value.now + rtt / 2 - Date.now() });
      if (clock.samples.length > 6) clock.samples.shift();
      const best = clock.samples.reduce((a, b) => (a.rtt < b.rtt ? a : b));
      clock.offset = best.offset;
      clock.rtt = best.rtt;
      socket.emit("ping:report", { ms: Math.round(rtt) });
    });
  }
  setInterval(syncClock, 4000);
  const serverNow = () => Date.now() + clock.offset;

  const S = {
    socket, rpc, toast, esc, $, ICON, LOGO, paintIcons, GAMES, gameById, clock, serverNow,
    room: null,
    catalog: [],
    me: () => S.room?.players.find((p) => p.id === socket.id) || null,
    isHost: () => !!S.room && S.room.hostId === socket.id,
    maintenance: {},
    on(evt, fn) {
      (S.handlers[evt] ||= []).push(fn);
    },
    emit(evt, ...a) {
      (S.handlers[evt] || []).forEach((fn) => {
        try {
          fn(...a);
        } catch (e) {
          console.error(e);
        }
      });
    },
    handlers: {},
  };

  socket.on("connect", () => {
    $("net").hidden = true;
    syncClock();
    setTimeout(syncClock, 600);
    S.emit("connect");
  });
  socket.on("disconnect", () => {
    $("net").hidden = false;
    S.emit("disconnect");
  });
  socket.on("connect_error", () => ($("net").hidden = false));
  socket.on("notice", (m) => toast(typeof m === "string" ? m : m?.message));
  socket.on("catalog", (items) => {
    S.catalog = Array.isArray(items) ? items : [];
    S.emit("catalog");
  });
  socket.on("room", (room) => {
    const before = S.room;
    S.room = room;
    S.emit("room", room, before);
  });
  // Fertige Zeichnungen kommen einmal einzeln; der Spielstand verweist nur darauf (drawingRef)
  const drawings = { roundId: null, map: new Map() };
  socket.on("drawing", (d) => {
    if (d.roundId !== drawings.roundId) {
      drawings.roundId = d.roundId;
      drawings.map.clear();
    }
    drawings.map.set(d.id, d.drawing);
  });
  function fillDrawings(v) {
    if (!v || typeof v !== "object") return v;
    if (v.drawingRef) return drawings.map.get(v.drawingRef) || null;
    for (const k in v) if (v[k] && typeof v[k] === "object") v[k] = fillDrawings(v[k]);
    return v;
  }
  socket.on("state", (packet) => {
    const game = S.room?.round?.game;
    if (game === "telephone" || game === "faker") fillDrawings(packet.data);
    S.emit("state", packet);
  });
  socket.on("resume:failed", (r) => {
    S.room = null;
    S.emit("left");
    toast(r?.error || "Die vorherige Lobby gibt es nicht mehr.", true);
  });
  socket.on("lobby:kicked", () => {
    S.room = null;
    S.emit("left");
    toast("Der Host hat dich aus der Lobby entfernt. Ein neuer Beitritt braucht seine Zustimmung.", true);
  });
  socket.on("lobby:decision", (r) =>
    toast(r?.allowed ? "Der Host hat dich zugelassen. Du kannst jetzt beitreten." : "Der Host hat den Beitritt für diese Lobby gesperrt.", !r?.allowed),
  );
  socket.on("games:maintenance", (m) => {
    S.maintenance = m || {};
    S.emit("maintenance");
  });
  socket.on("account:banned", (p) => {
    S.room = null;
    S.emit("left");
    toast("Dein Konto wurde gesperrt: " + (p?.reason || "ohne Angabe"), true);
  });
  fetch("/api/game-status")
    .then((r) => r.json())
    .then((r) => {
      S.maintenance = r.maintenance || {};
      S.emit("maintenance");
    })
    .catch(() => {});

  document.querySelectorAll("[data-logo]").forEach((a) => (a.innerHTML = LOGO + "<span>GiG <small>Games</small></span>"));
  window.GiG.client = S;
})();
