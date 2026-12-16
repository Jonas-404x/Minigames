/* Hauptmenü, Lobby und Figuren-Editor. */
(function () {
  "use strict";
  const S = window.GiG.client,
    G = window.GiG,
    A = S.account,
    { $, esc, toast, rpc, socket, ICON, GAMES, gameById } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure,
    ART = window.GiGArt;
  const HUE = (h) => `--h:var(--${h});--hd:var(--${h}-d)`;
  const MAX = 8;
  const playable = (id) => !!gameById(id)?.ready && !S.maintenance?.[id];

  /* ---------- Hauptmenü ---------- */
  const nameInput = $("name");
  try {
    nameInput.value = localStorage.getItem("gig-name") || "";
  } catch {}
  nameInput.addEventListener("input", () => {
    $("joinError").hidden = true;
    try {
      localStorage.setItem("gig-name", nameInput.value);
    } catch {}
  });
  const boxes = [];
  for (let i = 0; i < 6; i++) {
    const b = document.createElement("input");
    b.autocomplete = "off";
    b.inputMode = "text";
    b.autocapitalize = "characters";
    b.spellcheck = false;
    b.setAttribute("aria-label", "Zeichen " + (i + 1));
    $("codeBoxes").append(b);
    boxes.push(b);
  }
  const codeValue = () => boxes.map((b) => b.value).join("");
  const clean = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  function setCode(text, focusEnd) {
    const chars = clean(text).slice(0, 6).split("");
    boxes.forEach((b, i) => (b.value = chars[i] || ""));
    $("joinBtn").disabled = codeValue().length !== 6;
    if (focusEnd) boxes[Math.min(chars.length, 5)].focus();
  }
  boxes.forEach((b, i) => {
    b.addEventListener("input", (e) => {
      // Getippt in ein volles Feld: nur das neue Zeichen zählt, egal wo der Cursor stand.
      const typed = e.inputType === "insertText" ? clean(e.data) : "";
      const v = typed.length === 1 ? typed : clean(b.value);
      if (v.length > 1) return setCode(codeValue().slice(0, i) + v, true);
      b.value = v;
      if (v) {
        SFX.type(i);
        boxes[i + 1]?.focus();
      }
      $("joinBtn").disabled = codeValue().length !== 6;
      $("joinError").hidden = true;
    });
    b.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !b.value && i > 0) {
        boxes[i - 1].value = "";
        boxes[i - 1].focus();
        $("joinBtn").disabled = true;
        e.preventDefault();
      } else if (e.key === "ArrowLeft" && i > 0) boxes[i - 1].focus();
      else if (e.key === "ArrowRight" && i < 5) boxes[i + 1].focus();
    });
    b.addEventListener("paste", (e) => {
      e.preventDefault();
      setCode((e.clipboardData || window.clipboardData).getData("text"), true);
    });
    b.addEventListener("focus", () => b.select());
  });
  const shared = new URLSearchParams(location.search).get("room");
  if (shared) setCode(shared);

  function formError(msg) {
    const e = $("joinError");
    e.textContent = msg;
    e.hidden = false;
    const form = $("joinForm");
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    SFX.err();
  }
  function lobbyName() {
    if (A.profile) return A.profile.username;
    const n = nameInput.value.trim();
    if (!n) {
      nameInput.focus();
      formError("Bitte zuerst einen Namen eingeben.");
      return null;
    }
    return n;
  }
  let joining = false;
  async function enterLobby(action) {
    if (joining) return;
    if (A.cached) {
      // Anmeldung wird noch geprüft: kurz warten, sonst wäre man als Gast drin
      joining = true;
      const wait = action === "join" ? $("joinBtn") : $("create");
      wait.classList.add("busy");
      await Promise.race([A.ready, new Promise((r) => setTimeout(r, 8000))]);
      wait.classList.remove("busy");
      joining = false;
    }
    const name = lobbyName();
    if (!name) return;
    const payload = { action, name, avatar: A.avatarPayload() };
    if (action === "join") {
      if (codeValue().length !== 6) return formError("Der Code hat sechs Zeichen.");
      payload.code = codeValue();
    }
    joining = true;
    const btn = action === "join" ? $("joinBtn") : $("create");
    btn.classList.add("busy");
    const r = await rpc("lobby", payload);
    btn.classList.remove("busy");
    joining = false;
    if (!r.ok) return r.pending ? toast(r.error) : formError(r.error || "Das hat nicht geklappt.");
  }
  $("create").addEventListener("click", () => enterLobby("create"));
  $("joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    enterLobby("join");
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      enterLobby(codeValue().length === 6 ? "join" : "create");
    }
  });

  function paintMenuFigures() {
    const f = A.figure();
    $("homeFig").innerHTML = FIG.svg(f, 40, { ring: "#3a2b20" });
    $("sideFig").innerHTML = FIG.svg(f, 46, { ring: "#3a2b20" });
    const shown = A.profile || A.cached;
    nameInput.readOnly = !!shown;
    if (shown) nameInput.value = shown.username;
    $("sideName").textContent = S.me()?.name || (A.profile ? A.profile.username : nameInput.value || "Du");
  }
  S.on("account", () => {
    paintMenuFigures();
    if (S.room) renderLobby();
  });
  S.on("figure", paintMenuFigures);

  // Deko im Menü und im Scrollteil
  const SAMPLE = [
    { top: "#3d6fa3", hair: "curly", hairC: "#2b1f17", skin: "#b9805a", acc: "glasses" },
    { top: "#e5a630", hair: "bun", hairC: "#c98a3c", skin: "#f6d3b3", eyes: "happy", mouth: "open", hat: "leaf" },
    { top: "#2f8a78", hair: "short", skin: "#f0c49b", mouth: "grin", hat: "cap" },
    { top: "#c2452f", hair: "long", hairC: "#7a3218", skin: "#e3ad84", eyes: "happy", hat: "beanie" },
    { top: "#6b4a7a", hair: "spiky", skin: "#d79b73", acc: "shades", base: "gold" },
  ];
  (function paintDeco() {
    const lane = document.querySelector(".walk .lane");
    lane.innerHTML = "<i></i>".repeat(40);
    [12, 31, 47, 63].forEach((left, i) => {
      const p = document.createElement("span");
      p.className = "p";
      p.style.left = left + "%";
      p.style.animationDelay = i * 0.6 + "s";
      p.innerHTML = FIG.svg(SAMPLE[i], 30, { ring: "#2b1f17" });
      lane.parentElement.append(p);
    });
    $("stepFigs").innerHTML = SAMPLE.slice(0, 4).map((f) => FIG.svg(f, 40)).join("");
    $("perkFig").innerHTML = `<span class="token" style="width:44px;height:44px"></span>` + FIG.svg({ ...SAMPLE[2], hat: "crown", pattern: "galaxy", base: "neon" }, 60);
    $("waves").innerHTML = [18, 34, 24, 46, 30, 52, 20, 38, 28, 44, 16, 30].map((h, i) => `<rect x="${i * 10}" y="${28 - h / 2}" width="6" height="${h}" rx="3" opacity="${i < 7 ? 1 : 0.35}"/>`).join("");
    $("saveDots").innerHTML = Array.from({ length: 10 }, (_, i) => `<span style="width:18px;height:18px;border-radius:5px;background:${i < 6 ? "var(--orange)" : i == 9 ? "var(--ochre)" : "var(--board)"}"></span>`).join("");
    $("perkName").innerHTML = `<span style="display:flex;flex-direction:column;gap:6px;font-weight:700"><s style="color:var(--ink-2);font-weight:500">Gast-Jonas</s><span>Jonas ${ICON.check}</span></span>`;
    $("gameList").innerHTML = GAMES.map(
      (g) => `<div class="row"><div class="tile" style="${HUE(g.h)}">${`<div class="art">${ART[g.art] || ""}</div>`}</div><div><h3>${esc(g.name)} <small>${esc(g.tag)}</small></h3><p>${esc(g.short)}</p><div class="new"><b>${g.ready ? "Neu" : "Bald"}</b>${esc(g.news)}</div></div></div>`,
    ).join("");
    document.querySelectorAll(".row .art svg").forEach((s) => s.setAttribute("preserveAspectRatio", "xMidYMid meet"));
    S.paintIcons();
  })();
  const tbl = $("table");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    addEventListener("pointermove", (e) => {
      if (document.body.classList.contains("in-lobby")) return;
      tbl.style.setProperty("--mx", (e.clientX / innerWidth - 0.5).toFixed(3));
      tbl.style.setProperty("--my", (e.clientY / innerHeight - 0.5).toFixed(3));
    });

  /* ---------- Sound-Schalter und UI-Klänge ---------- */
  function paintSoundButtons() {
    document.querySelectorAll("[data-sound]").forEach((b) => {
      b.setAttribute("aria-pressed", SFX.on);
      b.querySelector("span").textContent = SFX.on ? "Sound an" : "Sound aus";
    });
  }
  document.querySelectorAll("[data-sound]").forEach((b) =>
    b.addEventListener("click", () => {
      SFX.set(!SFX.on);
      paintSoundButtons();
      if (SFX.on) SFX.pick(2);
    }),
  );
  paintSoundButtons();
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button,a,.mini");
    if (b && !b.disabled && !b.matches(".ed .o,.ed .sw,#eye,#copy,#create,#joinBtn,#leave,[data-sound],.mini,.card,.tbtn")) SFX.tap();
  });
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const b = e.target.closest(".mini,.btn,.chip-btn,.card");
    if (b && !b.contains(e.relatedTarget)) SFX.hover();
  });
  $("ideaBtn").addEventListener("click", () => A.openIdea());

  /* ---------- Lobby ---------- */
  let codeShown = false,
    preview = null,
    lastSelected = null;
  function setLobbyMode(on) {
    const was = document.body.classList.contains("in-lobby");
    if (on === was) return;
    if (on) {
      const go = () => {
        if (document.activeElement && tbl.contains(document.activeElement)) document.activeElement.blur();
        document.body.classList.add("in-lobby");
        SFX.enter();
        const fix = () => tbl.scrollTo?.(0, 0);
        fix();
        setTimeout(fix, 800);
      };
      if (scrollY > 10 && innerWidth > 860) {
        scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(go, 350);
      } else go();
    } else {
      document.body.classList.remove("in-lobby", "in-game");
      tbl.scrollTo?.(0, 0);
      SFX.leave();
      codeShown = false;
      preview = null;
      $("requests").innerHTML = "";
    }
  }
  $("leave").addEventListener("click", async () => {
    const r = await rpc("lobby", { action: "leave" });
    if (!r.ok) return toast(r.error || "Verlassen hat nicht geklappt.", true);
    S.room = null;
    S.emit("left");
  });
  S.on("left", () => {
    setLobbyMode(false);
    paintMenuFigures();
  });
  $("eye").addEventListener("click", () => {
    codeShown = !codeShown;
    paintCode();
    SFX.pick(codeShown ? 3 : 1);
  });
  function paintCode() {
    const code = S.room?.code || "";
    const bc = $("bigcode");
    bc.innerHTML = code.split("").map((c) => `<span>${esc(c)}</span>`).join("");
    bc.classList.toggle("show", codeShown);
    bc.setAttribute("aria-label", codeShown ? "Lobby-Code " + code.split("").join(" ") : "Lobby-Code verborgen");
    $("eye").setAttribute("aria-pressed", codeShown);
    $("eye").querySelector("span").textContent = codeShown ? "Verbergen" : "Zeigen";
  }
  async function copyText(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      SFX.copy();
      toast(msg);
    } catch {
      toast("Kopieren ging nicht. Zeig den Code und schreib ihn ab.", true);
    }
  }
  $("copy").addEventListener("click", () => S.room && copyText(S.room.code, "Code kopiert"));
  $("shareLink").addEventListener("click", async () => {
    if (!S.room) return;
    const url = location.origin + "/?room=" + S.room.code;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      try {
        await navigator.share({ title: "GiG Spieleabend", text: "Komm in meine Lobby", url });
        return;
      } catch {}
    }
    copyText(url, "Einladungslink kopiert");
  });

  socket.on("lobby:request", (req) => {
    if (!req?.id) return;
    const box = document.createElement("div");
    box.className = "request";
    box.innerHTML = `<span><b>${esc(req.name)}</b> möchte wieder beitreten.</span><div><button class="btn small teal" type="button" data-a>Zulassen</button><button class="btn small dark" type="button" data-b>Sperren</button></div>`;
    const decide = async (allow) => {
      box.remove();
      const r = await rpc("lobby:decision", { id: req.id, allow });
      if (!r.ok) toast("Die Anfrage ist nicht mehr aktuell.", true);
    };
    box.querySelector("[data-a]").onclick = () => decide(true);
    box.querySelector("[data-b]").onclick = () => decide(false);
    $("requests").append(box);
    SFX.join();
  });

  const BOT_GAMES = ["arena", "race"];
  const botCount = () => (BOT_GAMES.includes(S.room?.selected) ? Number(S.room?.settings?.[S.room.selected]?.bots) || 0 : 0);
  const TRACKS = { coast: "Küstenkurs", alpine: "Alpenkehren", night: "Hafen bei Nacht" };
  let lastIds = new Set();
  function renderMembers() {
    const room = S.room,
      host = S.isHost(),
      players = room.players;
    const bots = botCount();
    const ids = new Set(players.map((p) => p.id));
    for (const id of ids) if (!lastIds.has(id) && lastIds.size) SFX.join();
    lastIds = ids;
    const rows = players.map((p) => {
      const me = p.id === socket.id,
        isHost = p.id === room.hostId;
      const st = isHost ? `<span class="st host">Host</span>` : p.ready ? `<span class="st ok">Bereit</span>` : `<span class="st wait">wählt noch</span>`;
      const kick = host && !me ? `<button class="kick" type="button" data-kick="${esc(p.id)}" aria-label="${esc(p.name)} aus der Lobby entfernen" title="Entfernen">${ICON.x}</button>` : "";
      return `<div class="m" data-id="${esc(p.id)}"><span class="fig-wrap">${FIG.svg(p.avatar?.figure, 30, { ring: "#3a2b20" })}</span><span class="n"><span class="t">${esc(p.name)}</span>${isHost ? `<span class="crown">${ICON.crown}</span>` : ""}${me ? "<small>du</small>" : ""}</span>${st}${kick}</div>`;
    });
    const botFigs = [
      { top: "#5a5a5a", hair: "buzz", hairC: "#5a5a5a", skin: "#d9dde3", eyes: "sleepy", mouth: "smirk", base: "cream" },
      { top: "#4a382b", hair: "none", skin: "#d9dde3", eyes: "dot", acc: "glasses", base: "cream" },
      { top: "#6b5646", hair: "spiky", hairC: "#5a5a5a", skin: "#d9dde3", eyes: "wink", base: "cream" },
    ];
    for (let i = 0; i < bots; i++)
      rows.push(`<div class="m bot"><span class="fig-wrap">${FIG.svg(botFigs[i], 30, { ring: "#3a2b20" })}</span><span class="n"><span class="t">Bot ${["Kalle", "Pia", "Rudi"][i]}</span></span><span class="st wait">${ICON.bot}</span>${host ? `<button class="kick" type="button" data-unbot aria-label="Bot entfernen" title="Bot entfernen">${ICON.x}</button>` : ""}</div>`);
    const total = players.length + bots;
    if (total < MAX) {
      const canBot = host && BOT_GAMES.includes(room.selected) && bots < 3 && total < MAX;
      rows.push(`<div class="m free"><span>Platz frei</span>${canBot ? `<button class="chip-btn" type="button" data-bot><span class="ico">${ICON.bot}</span>Bot dazu</button>` : ""}</div>`);
    }
    $("members").innerHTML = `<h3><span>Am Tisch</span><span class="num">${total} von ${MAX}</span></h3>` + rows.join("");
  }
  $("members").addEventListener("click", async (e) => {
    const kick = e.target.closest("[data-kick]");
    if (kick) {
      const r = await rpc("lobby:kick", { id: kick.dataset.kick });
      if (!r.ok) toast("Entfernen hat nicht geklappt.", true);
      return;
    }
    if (e.target.closest("[data-bot]")) return setBots(botCount() + 1);
    if (e.target.closest("[data-unbot]")) return setBots(botCount() - 1);
  });
  async function setBots(n) {
    const game = S.room?.selected;
    if (!BOT_GAMES.includes(game)) return;
    const r = await rpc("settings", { [game]: { bots: Math.max(0, Math.min(3, n)) } });
    if (!r.ok) toast(r.error || "Das geht gerade nicht.", true);
    else SFX.pick(n);
  }

  function renderChosen() {
    const room = S.room,
      id = preview || room.selected,
      g = gameById(id) || GAMES[0],
      el = $("chosen");
    const wishers = room.players.filter((p) => p.wish === g.id && p.id !== room.hostId);
    const host = S.isHost();
    const swap = el.dataset.game && el.dataset.game !== g.id;
    el.dataset.game = g.id;
    el.style.cssText = HUE(g.h);
    let opts = "";
    if (g.ready) {
      const bots = botCount();
      const edit = host && id === room.selected,
        rs = room.settings?.race || {};
      const ds = room.settings?.dub || {},
        clips = room.clips || [],
        fresh = clips.filter((c) => c.enabled && !c.used).length;
      const rounds =
        g.id === "dub"
          ? `<span class="opt">Clips <b class="num">${fresh}</b>${edit ? `<button type="button" class="pick" data-clips>Verwalten</button>` : `<button type="button" class="pick" data-clips>Ansehen</button>`}</span><span class="opt">Runden <b class="num">${ds.rounds || 1}</b>${edit ? `<button type="button" data-drounds="-1" aria-label="Eine Runde weniger" ${(ds.rounds || 1) <= 1 ? "disabled" : ""}>${ICON.minus}</button><button type="button" data-drounds="1" aria-label="Eine Runde mehr" ${(ds.rounds || 1) >= Math.min(12, Math.max(1, fresh)) ? "disabled" : ""}>${ICON.plus}</button>` : ""}</span>`
          : g.id === "race"
          ? `<span class="opt">Strecke ${edit ? `<button type="button" class="pick" data-track>${esc(TRACKS[rs.track] || TRACKS.coast)}</button>` : `<b>${esc(TRACKS[rs.track] || TRACKS.coast)}</b>`}</span><span class="opt">Runden <b class="num">${rs.laps || 3}</b>${edit ? `<button type="button" data-laps="-1" aria-label="Eine Runde weniger" ${(rs.laps || 3) <= 1 ? "disabled" : ""}>${ICON.minus}</button><button type="button" data-laps="1" aria-label="Eine Runde mehr" ${(rs.laps || 3) >= 5 ? "disabled" : ""}>${ICON.plus}</button>` : ""}</span>`
          : g.id === "sizeup"
          ? `<span class="opt">Paare <b class="num">5</b></span><span class="opt">${room.players.length > 1 ? "Tageschallenge" : "Training"}</span>`
          : g.id === "stack" || g.id === "typing" || g.id === "runner" || g.id === "golf" || g.id === "draw" || g.id === "telephone" || g.id === "faker"
          ? ""
          : `<span class="opt">Runden <b class="num">7</b></span>`;
      opts = `<span class="opt">${esc(g.minutes)}</span>${rounds}<span class="opt">Steuerung <b>${matchMedia("(pointer:coarse)").matches ? "Touch" : esc(g.controls)}</b></span>
        ${!BOT_GAMES.includes(g.id) ? "" : `<span class="opt">Bots <b class="num">${bots}</b>${host && id === room.selected ? `<button type="button" data-bots="-1" aria-label="Bot weniger" ${bots <= 0 ? "disabled" : ""}>${ICON.minus}</button><button type="button" data-bots="1" aria-label="Bot mehr" ${bots >= 3 || room.players.length + bots >= MAX ? "disabled" : ""}>${ICON.plus}</button>` : ""}</span>`}`;
    }
    el.innerHTML = `<div class="art"><div class="art">${ART[g.art] || ""}</div></div>
      ${wishers.length ? `<span class="wishes"><span class="figs">${wishers.slice(0, 4).map((p) => FIG.svg(p.avatar?.figure, 20, { noBase: true })).join("")}</span>${wishers.length} ${wishers.length === 1 ? "will" : "wollen"} das</span>` : ""}
      <div class="info">${g.ready ? "" : `<span class="soon-badge">Bald wieder da</span>`}<h1>${esc(g.name)}</h1>
      ${g.how ? `<ul class="how">${g.how.map(([t, d]) => `<li><b>${esc(t)}</b>${esc(d)}</li>`).join("")}</ul>` : `<p>${esc(g.short)}</p><p style="opacity:.9">Wir bauen dieses Spiel gerade neu. ${esc(g.news)}.</p>`}
      <div class="opts">${opts}</div></div>`;
    if (swap) {
      el.classList.remove("swap");
      void el.offsetWidth;
      el.classList.add("swap");
    }
  }
  $("chosen").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-bots]");
    if (b && !b.disabled) setBots(botCount() + Number(b.dataset.bots));
    const rs = S.room?.settings?.race || {};
    const l = e.target.closest("[data-laps]");
    if (l && !l.disabled) raceSetting({ laps: Math.max(1, Math.min(5, (rs.laps || 3) + Number(l.dataset.laps))) });
    if (e.target.closest("[data-clips]")) S.openClips?.();
    const dr = e.target.closest("[data-drounds]");
    if (dr && !dr.disabled) {
      const r = await rpc("settings", { dub: { rounds: Math.max(1, Math.min(12, (S.room?.settings?.dub?.rounds || 1) + Number(dr.dataset.drounds))) } });
      if (!r.ok) toast(r.error || "Das geht gerade nicht.", true);
    }
    if (e.target.closest("[data-track]")) {
      const ids = Object.keys(TRACKS);
      raceSetting({ track: ids[(ids.indexOf(rs.track || "coast") + 1) % ids.length] });
    }
  });

  async function raceSetting(x) {
    const r = await rpc("settings", { race: x });
    if (!r.ok) toast(r.error || "Das geht gerade nicht.", true);
    else SFX.pick(2);
  }

  function renderShelf() {
    const room = S.room,
      shelf = $("shelf");
    shelf.classList.add("has-pick");
    shelf.innerHTML = GAMES.map((g) => {
      const on = room.selected === g.id,
        wish = room.players.filter((p) => p.wish === g.id && p.id !== room.hostId);
      return `<button class="mini${on ? " on" : ""}" type="button" role="option" aria-selected="${on}" data-game="${g.id}" style="${HUE(g.h)}"><span class="clip"><span class="art">${ART[g.art] || ""}</span></span>${playable(g.id) ? "" : `<span class="soon">Bald</span>`}${wish.length ? `<span class="w">${wish.slice(0, 3).map((p) => FIG.svg(p.avatar?.figure, 22, { noBase: true })).join("")}</span>` : ""}<b>${esc(g.name)}</b></button>`;
    }).join("");
  }
  $("shelf").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-game]");
    if (!b || !S.room) return;
    const id = b.dataset.game;
    SFX.pick(GAMES.findIndex((g) => g.id === id));
    if (!playable(id)) {
      preview = id;
      renderChosen();
      return;
    }
    preview = null;
    const r = await rpc("wish", { game: id });
    if (!r.ok) toast("Auswahl ging gerade nicht.", true);
    if (!S.isHost()) renderChosen();
  });

  function renderGo() {
    const room = S.room,
      host = S.isHost(),
      me = S.me(),
      btn = $("goBtn"),
      label = btn.querySelector("span:last-child"),
      status = $("status");
    const sel = gameById(room.selected);
    const guests = room.players.filter((p) => p.id !== room.hostId);
    const missing = guests.filter((p) => !p.ready);
    btn.disabled = false;
    btn.className = "btn big";
    if (!sel || !playable(room.selected)) {
      status.innerHTML = host ? "<b>Dieses Spiel kommt bald.</b> Wähl ein anderes aus dem Regal." : "Der Host wählt gerade das Spiel.";
      label.textContent = host ? "Spiel starten" : "Bereit";
      btn.disabled = true;
      return;
    }
    // Dub braucht Clips: ohne Clip führt der Knopf direkt zur Clip-Verwaltung
    const fresh = (room.clips || []).filter((c) => c.enabled && !c.used).length;
    const dubRounds = room.settings?.dub?.rounds || 1;
    if (room.selected === "dub" && !fresh) {
      const used = (room.clips || []).some((c) => c.used);
      if (host) {
        status.innerHTML = used ? "<b>Alle Clips sind gespielt.</b> Gib sie wieder frei oder füg neue hinzu." : "<b>Noch kein Clip.</b> Lade einen kurzen Satz hoch oder nimm selbst einen auf.";
        label.textContent = "Clips hinzufügen";
        btn.dataset.clips = "1";
      } else {
        status.innerHTML = "Der Host fügt gerade Clips hinzu.";
        label.textContent = me?.ready ? "Doch nicht bereit" : "Bereit";
        if (!me?.ready) btn.className = "btn big teal";
        delete btn.dataset.clips;
      }
      return;
    }
    delete btn.dataset.clips;
    // Weniger freie Clips als Runden: es wird einfach mit allen freien Clips gespielt
    const shortClips = room.selected === "dub" && fresh < dubRounds ? ` Nur ${fresh} ${fresh === 1 ? "Clip ist" : "Clips sind"} frei, also ${fresh} ${fresh === 1 ? "Runde" : "Runden"}.` : "";
    if (host) {
      const bots = botCount();
      if (room.players.length === 1) {
        status.innerHTML = bots ? `<b>Training mit ${bots} ${bots === 1 ? "Bot" : "Bots"}.</b> Ohne Coins. Teil den Code für echte Runden.` : "<b>Du bist allein.</b> Teil den Code oder hol dir Bots dazu. Training gibt keine Coins.";
        label.textContent = "Training starten";
        status.innerHTML += shortClips;
      } else if (missing.length) {
        status.innerHTML = `<b>${guests.length - missing.length} von ${guests.length} bereit.</b> Du kannst trotzdem starten.` + shortClips;
        label.textContent = "Spiel starten";
      } else {
        status.innerHTML = "<b>Alle bereit.</b> Los geht’s, wenn du startest." + shortClips;
        label.textContent = "Spiel starten";
      }
    } else {
      status.innerHTML = me?.ready ? "<b>Du bist bereit.</b> Der Host startet gleich." : "Der Host startet das Spiel. Mit Bereit zeigst du, dass du so weit bist.";
      label.textContent = me?.ready ? "Doch nicht bereit" : "Bereit";
      if (me?.ready) btn.className = "btn big quiet";
      else btn.className = "btn big teal";
    }
  }
  let starting = false;
  $("goBtn").addEventListener("click", async () => {
    const room = S.room;
    if (!room || starting) return;
    if ($("goBtn").dataset.clips) return S.openClips?.();
    starting = true;
    $("goBtn").classList.add("busy");
    try {
      if (S.isHost()) {
        const fresh = (room.clips || []).filter((c) => c.enabled && !c.used).length;
        if (room.selected === "dub" && fresh && fresh < (room.settings?.dub?.rounds || 1)) await rpc("settings", { dub: { rounds: fresh } });
        const r = await rpc("start", { game: room.selected, practice: room.players.length === 1 });
        if (!r.ok) toast(r.error || "Start hat nicht geklappt.", true);
      } else {
        const me = S.me();
        const r = await rpc("ready", { ready: !me?.ready });
        if (!r.ok) toast(r.error || "Das ging gerade nicht.", true);
        else SFX.ready();
      }
    } finally {
      starting = false;
      $("goBtn").classList.remove("busy");
    }
  });

  function renderSounds() {
    const row = $("soundRow"),
      slots = A.soundSlots();
    row.hidden = !slots.length;
    row.innerHTML = slots.map((s) => `<button type="button" data-play="${s.slot}" title="${esc(s.name)}">${esc(s.emoji || "🎵")}<span>${esc(s.name)}</span></button>`).join("");
  }
  $("soundRow").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-play]");
    if (!b) return;
    b.disabled = true;
    const r = await rpc("sound:play", { slot: Number(b.dataset.play) });
    if (!r.ok) toast(r.error || "Sound ging nicht.", true);
    setTimeout(() => (b.disabled = false), 5500);
  });

  let autoPicked = null;
  function renderLobby() {
    const room = S.room;
    if (!room) return;
    setLobbyMode(true);
    paintCode();
    renderMembers();
    if (room.selected !== lastSelected) {
      if (lastSelected && preview !== room.selected) preview = null;
      lastSelected = room.selected;
    }
    renderChosen();
    renderShelf();
    renderGo();
    renderSounds();
    paintMenuFigures();
    const host = S.isHost();
    $("lobbyHint").textContent = host ? "Du bist Host und wählst das Spiel" : "Tipp ein Spiel an, um es dir zu wünschen";
    // Neue Lobby: der Server startet mit einem Spiel, das hier noch nicht fertig ist.
    if (host && room.phase === "lobby" && !playable(room.selected) && autoPicked !== room.code) {
      autoPicked = room.code;
      const first = GAMES.find((g) => playable(g.id));
      if (first) rpc("wish", { game: first.id });
    }
  }
  S.on("room", (room) => {
    if (!room) return;
    renderLobby();
  });
  S.on("maintenance", () => S.room && renderLobby());
  S.on("connect", () => S.room && renderLobby());

  /* ---------- Figuren-Editor ---------- */
  const GROUPS = [
    { title: "Hautton", slot: "skin", kind: "sw" },
    { title: "Frisur", slot: "hair", kind: "o", view: "head", noHat: true },
    { title: "Haarfarbe", slot: "hairC", kind: "sw" },
    { title: "Augen", slot: "eyes", kind: "o", view: "head" },
    { title: "Mund", slot: "mouth", kind: "o", view: "head" },
    { title: "Kopfbedeckung", slot: "hat", kind: "o", view: "head" },
    { title: "Gesicht", slot: "acc", kind: "o", view: "head" },
    { title: "Oberteil", slot: "top", kind: "sw" },
    { title: "Muster", slot: "pattern", kind: "o", view: "torso" },
    { title: "Sockel", slot: "base", kind: "o", view: "full" },
  ];
  const TABS = [
    ["Kopf", ["skin", "hair", "hairC", "eyes", "mouth"]],
    ["Extras", ["hat", "acc"]],
    ["Körper", ["top", "pattern", "base"]],
  ];
  let draft = null,
    edTab = 0;
  const lockedParts = (f) =>
    Object.keys(G.figureParts)
      .filter((slot) => !A.owns(slot, f[slot]))
      .map((slot) => ({ slot, value: f[slot], price: A.priceOf(slot, f[slot]) || 0 }));
  function openEditor() {
    draft = { ...A.figure() };
    const box = S.openDialog("editor", "ed", `<div class="box">
      <div class="pv"><h2>Dein Aussehen</h2><span class="big" id="edFig"></span><span class="nm">${esc(A.profile?.username || nameInput.value.trim() || "Du")}</span><span class="cost" id="edCost"></span></div>
      <div class="right2"><div class="tabs" role="tablist">${TABS.map(([t], i) => `<button type="button" role="tab" data-tab="${i}" aria-selected="${i === edTab}">${t}</button>`).join("")}</div>
      <div class="opts2" id="edOpts"></div>
      <div class="foot2"><span class="hint" id="edHint"></span><button class="btn quiet" type="button" data-close>Abbrechen</button><button class="btn" type="button" id="edOk">Fertig</button></div></div></div>`);
    box.querySelector(".tabs").addEventListener("click", (e) => {
      const t = e.target.closest("[data-tab]");
      if (!t) return;
      edTab = Number(t.dataset.tab);
      box.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b === t));
      SFX.pick(edTab + 1);
      drawEditor();
      $("edOpts").scrollTop = 0;
    });
    $("edOpts").addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b) return;
      draft = { ...draft, [b.dataset.k]: b.dataset.v };
      SFX.pick(Number(b.dataset.i) || 0);
      drawEditor();
    });
    $("edOk").addEventListener("click", saveEditor);
    drawEditor();
  }
  function optionButton(g, value, i) {
    const own = A.owns(g.slot, value),
      price = own ? null : A.priceOf(g.slot, value),
      sel = draft[g.slot] === value,
      name = G.figureNames[g.slot]?.[value] || "";
    const lock = price ? `<span class="lock"><i></i>${A.fmt(price)}</span>` : "";
    const label = `${g.title}: ${name || value}${price ? ", " + price + " Coins" : ""}`;
    if (g.kind === "sw") return `<button type="button" class="sw${sel ? " sel" : ""}" style="background:${esc(value)}" data-k="${g.slot}" data-v="${esc(value)}" data-i="${i}" aria-label="${esc(label)}" aria-pressed="${sel}">${lock}</button>`;
    const f = { ...draft, [g.slot]: value };
    const pic = g.view === "torso" ? FIG.torso(f) : g.view === "full" ? FIG.svg(f, 44) : FIG.head(f, { noHat: g.noHat });
    return `<button type="button" class="o${sel ? " sel" : ""}${price ? " locked" : ""}" data-k="${g.slot}" data-v="${esc(value)}" data-i="${i}" aria-label="${esc(label)}" aria-pressed="${sel}">${pic}${lock}</button>`;
  }
  function drawEditor() {
    if (!$("edFig")) return;
    $("edFig").innerHTML = FIG.svg(draft, 170, { ring: "#2b1f17" });
    const slots = TABS[edTab][1];
    $("edOpts").innerHTML = GROUPS.filter((g) => slots.includes(g.slot))
      .map((g) => {
        const def = G.figureParts[g.slot],
          values = [...def.free, ...Object.keys(def.paid)];
        return `<div class="grp"><h3>${g.title}</h3><div class="ch">${values.map((v, i) => optionButton(g, v, i)).join("")}</div></div>`;
      })
      .join("");
    const locked = lockedParts(draft),
      cost = locked.reduce((s, x) => s + x.price, 0),
      ok = $("edOk");
    if (!locked.length) {
      ok.textContent = "Fertig";
      $("edCost").textContent = "";
      $("edHint").textContent = "";
    } else if (A.profile) {
      ok.innerHTML = `<span class="token" style="width:16px;height:16px"></span>Kaufen für ${A.fmt(cost)}`;
      $("edCost").textContent = locked.map((x) => G.figureNames[x.slot]?.[x.value] || x.value).join(", ");
      const have = Number(A.profile.coins) || 0;
      $("edHint").textContent = have < cost ? `Dir fehlen noch ${A.fmt(cost - have)} Coins.` : `Du hast ${A.fmt(have)} Coins.`;
    } else {
      ok.textContent = "Konto erstellen";
      $("edCost").textContent = "Coin-Teile gibt es mit Konto";
      $("edHint").textContent = "Gratis-Teile kannst du sofort tragen.";
    }
  }
  async function saveEditor() {
    const ok = $("edOk");
    const locked = lockedParts(draft);
    if (locked.length && !A.profile) {
      // Gast: freie Teile behalten, Konto anbieten
      A.setGuestFigure(G.figure(draft, null));
      S.closeDialog();
      A.open("register");
      return;
    }
    ok.classList.add("busy");
    try {
      if (locked.length) {
        const cost = locked.reduce((s, x) => s + x.price, 0);
        if ((Number(A.profile.coins) || 0) < cost) {
          toast("Dafür fehlen dir noch " + A.fmt(cost - A.profile.coins) + " Coins.", true);
          return;
        }
        for (const x of locked) await A.buy(G.figureItem(x.slot, x.value));
      }
      await A.saveFigure(draft);
      S.closeDialog();
      if (locked.length) toast("Gekauft und angezogen");
    } catch (e) {
      toast(e.message || "Speichern hat nicht geklappt.", true);
      drawEditor();
    } finally {
      ok.classList.remove("busy");
    }
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-editor]")) openEditor();
  });
  if (location.hash === "#editor") openEditor();

  paintMenuFigures();
  S.paintIcons();
})();
