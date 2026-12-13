/* Dezente UI- und Spielsounds, alles synthetisch per WebAudio. Ein Schalter für alles. */
(function () {
  "use strict";
  let ctx = null,
    master = null,
    on = true;
  try {
    on = localStorage.getItem("gig-sound") !== "off";
  } catch {}
  function init() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
  }
  const ready = () => on && ctx && ctx.state === "running";
  function note(f, t = 0, vol = 0.06, dec = 0.32, type = "sine") {
    if (!ready()) return;
    const at = ctx.currentTime + t,
      o = ctx.createOscillator(),
      o2 = ctx.createOscillator(),
      g = ctx.createGain(),
      g2 = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    o2.frequency.value = f * 4.01;
    g2.gain.value = 0.18;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dec);
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(master);
    o.start(at);
    o2.start(at);
    o.stop(at + dec + 0.05);
    o2.stop(at + dec + 0.05);
  }
  function tock(f = 420, vol = 0.07, t = 0) {
    if (!ready()) return;
    const at = ctx.currentTime + t,
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(f * 1.6, at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.05);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    o.connect(g);
    g.connect(master);
    o.start(at);
    o.stop(at + 0.13);
  }
  function noise(len, from, to, vol, q = 1.2) {
    if (!ready()) return;
    const at = ctx.currentTime,
      b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * len)), ctx.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(),
      bp = ctx.createBiquadFilter(),
      g = ctx.createGain();
    src.buffer = b;
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(from, at);
    bp.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.25, len / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(at);
  }
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  let lastHover = 0;
  const SFX = {
    init,
    get on() {
      return on;
    },
    set(v) {
      on = !!v;
      try {
        localStorage.setItem("gig-sound", on ? "on" : "off");
      } catch {}
      if (on) init();
    },
    hover() {
      const t = performance.now();
      if (t - lastHover < 70) return;
      lastHover = t;
      note(1568, 0, 0.012, 0.06);
    },
    tap: () => tock(380, 0.08),
    type: (i) => note(scale[i % 6], 0, 0.045, 0.18),
    pick: (i) => {
      tock(520, 0.05);
      note(scale[(i || 0) % 6], 0.01, 0.04, 0.25);
    },
    copy: () => {
      note(783.99, 0, 0.05, 0.2);
      note(1046.5, 0.08, 0.05, 0.3);
    },
    enter: () => {
      noise(0.7, 300, 1400, 0.05);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, 0.32 + i * 0.075, 0.05, 0.5));
    },
    leave: () => {
      noise(0.7, 1400, 300, 0.05);
      [783.99, 659.25, 523.25].forEach((f, i) => note(f, 0.1 + i * 0.07, 0.04, 0.35));
    },
    open: () => note(659.25, 0, 0.04, 0.25),
    close: () => note(523.25, 0, 0.035, 0.2),
    err: () => {
      note(311, 0, 0.05, 0.18, "triangle");
      note(277, 0.09, 0.05, 0.22, "triangle");
    },
    coin: () => {
      note(1318.5, 0, 0.05, 0.15);
      note(1760, 0.07, 0.05, 0.3);
    },
    join: () => {
      note(659.25, 0, 0.04, 0.22);
      note(880, 0.08, 0.04, 0.3);
    },
    ready: () => note(783.99, 0, 0.04, 0.2),
    // Spiel
    count: (last) => note(last ? 1046.5 : 659.25, 0, 0.06, last ? 0.5 : 0.2),
    shoot: () => tock(700, 0.035),
    hit: () => {
      tock(240, 0.09);
      noise(0.12, 900, 300, 0.04, 2);
    },
    dash: () => noise(0.22, 600, 2200, 0.035, 1.5),
    fall: () => {
      if (!ready()) return;
      const at = ctx.currentTime,
        o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(520, at);
      o.frequency.exponentialRampToValueAtTime(90, at + 0.55);
      g.gain.setValueAtTime(0.06, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      o.connect(g);
      g.connect(master);
      o.start(at);
      o.stop(at + 0.62);
    },
    crumble: () => noise(0.5, 260, 120, 0.05, 0.8),
    trick: () => {
      noise(0.3, 400, 1800, 0.03);
      note(880, 0.05, 0.04, 0.3);
    },
    win: () => [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => note(f, i * 0.09, 0.05, 0.6)),
    // Rennen
    boost: () => noise(0.45, 500, 2600, 0.045, 1.2),
    lap: () => [659.25, 987.77].forEach((f, i) => note(f, i * 0.08, 0.05, 0.4)),
    go: () => note(1046.5, 0, 0.07, 0.5, "triangle"),
    bump: () => noise(0.12, 300, 160, 0.05, 2),
    // Roher Zugang für Dauerklänge (Motor). null, wenn Ton aus oder noch gesperrt.
    raw: () => (ready() ? { ctx, out: master } : null),
    isOn: () => on,
  };
  addEventListener("pointerdown", init, { capture: true });
  addEventListener("keydown", init, { capture: true });
  window.GiGSfx = SFX;
})();
