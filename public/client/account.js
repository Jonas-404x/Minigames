/* Konto, Figur, Laden, Soundboard und Ideen. Konten laufen über Firebase-Login + /api/*. */
(function () {
  "use strict";
  const S = window.GiG.client,
    G = window.GiG,
    { $, esc, toast, rpc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;

  const A = { config: null, auth: null, user: null, profile: null, busy: false, registering: false };
  S.account = A;
  // Letzter Stand nur für die Anzeige, bis die echte Anmeldung geprüft ist. Keine Zugangsdaten.
  const CACHE = "gig-account-view";
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || "null");
    if (c?.username) A.cached = c;
  } catch {}
  function remember(p) {
    A.cached = null;
    try {
      if (p) localStorage.setItem(CACHE, JSON.stringify({ username: p.username, coins: p.coins, figure: G.figure(p.avatar?.figure, p) }));
      else localStorage.removeItem(CACHE);
    } catch {}
  }

  /* ---------- Figur ---------- */
  function loadLocalFigure() {
    try {
      const raw = JSON.parse(localStorage.getItem("gig-figure") || "null");
      return G.figure(raw, null);
    } catch {
      return { ...G.figureDefault };
    }
  }
  let guestFigure = loadLocalFigure();
  A.figure = () => (A.profile ? G.figure(A.profile.avatar?.figure, A.profile) : A.cached ? G.figure(A.cached.figure, null) : guestFigure);
  A.owns = (slot, value) => G.ownsPart(A.profile, slot, value);
  // Was an den Server geht, wenn man einer Lobby beitritt oder die Figur ändert.
  A.avatarPayload = () => (A.profile ? { ...(A.profile.avatar || {}), figure: A.figure() } : { figure: guestFigure });
  A.setGuestFigure = (f) => {
    guestFigure = G.figure(f, null);
    try {
      localStorage.setItem("gig-figure", JSON.stringify(guestFigure));
    } catch {}
  };
  // Speichert eine Figur. Konto: auf dem Server, sonst lokal. Danach in der Lobby aktualisieren.
  A.saveFigure = async (f) => {
    if (A.profile) {
      const r = await api("/api/profile", "POST", { avatar: { ...(A.profile.avatar || {}), figure: f } });
      await adopt(r.profile, true);
    } else A.setGuestFigure(f);
    if (S.room?.phase === "lobby") await rpc("avatar", A.avatarPayload());
    S.emit("figure");
  };

  /* ---------- Firebase + API ---------- */
  function errorText(e) {
    return (
      {
        "auth/email-already-in-use": "Für diese E-Mail gibt es bereits ein Konto.",
        "auth/invalid-email": "Bitte eine gültige E-Mail eingeben.",
        "auth/weak-password": "Das Passwort ist zu schwach. Nimm mindestens acht Zeichen.",
        "auth/invalid-credential": "E-Mail oder Passwort stimmt nicht.",
        "auth/user-not-found": "E-Mail oder Passwort stimmt nicht.",
        "auth/wrong-password": "E-Mail oder Passwort stimmt nicht.",
        "auth/missing-password": "Bitte ein Passwort eingeben.",
        "auth/too-many-requests": "Zu viele Versuche. Bitte kurz warten.",
        "auth/network-request-failed": "Keine Verbindung zum Kontodienst.",
      }[e?.code] ||
      e?.message ||
      "Das hat gerade nicht geklappt."
    );
  }
  async function api(path, method = "GET", body, retried = false) {
    if (!A.user) throw new Error("Bitte zuerst anmelden.");
    const token = await GiGFirebase.getIdToken(A.user, retried);
    const opts = { method, headers: { Authorization: "Bearer " + token } };
    if (body !== undefined) {
      opts.headers["Content-Type"] = body instanceof Blob ? body.type || "audio/mpeg" : "application/json";
      opts.body = body instanceof Blob ? body : JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error("Der Server konnte die Anfrage nicht verarbeiten.");
    }
    if (res.status === 403 && data.code === "EMAIL_UNVERIFIED" && !retried) {
      await GiGFirebase.reload(A.user);
      if (A.user.emailVerified) return api(path, method, body, true);
    }
    if (!res.ok || data.ok === false) throw new Error(data.error || "Speichern fehlgeschlagen.");
    return data;
  }
  A.api = api;

  async function syncSocket() {
    if (!A.user || !A.profile || !socket.connected) return;
    try {
      const token = await GiGFirebase.getIdToken(A.user);
      if (S.room) await rpc("account:refresh", { token });
      else await rpc("account:login", { token });
    } catch {}
  }
  async function adopt(p, quiet) {
    const had = !!A.profile;
    A.profile = p || null;
    remember(p);
    if (p && !quiet) await syncSocket();
    S.emit("account", { fresh: !had && !!p });
  }
  async function loadProfile() {
    if (A.user?.emailVerified) {
      const r = await api("/api/me");
      await adopt(r.profile);
      if (r.welcome) {
        toast("Willkommen! +50 GiG-Coins liegen auf deinem Konto.");
        SFX.coin();
      }
    } else await adopt(null);
  }
  async function refreshAccount() {
    const user = A.auth?.currentUser || A.user;
    if (!user) return;
    await GiGFirebase.reload(user);
    A.user = A.auth?.currentUser || user;
    await GiGFirebase.getIdToken(A.user, true);
    await loadProfile();
  }
  socket.on("connect", () => {
    if (A.profile && A.user && !S.room) syncSocket();
  });
  socket.on("account:reward", (r) => {
    if (!A.profile || r?.profile?.uid !== A.profile.uid) return;
    A.profile = r.profile;
    remember(r.profile);
    S.emit("account", {});
    toast("+" + r.coins + " GiG-Coins · gespeichert");
    SFX.coin();
  });
  socket.on("account:opportunity", (r) => {
    if (A.profile || !r?.coins) return;
    setTimeout(() => toast("Mit Konto hättest du gerade " + r.coins + " GiG-Coins bekommen."), 1200);
  });

  A.ready = (async () => {
    try {
      A.config = await (await fetch("/api/config")).json();
      if (!A.config.enabled) {
        A.cached = null;
        return S.emit("account", {});
      }
      const app = GiGFirebase.initializeApp(A.config.firebase);
      A.auth = GiGFirebase.getAuth(app);
      A.auth.languageCode = "de";
      await GiGFirebase.setPersistence(A.auth, GiGFirebase.browserLocalPersistence);
      await new Promise((resolve) => {
        let first = true;
        GiGFirebase.onAuthStateChanged(A.auth, async (user) => {
          A.user = user;
          try {
            if (A.registering) return;
            // Schon bestätigt: gleich das Profil holen, ohne zwei zusätzliche Firebase-Anfragen
            if (user?.emailVerified) await loadProfile();
            else if (user) await refreshAccount();
            else await adopt(null);
          } catch (e) {
            toast(errorText(e), true);
          } finally {
            if (first) {
              first = false;
              if (A.cached) {
                A.cached = null; // Anmeldung nicht bestätigt: wieder als Gast zeigen
                S.emit("account", {});
              }
              resolve();
            }
            if (dlg.current === "account") openAccount(tab);
          }
        });
      });
    } catch {
      A.cached = null;
      S.emit("account", {});
    }
  })();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !A.user || A.user.emailVerified || A.busy || A.registering) return;
    refreshAccount()
      .then(() => dlg.current === "account" && openAccount(tab))
      .catch(() => {});
  });

  /* ---------- Dialog-Gerüst ---------- */
  const dlg = { el: null, current: null, onClose: null, lastFocus: null };
  function openDialog(kind, cls, html, onClose) {
    closeDialog(true);
    const wrap = document.createElement("div");
    wrap.className = "dlg " + cls;
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = html;
    $("dialogs").append(wrap);
    S.paintIcons(wrap);
    dlg.el = wrap;
    dlg.current = kind;
    dlg.onClose = onClose || null;
    dlg.lastFocus = document.activeElement;
    // Breite der Scrollleiste merken, damit die Seite beim Sperren nicht nach rechts springt
    const bar = innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.setProperty("--sbw", bar + "px");
    document.documentElement.classList.add("dlg-lock");
    requestAnimationFrame(() => {
      wrap.classList.add("on");
      wrap.querySelector("[autofocus]")?.focus();
    });
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target === wrap) closeDialog();
    });
    wrap.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeDialog()));
    SFX.open();
    return wrap;
  }
  function closeDialog(silent) {
    if (!dlg.el) return;
    const el = dlg.el,
      cb = dlg.onClose;
    dlg.el = null;
    dlg.current = null;
    dlg.onClose = null;
    document.documentElement.classList.remove("dlg-lock");
    document.documentElement.style.removeProperty("--sbw");
    if (silent) el.remove();
    else {
      el.classList.remove("on");
      setTimeout(() => el.remove(), 260);
      SFX.close();
      dlg.lastFocus?.focus?.();
    }
    cb?.();
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dlg.el) {
      e.preventDefault();
      closeDialog();
    }
  });
  S.openDialog = openDialog;
  S.closeDialog = closeDialog;
  S.dialogOpen = () => !!dlg.el;

  async function attempt(box, button, fn) {
    if (A.busy) return;
    A.busy = true;
    const err = box.querySelector(".err");
    if (err) err.hidden = true;
    button?.classList.add("busy");
    try {
      await fn();
    } catch (e) {
      if (err) {
        err.textContent = errorText(e);
        err.hidden = false;
      }
      SFX.err();
      box.querySelector(".panel")?.classList.add("shake");
      setTimeout(() => box.querySelector(".panel")?.classList.remove("shake"), 400);
    } finally {
      A.busy = false;
      button?.classList.remove("busy");
    }
  }

  /* ---------- Konto-Dialog ---------- */
  let tab = "login";
  const coinsOf = () => (A.profile ? Number(A.profile.coins) || 0 : 0);
  const fmt = (n) => new Intl.NumberFormat("de-DE").format(n);
  A.fmt = fmt;
  function openAccount(which) {
    tab = which || (A.profile ? "profile" : A.user && !A.user.emailVerified ? "verify" : "login");
    if (A.config && !A.config.enabled)
      return openDialog("account", "acc", `<div class="box panel"><button class="x" data-close aria-label="Schließen">${ICON.x}</button><h2>Konten sind gerade aus</h2><p class="sub">Spielen geht trotzdem ganz normal als Gast.</p><button class="btn" data-close>Okay</button></div>`);
    if (A.user && !A.user.emailVerified && tab !== "login") return verifyPanel();
    if (A.profile && tab === "profile") return profilePanel();
    authPanel(tab === "register" ? "register" : "login");
  }
  A.open = openAccount;
  function authPanel(which) {
    const reg = which === "register";
    const html = `<form class="box panel" novalidate>
      <button class="x" type="button" data-close aria-label="Schließen">${ICON.x}</button>
      <h2>${reg ? "Konto erstellen" : "Anmelden"}</h2>
      <p class="sub">${reg ? "Coins, Figur und Sounds bleiben gespeichert, auf jedem Gerät." : "Willkommen zurück am Tisch."}</p>
      ${reg ? `<div class="perk-list"><div><b>Coins</b>für Runden mit Freunden</div><div><b>Figur</b>Hüte, Frisuren, Sockel</div><div><b>Soundboard</b>eigene MP3s in der Lobby</div><div><b>Dein Name</b>reserviert, ohne „Gast-“</div></div>
      <label class="field"><span>Benutzername</span><input name="username" maxlength="20" autocomplete="username" required autofocus></label>` : ""}
      <label class="field"><span>E-Mail</span><input name="email" type="email" autocomplete="email" required ${reg ? "" : "autofocus"}></label>
      <label class="field"><span>Passwort</span><input name="password" type="password" minlength="8" autocomplete="${reg ? "new-password" : "current-password"}" required></label>
      <p class="err" role="alert" hidden></p>
      <button class="btn big" type="submit">${reg ? "Konto erstellen" : "Anmelden"}</button>
      <div class="links"><button type="button" data-switch>${reg ? "Ich habe schon ein Konto" : "Neues Konto erstellen"}</button>${reg ? "" : `<button type="button" data-reset>Passwort vergessen</button>`}</div>
    </form>`;
    const box = openDialog("account", "acc", html);
    const form = box.querySelector("form"),
      submit = form.querySelector("[type=submit]");
    form.querySelector("[data-switch]").onclick = () => openAccount(reg ? "login" : "register");
    form.querySelector("[data-reset]")?.addEventListener("click", () =>
      attempt(box, null, async () => {
        const email = form.email.value.trim();
        if (!email) throw new Error("Trag oben deine E-Mail ein.");
        await GiGFirebase.sendPasswordResetEmail(A.auth, email, { url: location.origin });
        toast("Falls es ein Konto gibt, kommt gleich eine E-Mail. Auch im Spam nachsehen.");
      }),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      attempt(box, submit, async () => {
        if (!A.auth) throw new Error("Der Kontodienst lädt noch. Bitte gleich nochmal.");
        const email = form.email.value.trim(),
          password = form.password.value;
        if (!email || !password) throw new Error("Bitte E-Mail und Passwort eingeben.");
        if (reg) {
          const username = form.username.value.trim();
          if (S.room) throw new Error("Bitte zuerst die Lobby verlassen.");
          A.registering = true;
          try {
            const check = await (await fetch("/api/username?name=" + encodeURIComponent(username))).json();
            if (!check.ok) throw new Error(check.error || "Benutzername ist nicht erlaubt.");
            if (!check.available && !A.user) throw new Error("Dieser Benutzername ist schon vergeben.");
            let user = A.user;
            if (!user) user = A.user = (await GiGFirebase.createUserWithEmailAndPassword(A.auth, email, password)).user;
            await api("/api/register/start", "POST", { username, avatar: { figure: guestFigure } });
            await GiGFirebase.sendEmailVerification(user, { url: location.origin });
          } finally {
            A.registering = false;
          }
          verifyPanel();
        } else {
          if (S.room && !A.profile) {
            /* Gast in der Lobby: wird nach dem Login verknüpft */
          }
          await GiGFirebase.signInWithEmailAndPassword(A.auth, email, password);
          await refreshAccount();
          if (A.profile) {
            closeDialog();
            toast("Angemeldet als " + A.profile.username);
          } else verifyPanel();
        }
      });
    });
  }
  function verifyPanel() {
    const box = openDialog("account", "acc", `<div class="box panel">
      <button class="x" data-close aria-label="Schließen">${ICON.x}</button>
      <h2>Ein Klick fehlt noch</h2>
      <p class="sub">Bestätige deine E-Mail über den Link in deinem Postfach. Schau auch im Spam-Ordner nach.</p>
      <p class="num" style="font-size:14px">${esc(A.user?.email || "")}</p>
      <p class="err" role="alert" hidden></p>
      <button class="btn big" type="button" data-done>Ich habe bestätigt</button>
      <div class="links"><button type="button" data-again>E-Mail nochmal senden</button><button type="button" data-out>Abmelden</button></div></div>`);
    box.querySelector("[data-done]").onclick = (e) =>
      attempt(box, e.currentTarget, async () => {
        await GiGFirebase.reload(A.user);
        if (!A.user.emailVerified) throw new Error("Noch nicht bestätigt. Öffne zuerst den Link in der E-Mail.");
        await GiGFirebase.getIdToken(A.user, true);
        await loadProfile();
        closeDialog();
        if (A.profile) toast("Konto bereit. Viel Spaß, " + A.profile.username + "!");
      });
    box.querySelector("[data-again]").onclick = () =>
      attempt(box, null, async () => {
        await GiGFirebase.sendEmailVerification(A.user, { url: location.origin });
        toast("E-Mail ist unterwegs. Auch im Spam nachsehen.");
      });
    box.querySelector("[data-out]").onclick = () => attempt(box, null, logout);
  }
  async function logout() {
    if (S.room) throw new Error("Verlass bitte zuerst die Lobby.");
    await rpc("account:logout", {});
    await GiGFirebase.signOut(A.auth);
    A.user = null;
    await adopt(null);
    closeDialog();
    toast("Abgemeldet");
  }
  function profilePanel() {
    const p = A.profile;
    const box = openDialog("account", "acc", `<div class="box panel">
      <button class="x" data-close aria-label="Schließen">${ICON.x}</button>
      <div style="display:flex;align-items:center;gap:14px">${FIG.svg(A.figure(), 56)}<div><h2 style="padding:0">${esc(p.username)}</h2><span class="coins"><span class="token"></span>${fmt(coinsOf())} GiG-Coins</span></div></div>
      <p class="sub" style="margin-top:0">Coins gibt es für Runden mit mindestens zwei Leuten. Training und Bots zählen nicht.</p>
      <p class="err" role="alert" hidden></p>
      <button class="btn" type="button" data-shop><span class="ico">${ICON.bag}</span>Laden öffnen</button>
      <button class="btn quiet" type="button" data-sounds><span class="ico">${ICON.speaker}</span>Mein Soundboard</button>
      <div class="links"><button type="button" data-out>Abmelden</button></div></div>`);
    box.querySelector("[data-shop]").onclick = () => openShop();
    box.querySelector("[data-sounds]").onclick = () => openShop("sounds");
    box.querySelector("[data-out]").onclick = () => attempt(box, null, logout);
  }

  /* ---------- Laden ---------- */
  const SLOT_LABEL = { hair: "Frisuren", hairC: "Haarfarben", eyes: "Augen", mouth: "Münder", hat: "Kopfbedeckungen", acc: "Gesicht", pattern: "Muster", base: "Sockel" };
  A.priceOf = (slot, value) => G.figureParts[slot]?.paid?.[value] ?? null;
  A.buy = async (id) => {
    const r = await api("/api/buy", "POST", { id });
    await adopt(r.profile, true);
    if (S.room) syncSocket();
    SFX.coin();
    return r.profile;
  };
  function openShop(section) {
    if (!A.profile) {
      toast("Der Laden braucht ein Konto. Spielen geht auch ohne.");
      return openAccount("register");
    }
    const f = A.figure();
    const figSect = Object.keys(SLOT_LABEL)
      .map((slot) => {
        const paid = Object.entries(G.figureParts[slot].paid);
        if (!paid.length) return "";
        return `<div class="sect"><h3>${SLOT_LABEL[slot]}</h3><div class="grid">${paid
          .map(([value, price]) => {
            const own = A.owns(slot, value),
              id = G.figureItem(slot, value),
              preview = { ...f, [slot]: value, ...(slot === "hair" || slot === "hairC" ? { hat: "none" } : {}) };
            return `<div class="item${own ? " own" : ""}"><div class="pv">${FIG.svg(preview, 58)}</div><b>${esc(G.figureNames[slot]?.[value] || value)}</b>
              <button class="btn small" type="button" data-buy="${esc(id)}" ${own ? "disabled" : ""}>${own ? "Gehört dir" : `<span class="token" style="width:14px;height:14px"></span>${fmt(price)}`}</button></div>`;
          })
          .join("")}</div></div>`;
      })
      .join("");
    const box = openDialog("shop", "shop", `<div class="box">
      <button class="x" data-close aria-label="Schließen">${ICON.x}</button>
      <div class="head"><h2>Laden</h2><span class="coins"><span class="token"></span><span data-coins>${fmt(coinsOf())}</span></span></div>
      <p style="color:var(--ink-2);margin-top:6px">Alles hier ist nur fürs Aussehen. Keine gekauften Vorteile im Spiel.</p>
      <div class="sect" id="soundSect"></div>
      ${figSect}</div>`);
    paintSounds(box);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-buy]");
      if (!b || b.disabled) return;
      const item = G.items.find((i) => i.id === b.dataset.buy);
      if (!item) return;
      if (coinsOf() < item.price) return toast("Dafür fehlen dir noch " + fmt(item.price - coinsOf()) + " Coins.", true);
      b.classList.add("busy");
      A.buy(item.id)
        .then(() => {
          toast(item.name + " gehört jetzt dir");
          openShop(section);
        })
        .catch((err) => toast(errorText(err), true))
        .finally(() => b.classList.remove("busy"));
    });
    if (section === "sounds") box.querySelector("#soundSect")?.scrollIntoView({ block: "start" });
  }
  A.openShop = openShop;

  /* ---------- Soundboard ---------- */
  function paintSounds(box) {
    const el = box.querySelector("#soundSect");
    if (!el) return;
    const p = A.profile;
    const rows = [];
    for (let slot = 1; slot <= 6; slot++) {
      const own = G.owns(p, "sound-" + slot),
        item = G.items.find((i) => i.id === "sound-" + slot),
        sound = p.sounds?.[slot],
        prevOwn = slot === 1 || G.owns(p, "sound-" + (slot - 1));
      if (!own && !prevOwn) continue;
      rows.push(`<div class="slot"><span style="font-size:22px">${own && sound ? esc(sound.emoji || "🎵") : "🔒"}</span>
        <span class="n"><b>Slot ${slot}${sound ? " · " + esc(sound.name) : ""}</b><small>${own ? (sound ? Math.round(sound.duration * 10) / 10 + " s" : "leer, MP3 bis 5 s und 500 KB") : "noch nicht freigeschaltet"}</small></span>
        ${own ? `<select data-emoji="${slot}" aria-label="Emoji für Slot ${slot}">${G.soundEmojis.map((em) => `<option ${em === (sound?.emoji || "🎵") ? "selected" : ""}>${em}</option>`).join("")}</select><button class="btn small quiet" type="button" data-upload="${slot}">${sound ? "Ersetzen" : "MP3 hochladen"}</button>` : `<button class="btn small" type="button" data-buy="sound-${slot}"><span class="token" style="width:14px;height:14px"></span>${fmt(item.price)}</button>`}</div>`);
    }
    el.innerHTML = `<h3>Soundboard</h3><div class="slots">${rows.join("")}</div><input type="file" accept="audio/mpeg,.mp3" hidden data-file>`;
    const file = el.querySelector("[data-file]");
    let target = 0;
    el.querySelectorAll("[data-upload]").forEach((b) =>
      b.addEventListener("click", () => {
        target = Number(b.dataset.upload);
        file.value = "";
        file.click();
      }),
    );
    el.querySelectorAll("[data-emoji]").forEach((s) =>
      s.addEventListener("change", async () => {
        const slot = Number(s.dataset.emoji);
        try {
          if (A.profile.sounds?.[slot]) {
            const r = await api("/api/sounds/" + slot, "PATCH", { emoji: s.value });
            await adopt(r.profile, true);
          }
        } catch (e) {
          toast(errorText(e), true);
        }
      }),
    );
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f || !target) return;
      if (f.size > 500000) return toast("Die Datei ist größer als 500 KB.", true);
      const emoji = el.querySelector(`[data-emoji="${target}"]`)?.value || "🎵";
      const name = f.name.replace(/\.mp3$/i, "").slice(0, 40) || "Mein Sound";
      try {
        const r = await api("/api/sounds/" + target + "?name=" + encodeURIComponent(name) + "&emoji=" + encodeURIComponent(emoji), "PUT", new Blob([f], { type: "audio/mpeg" }));
        await adopt(r.profile, true);
        toast("Sound gespeichert");
        paintSounds(box);
      } catch (e) {
        toast(errorText(e), true);
      }
    });
  }
  A.soundSlots = () => {
    const p = A.profile;
    if (!p) return [];
    const out = [];
    for (let slot = 1; slot <= 6; slot++) if (G.owns(p, "sound-" + slot) && p.sounds?.[slot]) out.push({ slot, ...p.sounds[slot] });
    return out;
  };
  let board = null;
  socket.on("sound:play", (packet) => {
    if (!SFX.on || !packet?.url) return;
    board?.pause();
    board = new Audio(packet.url);
    board.volume = 0.55;
    board.play().catch(() => toast("Tipp einmal auf die Seite, damit Sounds spielen dürfen."));
    const playing = board;
    setTimeout(() => playing.pause(), 5000);
    const who = S.room?.players.find((p) => p.id === packet.id)?.name;
    if (who) toast(who + ": " + (packet.emoji || "🎵") + " " + (packet.name || ""));
  });

  /* ---------- Idee vorschlagen ---------- */
  A.openIdea = () => {
    const box = openDialog("idea", "acc", `<form class="box panel" novalidate>
      <button class="x" type="button" data-close aria-label="Schließen">${ICON.x}</button>
      <h2>Idee vorschlagen</h2><p class="sub">Ein Spiel, ein Trick, etwas, das nervt? Wir lesen alles.</p>
      <label class="field"><span>Kurz in einem Satz</span><input name="title" maxlength="100" required autofocus></label>
      <label class="field"><span>Beschreibung</span><textarea name="body" maxlength="2400" required></textarea></label>
      <p class="err" role="alert" hidden></p>
      <button class="btn big" type="submit">Abschicken</button></form>`);
    const form = box.querySelector("form");
    const requestId = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36) + "-gig-idea-request").slice(0, 80);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      attempt(box, form.querySelector("[type=submit]"), async () => {
        const title = form.title.value.trim(),
          body = form.body.value.trim();
        if (title.length < 4 || body.length < 10) throw new Error("Bitte einen Titel und mindestens zehn Zeichen Beschreibung.");
        const headers = { "Content-Type": "application/json" };
        if (A.user?.emailVerified) headers.Authorization = "Bearer " + (await GiGFirebase.getIdToken(A.user));
        const res = await fetch("/api/feedback", {
          method: "POST",
          headers,
          body: JSON.stringify({ type: "idea", requestId, title, body, context: { version: "13", game: S.room?.selected || "", phase: S.room?.phase || "menu", language: "de", connected: socket.connected } }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) throw new Error(data.error || "Senden hat nicht geklappt.");
        closeDialog();
        toast("Danke! Deine Idee ist angekommen.");
      });
    });
  };

  /* ---------- Kontoknopf oben ---------- */
  function paintAccountSlots() {
    document.querySelectorAll("[data-account-slot]").forEach((slot) => {
      const shown = A.profile || A.cached;
      if (shown) {
        slot.innerHTML = `<button class="acct" type="button" data-acct>${FIG.svg(A.figure(), 26)}<span><b>${esc(shown.username)}</b><small><span class="token"></span><span class="num">${fmt(Number(shown.coins) || 0)}</span></small></span></button>`;
      } else if (slot.closest(".lobby")) {
        slot.innerHTML = `<button class="btn small quiet" type="button" data-login>Anmelden</button>`;
      } else {
        slot.innerHTML = `<span style="display:flex;gap:6px;align-items:center"><button class="link-btn hide-s" type="button" data-login>Anmelden</button><button class="btn small" type="button" data-register>Konto erstellen</button></span>`;
      }
    });
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-acct]")) A.cached ? A.ready.then(() => openAccount()) : openAccount("profile");
    else if (e.target.closest("[data-login]")) openAccount("login");
    else if (e.target.closest("[data-register]")) openAccount("register");
  });
  S.on("account", paintAccountSlots);
  paintAccountSlots();
})();
