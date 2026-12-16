/* Zeichenblatt für Spiele, die eine ganze Zeichnung abgeben (Format aus sketch-shared.js):
   Farben, Stiftgrößen, Radierer, Rückgängig und eine Tinten-Anzeige bis zur Strich-Grenze. */
(() => {
  "use strict";
  const SK = window.GiGSketch,
    W = SK.width,
    H = SK.height,
    PAPER = SK.colors[1];
  const COLORS = ["#2b1f17", "#e8662c", "#e5a630", "#3f9a5a", "#3d6fa3", "#6b4a7a", "#8a5a36", "#f2a3b3", "#9b9188"];
  const NAMES = ["Tinte", "Orange", "Ocker", "Grün", "Blau", "Pflaume", "Braun", "Rosa", "Grau"];
  const SIZES = [4, 8, 14, 22];
  const ERASER =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4-4 11-11 7 7-8 8z"/><path d="M7 21h13M9.5 9.5l7 7"/></svg>';
  const UNDO =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

  // Zeichnung in eine Canvas malen (leeres Blatt, wenn keine da ist)
  function paint(c, value) {
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (value?.strokes) SK.paint(g, value, c.width, c.height);
    else {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, c.width, c.height);
    }
  }

  // host: leeres Element; opts.canDraw(): darf gerade gezeichnet werden; opts.action: HTML für den Abgabeknopf
  function mount(host, opts = {}) {
    host.classList.add("pad");
    host.innerHTML = `
      <div class="padpaper"><canvas aria-label="Zeichenfläche"></canvas><div class="padink" aria-hidden="true"><i></i></div></div>
      <div class="padtools">
        <div class="padcolors" role="radiogroup" aria-label="Farbe">${NAMES.map((n, i) => `<button type="button" role="radio" class="padc" data-c="${i}" style="--c:${COLORS[i]}" aria-label="${n}"></button>`).join("")}</div>
        <div class="padsizes" role="radiogroup" aria-label="Stiftgröße">${SIZES.map((s, i) => `<button type="button" role="radio" class="pads" data-s="${i}" aria-label="Größe ${i + 1}"><i style="--d:${Math.max(4, s * 0.9)}px"></i></button>`).join("")}</div>
        <button type="button" class="padtool" data-erase aria-pressed="false" title="Radierer (E)">${ERASER}</button>
        <button type="button" class="padtool" data-undo title="Rückgängig (Strg+Z)">${UNDO}</button>
        ${opts.action || ""}
      </div>`;
    const paper = host.querySelector(".padpaper"),
      canvas = host.querySelector("canvas"),
      ctx = canvas.getContext("2d"),
      ink = host.querySelector(".padink i");
    let strokes = [],
      lines = [],
      pen = null,
      color = 0,
      sizeI = 1,
      erasing = false,
      revision = 0,
      painted = 0, // so viele Striche sind schon auf dem Blatt
      via = []; // Zwischenpunkte des zusammengefassten letzten Strichs
    const can = () => (opts.canDraw ? opts.canDraw() : true);
    function size() {
      const r = paper.getBoundingClientRect();
      if (!r.width) return;
      const dpr = window.GiG?.client?.perf?.() ? 1 : Math.min(2, devicePixelRatio || 1),
        w = Math.round(r.width * dpr),
        h = Math.round(r.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      painted = 0;
      draw();
    }
    function draw() {
      if (!canvas.width) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      SK.paint(ctx, { strokes }, canvas.width, canvas.height, painted);
      painted = strokes.length;
      ink.style.transform = `scaleX(${1 - strokes.length / SK.limit})`;
      host.classList.toggle("low", strokes.length > SK.limit * 0.85);
    }
    function tools() {
      host.querySelectorAll(".padc").forEach((b) => b.setAttribute("aria-checked", String(!erasing && +b.dataset.c === color)));
      host.querySelectorAll(".pads").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.s === sizeI)));
      host.querySelector("[data-erase]").setAttribute("aria-pressed", String(erasing));
      host.style.setProperty("--padpen", erasing ? "#c9bfb3" : COLORS[color]);
    }
    const toWorld = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), y: Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H)) };
    };
    // Gerade weitergezogen: den letzten Strich verlängern statt einen neuen anzulegen
    function extend(b) {
      const s = lines.at(-1) && strokes.at(-1);
      if (!s || via.length > 60) return false;
      const dx = b.x - s[0],
        dy = b.y - s[1],
        len = Math.hypot(dx, dy),
        old = Math.hypot(s[2] - s[0], s[3] - s[1]);
      if (!old || len <= old) return false;
      const mids = [...via, [s[2], s[3]]];
      if (mids.some(([x, y]) => Math.abs((x - s[0]) * dy - (y - s[1]) * dx) / len > 0.9)) return false;
      via = mids;
      s[2] = Math.round(b.x);
      s[3] = Math.round(b.y);
      painted = Math.min(painted, strokes.length - 1);
      return true;
    }
    function seg(a, b) {
      if (extend(b)) {
        revision++;
        return true;
      }
      if (strokes.length >= SK.limit) return false;
      via = [];
      strokes.push([Math.round(a.x), Math.round(a.y), Math.round(b.x), Math.round(b.y), erasing ? PAPER : COLORS[color], erasing ? Math.max(14, Math.round(SIZES[sizeI] * 1.6)) : SIZES[sizeI]]);
      lines[lines.length - 1]++;
      revision++;
      return true;
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (!can() || e.button > 0) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      const p = toWorld(e);
      pen = { id: e.pointerId, x: p.x, y: p.y, moved: false };
      lines.push(0);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!pen || e.pointerId !== pen.id) return;
      const list = e.getCoalescedEvents?.();
      for (const ev of list?.length ? list : [e]) {
        const p = toWorld(ev);
        // Mindestabstand hält die Zeichnung unter der Strich-Grenze
        if (Math.hypot(p.x - pen.x, p.y - pen.y) < 7) continue;
        if (!seg(pen, p)) break;
        pen.x = p.x;
        pen.y = p.y;
        pen.moved = true;
      }
      draw();
    });
    const lift = (e) => {
      if (!pen || e.pointerId !== pen.id) return;
      const p = toWorld(e);
      if (!pen.moved || Math.hypot(p.x - pen.x, p.y - pen.y) > 1) seg(pen, p);
      if (!lines.at(-1)) lines.pop();
      pen = null;
      draw();
    };
    canvas.addEventListener("pointerup", lift);
    canvas.addEventListener("pointercancel", lift);
    function undo() {
      const n = lines.pop();
      if (!n) return;
      strokes.length -= n;
      painted = 0;
      revision++;
      draw();
    }
    host.querySelector(".padtools").addEventListener("click", (e) => {
      const c = e.target.closest("[data-c]"),
        s = e.target.closest("[data-s]");
      if (c) {
        color = +c.dataset.c;
        erasing = false;
      } else if (s) sizeI = +s.dataset.s;
      else if (e.target.closest("[data-erase]")) erasing = !erasing;
      else if (e.target.closest("[data-undo]")) return undo();
      else return;
      tools();
    });
    addEventListener("keydown", (e) => {
      if (!host.offsetParent || !can() || window.GiG?.client?.dialogOpen?.() || e.target.closest?.("input,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if (/^[1-9]$/.test(e.key)) {
        color = +e.key - 1;
        erasing = false;
        tools();
      } else if (e.key === "e" || e.key === "E") {
        erasing = !erasing;
        tools();
      }
    });
    new ResizeObserver(size).observe(paper);
    tools();
    return {
      canvas,
      get revision() {
        return revision;
      },
      count: () => strokes.length,
      value: () => ({ width: W, height: H, strokes: strokes.map((s) => [...s]) }),
      set(value) {
        strokes = value?.strokes ? value.strokes.map((s) => [...s]) : [];
        lines = strokes.length ? [strokes.length] : [];
        painted = 0;
        draw();
      },
      reset() {
        strokes = [];
        lines = [];
        painted = 0;
        pen = null;
        erasing = false;
        revision = 0;
        tools();
        draw();
      },
      resize: size,
    };
  }

  window.GiGPad = { mount, paint, W, H };
})();
