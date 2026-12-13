/* Dub Duell: Clip hören, nachsprechen, vergleichen. Der Server wertet die Aufnahmen
   (Lautstärkeverlauf, Tonhöhe relativ zur eigenen Stimme, Timing), der Client nimmt
   auf, spielt ab und zeigt die Tonspuren nebeneinander. */
(() => {
  "use strict";
  const S = window.GiG.client,
    { $, esc, toast, rpc, socket, ICON } = S,
    SFX = window.GiGSfx,
    FIG = window.GiGFigure;
  const RATE = 8000,
    MAX_SEC = 6;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const meId = () => socket.id;

  /* ---------- Audio ---------- */
  let ac = null,
    out = null;
  function audio() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      out = ac.createGain();
      out.gain.value = 0.9;
      out.connect(ac.destination);
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }
  addEventListener("pointerdown", () => ac && audio(), { capture: true });
  const bytesOf = (b) => (b instanceof ArrayBuffer ? new Uint8Array(b) : b?.type === "Buffer" ? new Uint8Array(b.data) : b instanceof Uint8Array ? b : new Uint8Array(b || []));
  function floats(bytes) {
    bytes = bytesOf(bytes);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      f = new Float32Array(Math.floor(bytes.byteLength / 2));
    for (let i = 0; i < f.length; i++) f[i] = v.getInt16(i * 2, true) / 32768;
    return f;
  }
  // 8 kHz auf die Rate des Geräts hochrechnen: Safari kennt keine 8-kHz-Puffer.
  function bufferOf(bytes) {
    const c = audio();
    if (!c) return null;
    const src = floats(bytes),
      k = c.sampleRate / RATE,
      b = c.createBuffer(1, Math.max(1, Math.floor(src.length * k)), c.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const at = i / k,
        j = Math.floor(at),
        t = at - j;
      d[i] = (src[j] || 0) * (1 - t) + (src[j + 1] || 0) * t;
    }
    return b;
  }
  let voices = [];
  function stopAll() {
    for (const v of voices)
      try {
        v.stop();
      } catch {}
    voices = [];
  }
  // delayMs > 0 startet später, < 0 springt in den Clip hinein (kam zu spät an).
  function play(bytes, delayMs = 0) {
    const c = audio(),
      b = bytes && bufferOf(bytes);
    if (!c || !b) return null;
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(out);
    const offset = Math.max(0, -delayMs / 1000);
    if (offset >= b.duration) return null;
    s.start(c.currentTime + Math.max(0, delayMs / 1000), offset);
    voices.push(s);
    s.onended = () => (voices = voices.filter((x) => x !== s));
    return s;
  }
  function toPCM(samples, rate, maxSec = MAX_SEC) {
    const length = Math.min(RATE * maxSec, Math.floor((samples.length / rate) * RATE)),
      bytes = new Uint8Array(length * 2),
      view = new DataView(bytes.buffer);
    for (let i = 0; i < length; i++) {
      const at = (i * rate) / RATE,
        j = Math.floor(at),
        t = at - j,
        v = (samples[j] || 0) * (1 - t) + (samples[Math.min(j + 1, samples.length - 1)] || 0) * t;
      view.setInt16(i * 2, Math.round(clamp(v, -1, 1) * 32767), true);
    }
    return bytes;
  }
  // Hüllkurve für die Tonspur-Bilder; Stille am Anfang und Ende weg, damit Takes vergleichbar liegen.
  function envelope(bytes, n = 120) {
    const f = floats(bytes);
    if (!f.length) return { bars: new Array(n).fill(0), from: 0, to: 0 };
    const win = 160,
      rms = [];
    for (let i = 0; i + win <= f.length; i += win) {
      let s = 0;
      for (let j = 0; j < win; j++) s += f[i + j] * f[i + j];
      rms.push(Math.sqrt(s / win));
    }
    const peak = Math.max(...rms, 1e-6);
    let a = rms.findIndex((x) => x > peak * 0.12),
      b = rms.length - 1;
    while (b > a && rms[b] < peak * 0.12) b--;
    if (a < 0) a = 0;
    const part = rms.slice(Math.max(0, a - 1), b + 2),
      bars = [];
    for (let i = 0; i < n; i++) {
      const x = part[Math.floor((i / n) * part.length)] || 0;
      bars.push(Math.sqrt(x / peak));
    }
    return { bars, from: (Math.max(0, a - 1) * win) / RATE, to: ((b + 2) * win) / RATE };
  }

  /* ---------- Mikrofon ---------- */
  let cap = null;
  async function startCapture(onLevel) {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Error("Das Mikrofon geht nur über eine sichere Adresse (https).");
    const c = audio();
    if (!c?.audioWorklet) throw Error("Dieser Browser kann nicht aufnehmen. Bitte einen aktuellen Browser nehmen.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    if (!c.__worklet) {
      await c.audioWorklet.addModule("/recorder-worklet.js");
      c.__worklet = true;
    }
    const source = c.createMediaStreamSource(stream),
      node = new AudioWorkletNode(c, "gig-recorder"),
      mute = c.createGain();
    mute.gain.value = 0;
    const me = { stream, source, node, mute, chunks: [], size: 0, rate: c.sampleRate };
    node.port.onmessage = (e) => {
      const chunk = new Float32Array(e.data);
      if (me.size > me.rate * (MAX_SEC + 0.2)) return;
      me.chunks.push(chunk);
      me.size += chunk.length;
      let s = 0;
      for (let i = 0; i < chunk.length; i++) s += chunk[i] * chunk[i];
      onLevel?.(Math.min(1, Math.sqrt(s / chunk.length) * 6));
    };
    source.connect(node);
    node.connect(mute).connect(c.destination);
    cap = me;
    return me;
  }
  function stopCapture() {
    const c = cap;
    cap = null;
    if (!c) return null;
    c.stream.getTracks().forEach((t) => t.stop());
    try {
      c.source.disconnect();
      c.node.disconnect();
      c.mute.disconnect();
      c.node.port.close();
    } catch {}
    const all = new Float32Array(c.size);
    let at = 0;
    for (const ch of c.chunks) {
      all.set(ch, at);
      at += ch.length;
    }
    return toPCM(all, c.rate);
  }
  addEventListener("pagehide", () => stopCapture());

  /* ---------- Tonspur-Bild ---------- */
  // ref: Vorlage (hell), take: Aufnahme (orange). head: 0..1 Abspielposition oder null.
  function wave(canvas, ref, take, head = null) {
    const r = canvas.getBoundingClientRect(),
      dpr = Math.min(2, devicePixelRatio || 1),
      W = Math.max(10, Math.round(r.width)),
      H = Math.max(10, Math.round(r.height));
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const mid = H / 2,
      draw = (env, color, w, scale) => {
        if (!env) return;
        const n = env.bars.length,
          step = W / n;
        g.fillStyle = color;
        env.bars.forEach((v, i) => {
          const h = Math.max(2, v * (H / 2 - 4) * scale);
          g.beginPath();
          g.roundRect(i * step + (step - w) / 2, mid - h, w, h * 2, w / 2);
          g.fill();
        });
      };
    draw(ref, "rgba(255,248,236,.28)", Math.max(2, W / 120 - 1.5), 1);
    draw(take, "#e8662c", Math.max(1.5, W / 120 - 3.2), 0.92);
    if (head != null) {
      g.fillStyle = "#fff8ec";
      g.fillRect(clamp(head, 0, 1) * W - 1, 6, 2, H - 12);
    }
  }

  /* ---------- Spiel-Ansicht ---------- */
  const root = document.createElement("div");
  root.className = "game dub";
  root.id = "dub";
  root.setAttribute("aria-label", "Dub Duell");
  root.innerHTML = `<div class="dstage">
      <p class="eyebrow" id="dTake"></p>
      <h2 id="dTitle"></h2>
      <div class="dwave"><canvas id="dWave"></canvas><span class="dleg"><i class="r"></i>Vorlage<i class="t"></i><span id="dLegT">Deine Aufnahme</span></span></div>
      <div class="dpanel" id="dPanel"></div>
      <div class="dtime"><div class="bar"><i id="dBar"></i></div><span id="dTime"></span></div>
    </div>
    <div class="dcast" id="dCast"></div>`;
  document.body.append(root);
  const canvasEl = $("dWave");

  let active = false,
    roundId = null,
    snaps = [],
    view = null,
    phase = null,
    take = -1,
    refPcm = null,
    refEnv = null,
    myPcm = null,
    myEnv = null,
    submitted = false,
    recState = "idle", // idle | count | rec | done
    level = 0,
    recEndAt = 0,
    audios = new Map(),
    scheduled = new Set(),
    headOf = null,
    raf = 0,
    panelKey = "",
    revealShown = -1,
    autoSent = false;

  function logicalNow() {
    const s = snaps[snaps.length - 1];
    return s ? s.serverNow + (performance.now() - s.at) : 0;
  }
  const nameOf = (id) => S.room?.players.find((p) => p.id === id)?.name || "?";
  const figOf = (id) => S.room?.players.find((p) => p.id === id)?.avatar?.figure;

  function sync() {
    const room = S.room,
      on = !!room && room.round?.game === "dub" && ["countdown", "playing", "results"].includes(room.phase);
    if (on && (!active || room.round.id !== roundId)) start(room);
    else if (!on && active) stop();
  }
  function start(room) {
    active = true;
    roundId = room.round.id;
    snaps = [];
    view = null;
    phase = null;
    take = -1;
    resetTake();
    root.classList.add("on");
    document.body.classList.add("in-game");
    $("dTitle").textContent = room.round.meta?.name || "Dub Duell";
    $("dTake").textContent = "Gleich geht’s los";
    $("dPanel").innerHTML = `<p class="dmsg">Hör gut zu: Gleich kommt der Clip.</p>`;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    active = false;
    roundId = null;
    root.classList.remove("on");
    if (!document.querySelector(".game.on")) document.body.classList.remove("in-game");
    cancelAnimationFrame(raf);
    stopCapture();
    stopAll();
  }
  function resetTake() {
    refPcm = refEnv = myPcm = myEnv = null;
    submitted = autoSent = false;
    recState = "idle";
    audios = new Map();
    scheduled = new Set();
    headOf = null;
    panelKey = "";
    stopCapture();
    stopAll();
  }
  S.on("room", sync);
  S.on("left", () => active && stop());
  S.on("state", (packet) => {
    if (!active || packet?.roundId !== roundId || !packet.data || packet.data.playlist === undefined) return;
    snaps.push({ at: performance.now(), serverNow: packet.serverNow });
    if (snaps.length > 20) snaps.shift();
    view = packet.data;
    if (view.take !== take) {
      take = view.take;
      resetTake();
      loadReference();
    }
    if (view.phase !== phase) enterPhase(view.phase);
    if (view.players[meId()]?.submitted) submitted = true;
    paintCast();
  });

  async function fetchAudio(id, reference = false) {
    const key = reference ? "ref" : id;
    if (audios.has(key)) return audios.get(key);
    const want = take,
      r = await rpc("dub:audio", { roundId, id, reference, take: want });
    if (!r?.ok || want !== take || !active) return null;
    const bytes = bytesOf(r.pcm);
    audios.set(key, bytes);
    return bytes;
  }
  async function loadReference() {
    const want = take,
      pcm = await fetchAudio(null, true);
    if (!pcm || want !== take) return;
    refPcm = pcm;
    refEnv = envelope(pcm);
    if (phase === "listen") play(refPcm, 300);
  }

  function enterPhase(p) {
    const was = phase;
    phase = p;
    panelKey = "";
    if (p === "listen") {
      $("dTake").textContent = view.rounds > 1 ? `Clip ${view.take + 1} von ${view.rounds} · Zuhören` : "Zuhören";
      $("dTitle").textContent = view.name;
      if (refPcm) play(refPcm, 300);
      SFX.open?.();
    }
    if (p === "record") {
      $("dTake").textContent = "Jetzt du";
      SFX.go?.();
    }
    if (p === "playback") {
      stopCapture();
      if (recState === "count" || recState === "rec") recState = myPcm ? "done" : "idle";
      stopAll();
      $("dTake").textContent = "Alle Versionen";
      schedulePlayback();
    }
    if (p === "vote") {
      $("dTake").textContent = "Abstimmen";
      stopAll();
    }
    if (p === "reveal") {
      $("dTake").textContent = "Auswertung";
      stopAll();
      SFX.win?.();
    }
    if (was === "record" && p !== "record") stopCapture();
  }
  async function schedulePlayback() {
    const list = view.playlist || [];
    await Promise.all(list.map((x) => fetchAudio(x.id)));
    if (phase !== "playback") return;
    for (const x of list) {
      if (scheduled.has(x.id)) continue;
      const bytes = audios.get(x.id);
      if (!bytes) continue;
      scheduled.add(x.id);
      play(bytes, x.at - logicalNow());
    }
  }

  /* ---------- Aufnehmen ---------- */
  async function record() {
    if (phase !== "record" || submitted || recState === "count" || recState === "rec") return;
    stopAll();
    recState = "count";
    panelKey = "";
    try {
      await startCapture((v) => (level = v));
    } catch (e) {
      recState = myPcm ? "done" : "idle";
      panelKey = "";
      return toast(e?.name === "NotAllowedError" ? "Mikrofon nicht freigegeben. Erlaube es in der Adresszeile und versuch’s nochmal." : e.message || "Mikrofon geht gerade nicht.", true);
    }
    // Kurzer Einzähler, damit der Anfang nicht abgeschnitten wird
    for (const n of [3, 2, 1]) {
      if (recState !== "count" || phase !== "record") return;
      countShown = n;
      panelKey = "";
      SFX.count?.(false);
      await new Promise((r) => setTimeout(r, 600));
    }
    if (recState !== "count" || phase !== "record") return;
    cap.chunks = [];
    cap.size = 0;
    recState = "rec";
    recEndAt = performance.now() + Math.min(MAX_SEC, (view.duration || 4) + 1.2) * 1000;
    panelKey = "";
  }
  let countShown = 3;
  function finishRecording() {
    const pcm = stopCapture();
    if (!pcm || pcm.length < 3200) {
      recState = myPcm ? "done" : "idle";
      panelKey = "";
      return toast("Zu kurz. Nimm den Satz nochmal auf.", true);
    }
    myPcm = pcm;
    myEnv = envelope(pcm);
    recState = "done";
    panelKey = "";
  }
  async function submit() {
    if (!myPcm || submitted || phase !== "record") return;
    const r = await rpc("input", { roundId, action: "record", pcm: myPcm, take });
    if (r?.ok) {
      submitted = true;
      SFX.ready?.();
    } else toast(r?.error || "Die Aufnahme kam nicht an. Nochmal versuchen.", true);
    panelKey = "";
  }
  async function vote(id) {
    const r = await rpc("input", { roundId, action: "vote", id });
    if (!r?.ok) toast("Stimme ging nicht.", true);
    else SFX.pick?.(3);
  }

  /* ---------- Panel je Phase ---------- */
  function paintPanel(now) {
    const me = view.players[meId()],
      key = [phase, recState, submitted, countShown, view.voted, view.voteCount, view.lastTake?.clip, !!myPcm, !!refPcm].join("|");
    if (key === panelKey) return;
    panelKey = key;
    const el = $("dPanel");
    let h = "";
    if (phase === "listen") {
      h = `<p class="dmsg">Hör dir den Clip genau an: Betonung, Höhen und Tiefen, Tempo.</p>
        <button class="btn quiet" type="button" data-ref>${ICON.play}<span>Nochmal hören</span></button>`;
    } else if (phase === "record") {
      if (submitted) h = `<p class="dmsg big">${ICON.check} Abgegeben</p><p class="dmsg">Gleich hört ihr alle Versionen.</p>`;
      else if (recState === "count") h = `<div class="dcount">${countShown}</div><p class="dmsg">Gleich sprechen …</p>`;
      else if (recState === "rec") h = `<button class="drec on" type="button" data-stop aria-label="Aufnahme stoppen"><span class="lvl" id="dLvl"></span><i></i></button><p class="dmsg">Sprich jetzt. Tippen beendet.</p>`;
      else if (recState === "done")
        h = `<div class="drow"><button class="btn quiet" type="button" data-mine>${ICON.play}<span>Anhören</span></button><button class="btn quiet" type="button" data-again><span>Nochmal</span></button><button class="btn" type="button" data-send><span>Abschicken</span></button></div>
          <p class="dmsg small">Wenn die Zeit abläuft, wird deine letzte Aufnahme abgeschickt.</p>`;
      else
        h = `<button class="drec" type="button" data-rec aria-label="Aufnahme starten"><i></i></button>
          <div class="drow"><button class="btn quiet" type="button" data-ref>${ICON.play}<span>Vorlage</span></button></div>
          <p class="dmsg small">Kopfhörer helfen: Dann hört das Mikro die Vorlage nicht mit.</p>`;
    } else if (phase === "playback") {
      h = `<p class="dmsg" id="dNow">Gleich geht’s los …</p>`;
    } else if (phase === "vote") {
      const list = (view.playlist || []).filter((x) => x.id !== meId());
      h = view.voted
        ? `<p class="dmsg big">${ICON.check} Stimme abgegeben</p><p class="dmsg">${view.voteCount} haben abgestimmt.</p>`
        : `<p class="dmsg">Welche Version war am lustigsten? Deine eigene geht nicht.</p><div class="dvote">${list
            .map((x) => `<div class="dv"><span class="f">${FIG.svg(figOf(x.id), 40)}</span><b>${esc(nameOf(x.id))}</b><button class="btn quiet sm" type="button" data-hear="${esc(x.id)}" aria-label="${esc(nameOf(x.id))} anhören">${ICON.play}</button><button class="btn sm" type="button" data-vote="${esc(x.id)}">Stimme</button></div>`)
            .join("")}</div>`;
    } else if (phase === "reveal") {
      const t = view.lastTake,
        rows = (t?.rows || [])
          .map((r) => ({ ...r, p: view.players[r.id] }))
          .sort((a, b) => b.score + b.bonus - (a.score + a.bonus));
      h = `<div class="drev">${rows
        .map(
          (r, i) => `<div class="dr${r.id === meId() ? " me" : ""}" style="--d:${i * 0.12}s"><span class="n">${i + 1}.</span><span class="f">${FIG.svg(figOf(r.id), 34)}</span><b>${esc(nameOf(r.id))}</b>
            <span class="mx"><span>Betonung <i style="--v:${r.p?.delivery || 0}%"></i></span><span>Timing <i style="--v:${r.p?.timing || 0}%"></i></span></span>
            ${r.bonus ? `<span class="crowd">+${r.bonus} Publikum</span>` : ""}<span class="pts" data-to="${r.score + r.bonus}">0</span></div>`,
        )
        .join("")}</div>${t?.best ? `<p class="dmsg small" id="dBest">Gleich: der beste Take von ${esc(nameOf(t.best))}</p>` : `<p class="dmsg small">Niemand hat aufgenommen.</p>`}`;
    }
    el.innerHTML = h;
    S.paintIcons?.(el);
    if (phase === "reveal") countUp(el);
  }
  function countUp(el) {
    const start = performance.now();
    el.querySelectorAll(".pts").forEach((n, i) => {
      const to = Number(n.dataset.to) || 0;
      const step = () => {
        const t = clamp((performance.now() - start - i * 120) / 1400, 0, 1),
          e = 1 - (1 - t) ** 3;
        n.textContent = Math.round(to * e);
        if (t < 1 && active) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  $("dPanel").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    audio();
    if (b.dataset.ref !== undefined) {
      stopAll();
      if (refPcm) play(refPcm);
    } else if (b.dataset.rec !== undefined) record();
    else if (b.dataset.stop !== undefined) {
      if (recState === "rec") finishRecording();
    } else if (b.dataset.mine !== undefined) {
      stopAll();
      if (myPcm) play(myPcm);
    } else if (b.dataset.again !== undefined) {
      myPcm = myEnv = null;
      recState = "idle";
      panelKey = "";
      record();
    } else if (b.dataset.send !== undefined) submit();
    else if (b.dataset.hear) {
      stopAll();
      const bytes = await fetchAudio(b.dataset.hear);
      if (bytes) play(bytes);
    } else if (b.dataset.vote) vote(b.dataset.vote);
  });

  /* ---------- Mitspieler-Leiste ---------- */
  let castKey = "";
  function paintCast() {
    if (!view) return;
    const ids = Object.keys(view.players);
    const key = ids.map((id) => [id, view.players[id].submitted, view.players[id].total, headOf === id].join()).join() + phase;
    if (key === castKey) return;
    castKey = key;
    $("dCast").innerHTML = ids
      .map((id) => {
        const p = view.players[id],
          st = phase === "record" || phase === "listen" ? (p.submitted ? `<em class="ok">${ICON.check}</em>` : phase === "record" ? `<em class="wait">…</em>` : "") : "";
        return `<div class="dc${id === meId() ? " me" : ""}${headOf === id ? " live" : ""}"><span class="f">${FIG.svg(figOf(id), 42)}</span><b>${esc(nameOf(id))}</b>${st}<small>${p.total} P.</small></div>`;
      })
      .join("");
    S.paintIcons?.($("dCast"));
  }

  /* ---------- Schleife ---------- */
  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    if (!view) return;
    const now = logicalNow();
    // Aufnahme automatisch beenden
    if (recState === "rec") {
      const lv = $("dLvl");
      if (lv) lv.style.transform = `scale(${1 + level * 0.9})`;
      if (performance.now() >= recEndAt) finishRecording();
    }
    // Kurz vor Schluss die letzte Aufnahme abschicken
    if (phase === "record" && !submitted && !autoSent && myPcm && now > view.recordUntil - 1500) {
      autoSent = true;
      submit();
    }
    // Zeitleiste
    const span =
      phase === "listen"
        ? [view.recordAt - (S.room?.settings?.dub?.listen || 8) * 1000, view.recordAt, "Aufnahme in"]
        : phase === "record"
          ? [view.recordAt, view.recordUntil, "Noch"]
          : phase === "vote"
            ? [view.voteUntil - 12000, view.voteUntil, "Abstimmung noch"]
            : null;
    const tl = root.querySelector(".dtime");
    tl.hidden = !span;
    if (span) {
      const left = Math.max(0, span[1] - now);
      $("dBar").style.transform = `scaleX(${clamp(left / Math.max(1, span[1] - span[0]), 0, 1)})`;
      $("dTime").textContent = `${span[2]} ${Math.ceil(left / 1000)} s`;
    }
    // Was gerade läuft: Wiedergabe-Liste oder bester Take
    let headPos = null,
      showTake = myEnv,
      label = "Deine Aufnahme";
    headOf = null;
    if (phase === "playback") {
      const cur = (view.playlist || []).find((x) => now >= x.at && now < x.at + x.duration * 1000);
      if (cur) {
        headOf = cur.id;
        const bytes = audios.get(cur.id);
        if (bytes) {
          const env = envCache(cur.id, bytes);
          showTake = env;
          headPos = (now - cur.at) / (cur.duration * 1000);
        }
        label = cur.id === meId() ? "Deine Aufnahme" : nameOf(cur.id);
      }
      const n = $("dNow");
      if (n) n.innerHTML = cur ? `Jetzt: <b>${esc(nameOf(cur.id))}</b>` : (view.playlist || []).length ? "Nächste Version …" : "Niemand hat aufgenommen.";
    } else if (phase === "reveal" && view.lastTake?.best) {
      const t = view.lastTake,
        bytes = audios.get(t.best);
      if (!bytes) fetchAudio(t.best);
      else {
        showTake = envCache(t.best, bytes);
        label = "Bester Take: " + nameOf(t.best);
        const dur = floats(bytes).length / RATE;
        if (!scheduled.has("best:" + t.clip) && t.replayAt) {
          scheduled.add("best:" + t.clip);
          play(bytes, t.replayAt - now);
        }
        if (now >= t.replayAt && now < t.replayAt + dur * 1000) {
          headOf = t.best;
          headPos = (now - t.replayAt) / (dur * 1000);
          const b = $("dBest");
          if (b) b.innerHTML = `Bester Take: <b>${esc(nameOf(t.best))}</b>`;
        }
      }
    } else if (phase === "vote") showTake = null;
    $("dLegT").textContent = label;
    root.classList.toggle("has-take", !!showTake);
    wave(canvasEl, refEnv, showTake, headPos);
    paintPanel(now);
    paintCast();
  }
  const envs = new Map();
  function envCache(id, bytes) {
    const key = take + ":" + id;
    if (!envs.has(key)) envs.set(key, envelope(bytes));
    if (envs.size > 40) envs.delete(envs.keys().next().value);
    return envs.get(key);
  }

  /* ---------- Clips in der Lobby ---------- */
  let imported = null;
  function clipDialog() {
    const host = S.isHost();
    const wrap = S.openDialog(
      "dub-clips",
      "dclips",
      `<div class="box panel"><button class="x" type="button" data-close aria-label="Schließen">${ICON.x}</button>
        <h2>Clips für Dub Duell</h2><p class="sub">Kurze Sätze bis 6 Sekunden. Jeder Clip kommt einmal dran, bis ihr den Stapel wieder freigebt.</p>
        <div class="clist" id="cList"></div>
        ${host ? `<div class="cadd">
          <label class="btn quiet"><input type="file" accept="audio/*" id="cFile" hidden><span>Audiodatei wählen</span></label>
          <button class="btn quiet" type="button" id="cRec"><span>Selbst aufnehmen</span></button>
        </div>
        <div class="cedit" id="cEdit" hidden>
          <canvas id="cWave"></canvas>
          <label class="crange">Start <input type="range" id="cStart" min="0" max="1" step="0.05" value="0"><output id="cStartV">0,0 s</output></label>
          <label class="crange">Länge <input type="range" id="cLen" min="0.5" max="6" step="0.1" value="4"><output id="cLenV">4,0 s</output></label>
          <input class="cname" id="cName" maxlength="55" placeholder="Name des Clips">
          <div class="drow"><button class="btn quiet" type="button" id="cHear">${ICON.play}<span>Anhören</span></button><button class="btn" type="button" id="cAdd"><span>Hinzufügen</span></button></div>
        </div>` : `<p class="sub">Clips fügt der Host hinzu.</p>`}
      </div>`,
      () => {
        stopAll();
        if (cap) stopCapture();
        imported = null;
      },
    );
    paintClipList(wrap);
    if (!host) return;
    const q = (s) => wrap.querySelector(s);
    const recBtn = q("#cRec");
    const cut = () => {
      if (!imported) throw Error("Wähl zuerst eine Datei oder nimm etwas auf.");
      const start = Number(q("#cStart").value) || 0,
        len = Math.min(MAX_SEC, Number(q("#cLen").value) || 4, imported.duration - start);
      if (len < 0.3) throw Error("Der Ausschnitt ist zu kurz.");
      const from = Math.floor(start * imported.rate),
        part = imported.samples.subarray(from, from + Math.floor(len * imported.rate));
      return toPCM(part, imported.rate);
    };
    const redraw = () => {
      if (!imported) return;
      const start = Number(q("#cStart").value) || 0,
        len = Number(q("#cLen").value) || 4;
      q("#cStartV").textContent = start.toFixed(1).replace(".", ",") + " s";
      q("#cLenV").textContent = len.toFixed(1).replace(".", ",") + " s";
      // Ganze Datei als Hüllkurve, Ausschnitt hervorgehoben
      const c = q("#cWave"),
        r = c.getBoundingClientRect(),
        dpr = Math.min(2, devicePixelRatio || 1);
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      const g = c.getContext("2d"),
        W = r.width,
        H = r.height,
        n = 140,
        s = imported.samples,
        per = Math.max(1, Math.floor(s.length / n));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const a = start / imported.duration,
        b = Math.min(1, (start + len) / imported.duration);
      g.fillStyle = "rgba(232,102,44,.14)";
      g.fillRect(a * W, 0, (b - a) * W, H);
      for (let i = 0; i < n; i++) {
        let m = 0;
        for (let j = i * per; j < (i + 1) * per && j < s.length; j += 4) m = Math.max(m, Math.abs(s[j]));
        const h = Math.max(1.5, Math.sqrt(m) * (H / 2 - 4)),
          x = (i / n) * W;
        g.fillStyle = i / n >= a && i / n < b ? "#e8662c" : "rgba(43,31,23,.3)";
        g.fillRect(x, H / 2 - h, W / n - 1, h * 2);
      }
    };
    const loadSamples = (samples, rate, name) => {
      imported = { samples, rate, duration: samples.length / rate };
      q("#cEdit").hidden = false;
      q("#cStart").max = Math.max(0, imported.duration - 0.5).toFixed(2);
      q("#cStart").value = 0;
      q("#cLen").value = Math.min(MAX_SEC, imported.duration).toFixed(1);
      q("#cName").value = name;
      requestAnimationFrame(redraw);
    };
    q("#cFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 15 * 1024 * 1024) return toast("Bitte eine Datei unter 15 MB.", true);
      try {
        const c = audio(),
          buf = await c.decodeAudioData(await file.arrayBuffer());
        const mono = new Float32Array(buf.length);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const d = buf.getChannelData(ch);
          for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels;
        }
        loadSamples(mono, buf.sampleRate, file.name.replace(/\.[^.]+$/, "").slice(0, 55));
      } catch {
        toast("Diese Datei kann der Browser nicht lesen. MP3 oder WAV gehen am besten.", true);
      }
    });
    recBtn.addEventListener("click", async () => {
      if (cap) {
        const pcm = stopCapture();
        recBtn.classList.remove("on");
        recBtn.querySelector("span").textContent = "Selbst aufnehmen";
        if (pcm) loadSamples(floats(pcm), RATE, "Clip von " + (S.me()?.name || "mir"));
        return;
      }
      try {
        stopAll();
        await startCapture();
        recBtn.classList.add("on");
        recBtn.querySelector("span").textContent = "Stopp";
        setTimeout(() => cap && recBtn.click(), MAX_SEC * 1000);
      } catch (e) {
        toast(e?.name === "NotAllowedError" ? "Mikrofon nicht freigegeben." : e.message, true);
      }
    });
    q("#cStart").addEventListener("input", redraw);
    q("#cLen").addEventListener("input", redraw);
    q("#cHear").addEventListener("click", () => {
      try {
        stopAll();
        play(cut());
      } catch (e) {
        toast(e.message, true);
      }
    });
    q("#cAdd").addEventListener("click", async () => {
      try {
        const r = await rpc("dub:clip", { pcm: cut(), name: q("#cName").value.trim() || "Eigener Clip" });
        if (!r.ok) throw Error(r.error || "Clip nicht übernommen.");
        SFX.ready?.();
        imported = null;
        q("#cEdit").hidden = true;
        q("#cFile").value = "";
      } catch (e) {
        toast(e.message, true);
      }
    });
    wrap.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-cl]");
      if (!b) return;
      const id = b.dataset.id,
        a = b.dataset.cl;
      const r = await rpc("dub:pool", a === "reset" ? { action: "reset" } : a === "remove" ? { action: "remove", id } : { action: "toggle", id, enabled: b.getAttribute("aria-pressed") !== "true" });
      if (!r.ok) toast("Das ging gerade nicht.", true);
    });
  }
  function paintClipList(wrap) {
    const list = wrap.querySelector("#cList");
    if (!list) return;
    const clips = S.room?.clips || [],
      host = S.isHost();
    list.innerHTML = clips.length
      ? clips
          .map(
            (c) => `<div class="ci${c.enabled ? "" : " off"}${c.used ? " used" : ""}"><b>${esc(c.name)}</b><small>${c.duration.toFixed(1).replace(".", ",")} s${c.used ? " · schon gespielt" : ""}</small>
            ${host ? `<button class="tog" type="button" data-cl="toggle" data-id="${esc(c.id)}" aria-pressed="${c.enabled}" aria-label="${esc(c.name)} ${c.enabled ? "aus dem Stapel nehmen" : "in den Stapel legen"}"><i></i></button><button class="kick" type="button" data-cl="remove" data-id="${esc(c.id)}" aria-label="${esc(c.name)} löschen">${ICON.x}</button>` : ""}</div>`,
          )
          .join("") + (host && clips.some((c) => c.used) ? `<button class="btn quiet sm" type="button" data-cl="reset">Alle wieder freigeben</button>` : "")
      : `<p class="empty">Noch keine Clips. Lade einen kurzen Satz hoch oder nimm selbst einen auf.</p>`;
  }
  S.on("room", () => {
    const w = document.querySelector(".dlg.dclips");
    if (w) paintClipList(w);
  });
  S.openClips = clipDialog;

  // Zum Testen im Browser
  window.GiGDub = { state: () => ({ active, phase, recState, submitted, myPcm, view }) };
})();
