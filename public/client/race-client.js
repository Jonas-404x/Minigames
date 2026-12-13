/* Grand Prix: Seifenkisten-Rennen in 3D. Der Server rechnet alles verbindlich,
   der eigene Wagen wird lokal mit derselben Physik (race-shared.js) vorhergesagt. */
import * as THREE from "/vendor/three.module.min.js";

const S = window.GiG.client,
  RS = window.GiGRace,
  SFX = window.GiGSfx,
  { $, esc, socket } = S;

const NAMES_BOT = { "bot:1": "Bot Kalle", "bot:2": "Bot Pia", "bot:3": "Bot Rudi" };
const BOT_FIG = {
  "bot:1": { top: "#5a5a5a", hairC: "#5a5a5a", skin: "#d9dde3", hair: "buzz" },
  "bot:2": { top: "#4a382b", hairC: "#3b2618", skin: "#d9dde3", hair: "none" },
  "bot:3": { top: "#6b5646", hairC: "#5a5a5a", skin: "#d9dde3", hair: "spiky" },
};
const THEMES = {
  coast: { name: "Küstenkurs", sky: "#f2d7b4", fog: "#efd6b6", ground: "#a7b979", road: "#5b5350", side: "#e9dcc4", kerb: "#c4553f", tree: "#5f7a4c", wood: "#8a5a35", sun: "#fff1d6", amb: 1.15 },
  alpine: { name: "Alpenkehren", sky: "#dfe3df", fog: "#e2e3dc", ground: "#8ea27a", road: "#55504e", side: "#efe8dc", kerb: "#b94b3a", tree: "#3f5a45", wood: "#7a4f30", sun: "#ffffff", amb: 1.2 },
  night: { name: "Hafen bei Nacht", sky: "#221b2a", fog: "#2a2230", ground: "#3a3532", road: "#3d3838", side: "#6d625a", kerb: "#b8573d", tree: "#2f3d33", wood: "#6a4329", sun: "#b9b2ff", amb: 0.75 },
};

/* ---------- DOM ---------- */
const root = document.createElement("div");
root.className = "game race";
root.id = "race";
root.setAttribute("aria-label", "Grand Prix");
root.innerHTML = `
  <canvas id="raceCanvas"></canvas>
  <div class="rhud">
    <div class="rlap"><small>Runde</small><b id="rLap">1/3</b><span id="rTime">0:00.0</span></div>
    <div class="rpos"><b id="rPos">1.</b><small id="rOf">von 1</small></div>
  </div>
  <ol class="rlist" id="rList"></ol>
  <canvas class="rmap" id="rMap" width="200" height="200"></canvas>
  <div class="rspeed"><b id="rSpd">0</b><small>km/h</small><div class="rcharge" title="Drift-Ladung"><i id="rCharge"></i></div></div>
  <div class="rbanner" id="rBanner"></div>
  <div class="rhint" id="rHint" hidden></div>
  <div class="rtouch" aria-hidden="true">
    <div class="steer"><button type="button" data-k="left">◀</button><button type="button" data-k="right">▶</button></div>
    <div class="pedals"><button type="button" data-k="reset" class="reset" hidden>Zurück</button><button type="button" data-k="drift" class="drift">Drift</button><button type="button" data-k="brake" class="brake">Bremse</button><button type="button" data-k="gas" class="gas">Gas</button></div>
  </div>`;
document.body.append(root);
const canvas = $("raceCanvas"),
  mapCanvas = $("rMap"),
  mapCtx = mapCanvas.getContext("2d");

/* ---------- Zustand ---------- */
let active = false,
  roundId = null,
  meta = null,
  track = null,
  theme = THEMES.coast,
  snaps = [],
  view = null,
  pred = null,
  lastResetAt = null,
  seq = 0,
  sendTimer = 0,
  bannerUntil = 0,
  lastLap = 0,
  finishedShown = false,
  countdownShown = null,
  wrongFor = 0,
  stuckFor = 0,
  lastBoostUntil = 0,
  raf = 0,
  lastFrame = 0;
const keys = { left: 0, right: 0, gas: 0, brake: 0, drift: 0 };
const meId = () => socket.id;
const isTouch = () => matchMedia("(pointer:coarse)").matches;

function logicalNow() {
  const s = snaps[snaps.length - 1];
  return s ? s.serverNow + (performance.now() - s.at) : 0;
}
const nameOf = (id) => S.room?.players.find((p) => p.id === id)?.name || NAMES_BOT[id] || "?";
const figOf = (id) => ({ ...window.GiGFigure.DEFAULT, ...(BOT_FIG[id] || S.room?.players.find((p) => p.id === id)?.avatar?.figure || {}) });

/* ---------- 3D ---------- */
let renderer = null,
  scene = null,
  camera = null,
  glFailed = false,
  karts = new Map(),
  pads = [],
  sparks = null,
  sparkData = [],
  camPos = new THREE.Vector3(),
  camLook = new THREE.Vector3();

function ensureRenderer() {
  if (renderer || glFailed) return !!renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch(), powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch() ? 1.25 : 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return true;
  } catch {
    glFailed = true;
    root.classList.add("nogl");
    return false;
  }
}
const matCache = new Map();
function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
function disposeScene() {
  if (!scene) return;
  scene.traverse((o) => {
    o.geometry?.dispose?.();
    const m = o.material;
    (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => {
      x.map?.dispose?.();
      x.dispose?.();
    });
  });
  matCache.clear();
  karts = new Map();
  pads = [];
  scene = null;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Band entlang der Strecke, seitlich versetzt. colorAt(i) liefert die Farbe je Abschnitt.
function strip(offset, width, y, colorAt) {
  const v = [],
    c = [],
    col = new THREE.Color(),
    segs = track.segments,
    n = segs.length;
  const side = (s) => [s.dz / s.length, -s.dx / s.length];
  for (let i = 0; i < n; i++) {
    const s = segs[i],
      t = segs[(i + 1) % n],
      [ax, az] = side(s),
      // Gemittelte Normalen an den Fugen, damit Kurven keine Lücken haben.
      [px, pz] = side(segs[(i - 1 + n) % n]),
      [bx, bz] = side(t),
      m1x = (ax + px) / 2,
      m1z = (az + pz) / 2,
      m2x = (ax + bx) / 2,
      m2z = (az + bz) / 2;
    const o1 = offset - width / 2,
      o2 = offset + width / 2;
    const q = [
      [s.x + m1x * o1, s.z + m1z * o1],
      [s.x + m1x * o2, s.z + m1z * o2],
      [t.x + m2x * o2, t.z + m2z * o2],
      [t.x + m2x * o1, t.z + m2z * o1],
    ];
    col.set(colorAt(i));
    for (const k of [0, 2, 1, 0, 3, 2]) {
      v.push(q[k][0], y, q[k][1]);
      c.push(col.r, col.g, col.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  scene.add(m);
  return m;
}
function buildScene() {
  disposeScene();
  scene = new THREE.Scene();
  const T = theme;
  scene.background = new THREE.Color(T.sky);
  scene.fog = new THREE.Fog(T.fog, 120, 430);
  scene.add(new THREE.HemisphereLight("#fff6e8", T.ground, T.amb));
  const sun = new THREE.DirectionalLight(T.sun, meta.track === "night" ? 0.5 : 1.25);
  sun.position.set(-80, 140, 60);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), mat(T.ground));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  const W = track.width;
  // Seitenstreifen, Fahrbahn, Randsteine
  strip(0, W + 5, 0.0, () => T.side);
  strip(0, W, 0.03, (i) => (Math.floor(i / 3) % 2 ? T.road : new THREE.Color(T.road).offsetHSL(0, 0, 0.025).getStyle()));
  for (const o of [W / 2 + 0.6, -W / 2 - 0.6]) strip(o, 1.2, 0.05, (i) => (Math.floor(i / 2) % 2 ? T.kerb : "#f3ead8"));
  // Mittellinie gestrichelt
  strip(0, 0.35, 0.06, (i) => (i % 4 < 2 ? "#efe3cc" : T.road));
  // Abkürzungen als Schotterweg
  for (const s of track.shortcuts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.width, 0.06, s.length), mat("#b79a6c"));
    m.position.set(s.x + s.dx / 2, 0.02, s.z + s.dz / 2);
    m.rotation.y = Math.atan2(s.dx, s.dz);
    scene.add(m);
  }
  // Boost-Felder mit Pfeilen
  const padTex = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = "#e86a2c";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff3dc";
    g.lineWidth = 14;
    g.lineCap = "round";
    g.lineJoin = "round";
    for (let k = 0; k < 3; k++) {
      const y = 40 + k * 75;
      g.beginPath();
      g.moveTo(24, y + 40);
      g.lineTo(w / 2, y);
      g.lineTo(w - 24, y + 40);
      g.stroke();
    }
  });
  for (const p of track.pads) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.width, p.length), new THREE.MeshBasicMaterial({ map: padTex, transparent: true, opacity: 0.95 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(p.ux, p.uz) + Math.PI;
    m.position.set(p.x, 0.08, p.z);
    scene.add(m);
    pads.push(m);
  }
  // Start/Ziel: Schachbrett und Holztor mit Banner
  const s0 = track.segments[0],
    a0 = Math.atan2(s0.dx, s0.dz);
  const checker = canvasTexture(256, 32, (g, w, h) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
      g.fillStyle = (x + y) % 2 ? "#f3ead8" : "#2a211b";
      g.fillRect((x * w) / 16, (y * h) / 2, w / 16, h / 2);
    }
  });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.6), new THREE.MeshBasicMaterial({ map: checker }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = a0;
  line.position.set(s0.x, 0.07, s0.z);
  scene.add(line);
  const gate = new THREE.Group();
  gate.position.set(s0.x, 0, s0.z);
  gate.rotation.y = a0;
  scene.add(gate);
  const wood = mat(T.wood);
  for (const sx of [-W / 2 - 1.2, W / 2 + 1.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.5, 0.6), wood);
    post.position.set(sx, 3.25, 0);
    gate.add(post);
  }
  const banner = canvasTexture(512, 80, (g, w, h) => {
    g.fillStyle = "#e86a2c";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff3dc";
    g.font = "700 46px 'IBM Plex Sans', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("GRAND PRIX", w / 2, h / 2 + 2);
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W + 3, 1.6, 0.3), [wood, wood, wood, wood, new THREE.MeshBasicMaterial({ map: banner }), new THREE.MeshBasicMaterial({ map: banner })]);
  sign.position.set(0, 6, 0);
  gate.add(sign);
  // Landschaft: Bäume, Zaunpfosten, Heuballen. Fest verteilt, damit alle dasselbe sehen.
  const treeSpots = [],
    postSpots = [],
    baleSpots = [];
  const n = track.segments.length;
  for (let i = 0; i < n; i++) {
    const s = track.segments[i],
      nx = s.dz / s.length,
      nz = -s.dx / s.length;
    for (const side of [-1, 1]) {
      if (i % 2 === 0) postSpots.push([s.x + nx * (W / 2 + 3) * side, s.z + nz * (W / 2 + 3) * side]);
      if (i % 5 === 0) {
        const d = W / 2 + 9 + ((i * 7 + (side > 0 ? 3 : 0)) % 6) * 6;
        const x = s.x + nx * d * side,
          z = s.z + nz * d * side;
        if (RS.surface(track, { x, z }).distance > W / 2 + 6) treeSpots.push([x, z, 0.8 + ((i * 13) % 5) * 0.12]);
      }
      if (i % 23 === 11 && side > 0) baleSpots.push([s.x + nx * (W / 2 + 4.5), s.z + nz * (W / 2 + 4.5), Math.atan2(s.dx, s.dz)]);
    }
  }
  const dummy = new THREE.Object3D();
  const inst = (geo, material, spots, place) => {
    const m = new THREE.InstancedMesh(geo, material, spots.length);
    spots.forEach((sp, k) => {
      place(sp);
      dummy.updateMatrix();
      m.setMatrixAt(k, dummy.matrix);
    });
    scene.add(m);
    return m;
  };
  const night = meta.track === "night";
  inst(new THREE.ConeGeometry(2.6, 7, 7), mat(T.tree), treeSpots, ([x, z, k]) => {
    dummy.position.set(x, 4.6 * k, z);
    dummy.scale.set(k, k, k);
    dummy.rotation.set(0, 0, 0);
  });
  inst(new THREE.CylinderGeometry(0.35, 0.45, 2.2, 6), mat("#6b4a33"), treeSpots, ([x, z, k]) => {
    dummy.position.set(x, 1.1 * k, z);
    dummy.scale.set(k, k, k);
  });
  inst(new THREE.BoxGeometry(0.25, 1.1, 0.25), mat(T.wood), postSpots, ([x, z]) => {
    dummy.position.set(x, 0.55, z);
    dummy.scale.set(1, 1, 1);
  });
  inst(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 10), mat("#d9b45f"), baleSpots, ([x, z, a]) => {
    dummy.position.set(x, 0.9, z);
    dummy.rotation.set(0, a, Math.PI / 2);
  });
  if (meta.track === "coast") {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 2400), mat("#6f9ea3"));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(820, -0.02, 0);
    scene.add(sea);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.5, 26, 10), mat("#f3ead8"));
    tower.position.set(420, 13, -160);
    scene.add(tower);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 4, 10), mat("#c4553f"));
    cap.position.set(420, 28, -160);
    scene.add(cap);
  }
  if (meta.track === "alpine") {
    for (let i = 0; i < 9; i++) {
      const h = 120 + (i % 3) * 40,
        mtn = new THREE.Mesh(new THREE.ConeGeometry(80 + (i % 4) * 12, h, 6), mat(i % 2 ? "#8c958e" : "#7d8780"));
      mtn.position.set(-260 + i * 95, h / 2 - 4, -420 - (i % 3) * 50);
      scene.add(mtn);
      const snow = new THREE.Mesh(new THREE.ConeGeometry((80 + (i % 4) * 12) * 0.32, h * 0.32, 6), mat("#f6f2ea"));
      snow.position.set(mtn.position.x, h - 4 - h * 0.16, mtn.position.z);
      scene.add(snow);
    }
  }
  if (night) {
    // Lichterketten entlang der Strecke
    const lampSpots = postSpots.filter((_, k) => k % 6 === 0);
    inst(new THREE.SphereGeometry(0.35, 6, 6), new THREE.MeshBasicMaterial({ color: "#ffcf7a" }), lampSpots, ([x, z]) => {
      dummy.position.set(x, 2.6, z);
      dummy.rotation.set(0, 0, 0);
    });
    inst(new THREE.BoxGeometry(0.15, 2.6, 0.15), mat("#4a3a30"), lampSpots, ([x, z]) => dummy.position.set(x, 1.3, z));
    for (let i = 0; i < 6; i++) {
      const crane = new THREE.Mesh(new THREE.BoxGeometry(3, 40, 3), mat("#c4553f"));
      crane.position.set(-120 + i * 90, 20, 260 + (i % 2) * 30);
      scene.add(crane);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 34), mat("#c4553f"));
      arm.position.set(crane.position.x, 39, crane.position.z - 14);
      scene.add(arm);
    }
  }
  // Funken für Drift
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(240 * 3), 3));
  sg.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(240 * 3), 3));
  sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  sparkData = [];
  camera = new THREE.PerspectiveCamera(62, 1, 0.3, 900);
}

// Seifenkiste mit Fahrer in den Farben der Figur
function makeKart(id) {
  const f = figOf(id),
    g = new THREE.Group(),
    body = new THREE.Group();
  g.add(body);
  const wood = mat("#b5804e"),
    dark = mat("#2b2019");
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 3.1), wood);
  hull.position.y = 0.55;
  body.add(hull);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 0.8), mat("#a06f42"));
  nose.position.set(0, 0.62, 1.7);
  nose.rotation.x = -0.25;
  body.add(nose);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 3.14), mat(f.top));
  stripe.position.y = 0.72;
  body.add(stripe);
  const num = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), mat("#f3ead8"));
  num.position.set(0.88, 0.55, 0.2);
  num.rotation.y = Math.PI / 2;
  body.add(num);
  const wheels = [];
  for (const [x, z] of [[-0.95, 1.05], [0.95, 1.05], [-0.95, -1.05], [0.95, -1.05]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), dark);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.42, z);
    body.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 8), mat("#f3ead8"));
    hub.rotation.z = Math.PI / 2;
    hub.position.copy(w.position);
    body.add(hub);
    wheels.push(w);
  }
  // Fahrer
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.8, 10), mat(f.top));
  torso.position.set(0, 1.15, -0.35);
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), mat(f.skin));
  head.position.set(0, 1.85, -0.3);
  body.add(head);
  if (f.hair !== "none") {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.1), mat(f.hairC));
    hair.position.set(0, 1.9, -0.36);
    hair.rotation.x = -0.25;
    body.add(hair);
  }
  for (const sx of [-0.15, 0.15]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), mat("#2b2019"));
    eye.position.set(sx, 1.9, 0.08);
    body.add(eye);
  }
  // Boost-Flamme
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.4, 8), new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.9 }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 0.6, -2.2);
  flame.visible = false;
  body.add(flame);
  // Weicher Schatten
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.25, 20),
    new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.22, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1, 1.7, 1);
  shadow.position.y = 0.09;
  g.add(shadow);
  // Name über anderen Wagen
  if (id !== meId()) {
    const tex = canvasTexture(256, 64, (c, w, h) => {
      c.fillStyle = "rgba(26,18,13,.78)";
      c.beginPath();
      c.roundRect(4, 8, w - 8, h - 16, 18);
      c.fill();
      c.fillStyle = "#fff8ec";
      c.font = "600 28px 'IBM Plex Sans', sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(nameOf(id).slice(0, 16), w / 2, h / 2 + 1);
    });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    label.scale.set(4, 1, 1);
    label.position.set(0, 3.2, 0);
    label.renderOrder = 10;
    g.add(label);
    g.userData.label = label;
  }
  g.scale.setScalar(1.12);
  scene.add(g);
  const k = { g, body, wheels, flame, spin: 0 };
  karts.set(id, k);
  return k;
}

/* ---------- Ein- und Ausblenden ---------- */
function sync() {
  const room = S.room,
    on = !!room && room.round?.game === "race" && ["countdown", "playing", "results"].includes(room.phase);
  if (on && (!active || room.round.id !== roundId)) start(room);
  else if (!on && active) stop();
}
function start(room) {
  active = true;
  roundId = room.round.id;
  meta = room.round.meta || { track: "coast", laps: 3 };
  track = RS.makeTrack(meta.track);
  theme = THEMES[track.id] || THEMES.coast;
  snaps = [];
  view = null;
  pred = null;
  lastResetAt = null;
  lastLap = 0;
  finishedShown = false;
  countdownShown = null;
  wrongFor = stuckFor = 0;
  bannerUntil = 0;
  Object.keys(keys).forEach((k) => (keys[k] = 0));
  root.classList.add("on");
  root.classList.toggle("touchy", isTouch());
  document.body.classList.add("in-game");
  $("rBanner").innerHTML = "";
  $("rHint").hidden = true;
  $("rList").innerHTML = "";
  if (ensureRenderer()) buildScene();
  resize();
  cancelAnimationFrame(raf);
  lastFrame = performance.now();
  raf = requestAnimationFrame(frame);
  clearInterval(sendTimer);
  sendTimer = setInterval(sendControls, 50);
}
function stop() {
  active = false;
  roundId = null;
  root.classList.remove("on");
  if (!document.querySelector(".game.on")) document.body.classList.remove("in-game");
  cancelAnimationFrame(raf);
  clearInterval(sendTimer);
  engine.stop();
  disposeScene();
  renderer?.renderLists?.dispose?.();
}
S.on("room", sync);
S.on("left", () => active && stop());
S.on("state", (packet) => {
  if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
  snaps.push({ at: performance.now(), serverNow: packet.serverNow, data: packet.data });
  if (snaps.length > 30) snaps.shift();
  view = packet.data;
  reconcile();
});
addEventListener("resize", () => active && resize());
function resize() {
  const w = innerWidth,
    h = innerHeight;
  if (renderer) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

/* ---------- Eingabe ---------- */
const KEYMAP = { KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyW: "gas", ArrowUp: "gas", KeyS: "brake", ArrowDown: "brake", Space: "drift", ShiftLeft: "drift" };
addEventListener("keydown", (e) => {
  if (!active || S.dialogOpen() || e.target.closest?.("input,textarea")) return;
  if (KEYMAP[e.code]) {
    keys[KEYMAP[e.code]] = 1;
    e.preventDefault();
  } else if (e.code === "KeyR" && !e.repeat) doReset();
});
addEventListener("keyup", (e) => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = 0;
});
addEventListener("blur", () => Object.keys(keys).forEach((k) => (keys[k] = 0)));
root.querySelectorAll(".rtouch [data-k]").forEach((b) => {
  const k = b.dataset.k;
  const on = (e) => {
    e.preventDefault();
    if (k === "reset") return doReset();
    keys[k] = 1;
    b.setPointerCapture?.(e.pointerId);
  };
  const off = () => k !== "reset" && (keys[k] = 0);
  b.addEventListener("pointerdown", on);
  b.addEventListener("pointerup", off);
  b.addEventListener("pointercancel", off);
  b.addEventListener("lostpointercapture", off);
});
function controls() {
  return { axis: keys.right - keys.left, throttle: keys.gas - keys.brake, drift: !!keys.drift };
}
function racing() {
  const me = myState();
  return S.room?.phase === "playing" && me && !me.finished && logicalNow() >= (S.room.round?.startsAt || 0);
}
function sendControls() {
  if (!active || !racing()) return;
  const c = controls();
  socket.emit("input", { kind: "controls", roundId, axis: c.axis, throttle: c.throttle, drift: c.drift, seq: ++seq });
}
async function doReset() {
  if (!racing()) return;
  const r = await S.rpc("input", { action: "reset", roundId });
  if (r?.ok === false && !r.error) hint("Gleich wieder möglich …", 1200);
}
const myState = () => view?.players?.[meId()];

/* ---------- Abgleich mit dem Server ---------- */
function reconcile() {
  const me = myState();
  if (!me) return;
  if (!pred || me.resetAt !== lastResetAt || me.finished) {
    pred = { ...me };
    lastResetAt = me.resetAt;
    return;
  }
  const lead = Math.min(0.15, (S.clock?.rtt || 80) / 2000),
    sx = me.x + me.vx * lead,
    sz = me.z + me.vz * lead,
    ex = sx - pred.x,
    ez = sz - pred.z;
  if (Math.hypot(ex, ez) > 7) {
    pred = { ...me };
    return;
  }
  pred.x += ex * 0.16;
  pred.z += ez * 0.16;
  pred.heading += RS.wrap(me.heading - pred.heading) * 0.18;
  pred.vx += (me.vx - pred.vx) * 0.12;
  pred.vz += (me.vz - pred.vz) * 0.12;
  pred.boostUntil = Math.max(pred.boostUntil || 0, me.boostUntil || 0);
  pred.draftUntil = me.draftUntil;
  pred.catchup = me.catchup;
}

/* ---------- Andere Wagen: zwischen zwei Ständen gleiten ---------- */
function interpolated(id) {
  const t = performance.now() - 110;
  let a = null,
    b = null;
  for (let i = snaps.length - 1; i >= 0; i--)
    if (snaps[i].at <= t) {
      a = snaps[i];
      b = snaps[i + 1] || null;
      break;
    }
  const pa = a?.data.players[id];
  if (!pa) return snaps.at(-1)?.data.players[id];
  const pb = b?.data.players[id];
  if (!pb) return pa;
  const k = Math.min(1, (t - a.at) / Math.max(1, b.at - a.at));
  return { ...pb, x: pa.x + (pb.x - pa.x) * k, z: pa.z + (pb.z - pa.z) * k, heading: pa.heading + RS.wrap(pb.heading - pa.heading) * k };
}

/* ---------- Motor-Klang ---------- */
const engine = {
  o: null,
  g: null,
  f: null,
  set(speed, on) {
    const A = SFX.raw?.();
    if (!A || !on) return this.stop();
    if (!this.o) {
      this.o = A.ctx.createOscillator();
      this.o.type = "sawtooth";
      this.f = A.ctx.createBiquadFilter();
      this.f.type = "lowpass";
      this.f.frequency.value = 520;
      this.g = A.ctx.createGain();
      this.g.gain.value = 0;
      this.o.connect(this.f);
      this.f.connect(this.g);
      this.g.connect(A.out);
      this.o.start();
    }
    const t = A.ctx.currentTime;
    this.o.frequency.setTargetAtTime(46 + speed * 2.4, t, 0.08);
    this.g.gain.setTargetAtTime(0.018 + Math.min(0.02, speed / 2500), t, 0.1);
  },
  stop() {
    if (!this.o) return;
    try {
      this.g.gain.value = 0;
      this.o.stop();
    } catch {}
    this.o = this.g = this.f = null;
  },
};

/* ---------- Banner und Hinweise ---------- */
function banner(html, ms = 1400, cls = "") {
  const el = $("rBanner");
  el.className = "rbanner show " + cls;
  el.innerHTML = html;
  bannerUntil = performance.now() + ms;
}
function hint(text, ms = 0) {
  const el = $("rHint");
  el.textContent = text;
  el.hidden = !text;
  if (ms) setTimeout(() => el.textContent === text && (el.hidden = true), ms);
}
const fmt = (ms) => {
  ms = Math.max(0, ms);
  const m = Math.floor(ms / 60000),
    s = Math.floor((ms % 60000) / 1000),
    d = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, "0")}.${d}`;
};

/* ---------- Haupt-Schleife ---------- */
function frame(t) {
  if (!active) return;
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - lastFrame) / 1000);
  lastFrame = t;
  const now = logicalNow(),
    room = S.room,
    me = myState(),
    startsAt = room?.round?.startsAt || 0;
  // Eigene Vorhersage mit derselben Physik wie der Server
  if (pred && racing()) {
    const c = controls();
    RS.stepCar(pred, c, dt, track, now);
    if (pred.boostUntil > lastBoostUntil + 300 && pred.boostUntil > now) SFX.boost();
    lastBoostUntil = Math.max(lastBoostUntil, pred.boostUntil || 0);
  }
  // Countdown
  if (room?.phase === "countdown" || (room?.phase === "playing" && now < startsAt)) {
    const left = Math.ceil((startsAt - (now || S.serverNow?.() || 0)) / 1000);
    if (left > 0 && left <= 3 && left !== countdownShown) {
      countdownShown = left;
      banner(`<b class="big">${left}</b>`, 900, "count");
      SFX.count?.();
    }
  } else if (countdownShown && countdownShown !== "go" && room?.phase === "playing") {
    countdownShown = "go";
    banner(`<b class="big">Los!</b>`, 900, "count go");
    SFX.go();
  }
  if (me) {
    // Rundenwechsel, Ziel
    if (me.lap > lastLap) {
      lastLap = me.lap;
      if (!me.finished) {
        SFX.lap();
        banner(me.lap === meta.laps - 1 ? "Letzte Runde!" : `Runde ${me.lap + 1} von ${meta.laps}`, 1500);
      }
    }
    if (me.finished && !finishedShown) {
      finishedShown = true;
      banner(`<b class="big">Ziel!</b><span>Platz ${me.place} · ${fmt(me.finishTime)}</span>`, 3500, "finish");
      if (me.place === 1) SFX.win();
      else SFX.lap();
    }
    // Falsche Richtung und Festfahren
    const car = pred || me;
    if (racing()) {
      const n = RS.nearest(track, car),
        diff = Math.abs(RS.wrap(car.heading - n.angle)),
        spd = Math.hypot(car.vx, car.vz);
      wrongFor = diff > 2.2 && spd > 4 ? wrongFor + dt : 0;
      stuckFor = (spd < 1.2 && now - startsAt > 3000) || (me.offroad && spd < 8) ? stuckFor + dt : 0;
      if (wrongFor > 1) hint("Falsche Richtung! Wenden oder R drücken.");
      else if (stuckFor > 2.5) hint((me.offroad ? "Neben der Strecke? " : "Festgefahren? ") + (isTouch() ? "Tipp auf „Zurück“." : "R setzt dich zurück."));
      else if (!$("rHint").hidden && !$("rHint").dataset.keep) hint("");
      root.querySelector(".rtouch .reset").hidden = !(stuckFor > 2.5 || wrongFor > 1);
    } else if (me.finished && view.finishAt) {
      hint(`Warte auf die anderen … noch ${Math.max(0, Math.ceil((view.finishAt - now) / 1000))} s`);
    }
  }
  if (bannerUntil && performance.now() > bannerUntil) {
    $("rBanner").className = "rbanner";
    bannerUntil = 0;
  }
  paintHud(me, now);
  paintMap(me);
  if (renderer && scene) render3d(dt, me, now);
  engine.set(Math.hypot((pred || me || { vx: 0, vz: 0 }).vx, (pred || me || { vx: 0, vz: 0 }).vz), racing() && SFX.isOn?.());
}

function render3d(dt, me, now) {
  const ids = Object.keys(view?.players || {});
  for (const [id, k] of karts) if (!ids.includes(id)) {
    scene.remove(k.g);
    karts.delete(id);
  }
  for (const id of ids) {
    const p = id === meId() && pred ? pred : interpolated(id);
    if (!p) continue;
    const k = karts.get(id) || makeKart(id);
    k.g.position.set(p.x, 0, p.z);
    k.g.rotation.y = p.heading;
    const spd = Math.hypot(p.vx, p.vz);
    k.spin += spd * dt * 2.4;
    k.wheels.forEach((w) => (w.rotation.x = k.spin));
    // Leichte Schräglage in Kurven, beim Driften mehr
    const lean = (p.steer || 0) * Math.min(1, spd / 25) * (p.drift > 0 ? 0.16 : 0.08);
    k.body.rotation.z += (lean - k.body.rotation.z) * Math.min(1, dt * 8);
    k.body.rotation.y += ((p.drift > 0 ? (p.steer || 0) * 0.35 : 0) - k.body.rotation.y) * Math.min(1, dt * 6);
    const boosting = now < (p.boostUntil || 0);
    k.flame.visible = boosting;
    if (boosting) k.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    if (p.drift > 0.2 && spd > 12) emitSparks(p, p.drift);
    // Wagen direkt an der Kamera würden das Bild verdecken
    if (id !== meId()) {
      const d = camera.position.distanceTo(k.g.position);
      k.g.visible = d > 4.5;
      if (k.g.userData.label) k.g.userData.label.visible = d > 13;
    }
  }
  // Funken bewegen
  const pos = sparks.geometry.attributes.position,
    col = sparks.geometry.attributes.color;
  sparkData = sparkData.filter((s) => (s.life -= dt) > 0);
  for (let i = 0; i < 240; i++) {
    const s = sparkData[i];
    if (s) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vy -= 9 * dt;
      pos.setXYZ(i, s.x, Math.max(0.05, s.y), s.z);
      col.setXYZ(i, s.r, s.g, s.b);
    } else pos.setXYZ(i, 0, -50, 0);
  }
  pos.needsUpdate = col.needsUpdate = true;
  // Boost-Felder pulsieren
  const pulse = 0.75 + Math.sin(performance.now() / 180) * 0.2;
  pads.forEach((m) => (m.material.opacity = pulse));
  // Kamera hinter dem eigenen Wagen
  const car = pred || me || Object.values(view?.players || {})[0];
  if (car) {
    const fx = Math.sin(car.heading),
      fz = Math.cos(car.heading),
      spd = Math.hypot(car.vx, car.vz),
      back = 8.5 + spd * 0.05;
    const want = new THREE.Vector3(car.x - fx * back, 3.6 + spd * 0.02, car.z - fz * back),
      look = new THREE.Vector3(car.x + fx * 6, 1.2, car.z + fz * 6);
    const k = camPos.lengthSq() === 0 ? 1 : 1 - Math.exp(-dt * 7);
    camPos.lerp(want, k);
    camLook.lerp(look, camLook.lengthSq() === 0 ? 1 : 1 - Math.exp(-dt * 10));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // Hochkant sieht man sonst kaum die Kurve: breiterer Blick
    const fov = (camera.aspect < 1 ? 78 : 60) + Math.min(14, spd * 0.22) + (now < (car.boostUntil || 0) ? 6 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
  renderer.render(scene, camera);
}
function emitSparks(p, charge) {
  if (sparkData.length > 220) return;
  const c = charge > 1.5 ? [1, 0.55, 0.15] : charge > 0.65 ? [0.45, 0.75, 1] : [1, 0.95, 0.85];
  const fx = Math.sin(p.heading),
    fz = Math.cos(p.heading);
  for (const side of [-1, 1]) {
    const x = p.x - fx * 1.4 + fz * side * 1,
      z = p.z - fz * 1.4 - fx * side * 1;
    sparkData.push({ x, y: 0.3, z, vx: -fx * 4 + (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: -fz * 4 + (Math.random() - 0.5) * 3, life: 0.25 + Math.random() * 0.2, r: c[0], g: c[1], b: c[2] });
  }
}

/* ---------- HUD ---------- */
let hudKey = "";
function paintHud(me, now) {
  if (!view) return;
  const all = Object.entries(view.players).sort(([, a], [, b]) => a.place - b.place);
  const car = pred || me;
  if (me) {
    $("rLap").textContent = `${Math.min(me.lap + 1, meta.laps)}/${meta.laps}`;
    $("rTime").textContent = me.finished ? fmt(me.finishTime) : S.room?.phase === "playing" && now >= S.room.round.startsAt ? fmt(now - me.lapAt) : "0:00.0";
    $("rPos").textContent = me.place + ".";
    $("rOf").textContent = "von " + all.length;
    $("rSpd").textContent = Math.round(Math.hypot(car.vx, car.vz) * 3.6);
    const charge = Math.min(1, (car.drift || 0) / 2.5);
    const bar = $("rCharge");
    bar.style.transform = `scaleX(${charge})`;
    bar.className = car.drift > 1.5 ? "hot" : car.drift > 0.65 ? "warm" : "";
    root.classList.toggle("drafting", now < (car.draftUntil || 0));
  }
  const key = all.map(([id, p]) => id + p.place + p.lap + p.finished).join();
  if (key !== hudKey) {
    hudKey = key;
    $("rList").innerHTML = all
      .map(([id, p]) => `<li class="${id === meId() ? "me" : ""}"><span class="n">${p.place}.</span><span class="dot" style="background:${esc(figOf(id).top)}"></span><b>${esc(nameOf(id))}</b><span class="l">${p.finished ? "Ziel" : `R ${Math.min(p.lap + 1, meta.laps)}`}</span></li>`)
      .join("");
  }
}
let mapBox = null;
function paintMap(me) {
  const c = mapCtx,
    W = mapCanvas.width,
    H = mapCanvas.height;
  if (!mapBox || mapBox.track !== track) {
    const xs = track.points.map((p) => p.x),
      zs = track.points.map((p) => p.z),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs),
      sc = Math.min((W - 24) / (maxX - minX), (H - 24) / (maxZ - minZ));
    mapBox = { track, sc, ox: (W - (maxX - minX) * sc) / 2 - minX * sc, oz: (H - (maxZ - minZ) * sc) / 2 - minZ * sc };
  }
  // Norden oben, x gespiegelt, damit Links-Kurven auch links aussehen
  const P = (x, z) => [W - (mapBox.ox + x * mapBox.sc), H - (mapBox.oz + z * mapBox.sc)];
  c.clearRect(0, 0, W, H);
  c.lineJoin = c.lineCap = "round";
  c.beginPath();
  track.points.forEach((p, i) => (i ? c.lineTo(...P(p.x, p.z)) : c.moveTo(...P(p.x, p.z))));
  c.closePath();
  c.strokeStyle = "rgba(26,18,13,.55)";
  c.lineWidth = 9;
  c.stroke();
  c.strokeStyle = "#f3ead8";
  c.lineWidth = 4;
  c.stroke();
  c.fillStyle = "#e86a2c";
  for (const p of track.pads) {
    const [x, y] = P(p.x, p.z);
    c.fillRect(x - 2, y - 2, 4, 4);
  }
  const [sx, sy] = P(track.points[0].x, track.points[0].z);
  c.fillStyle = "#2a211b";
  c.fillRect(sx - 4, sy - 4, 8, 8);
  for (const [id, p0] of Object.entries(view?.players || {})) {
    const p = id === meId() && pred ? pred : p0,
      [x, y] = P(p.x, p.z),
      mine = id === meId();
    c.beginPath();
    c.arc(x, y, mine ? 6 : 4.5, 0, Math.PI * 2);
    c.fillStyle = figOf(id).top;
    c.fill();
    c.lineWidth = mine ? 2.5 : 1.5;
    c.strokeStyle = mine ? "#fff8ec" : "rgba(26,18,13,.8)";
    c.stroke();
  }
}

// Zum Testen im Browser
window.GiGRaceClient = { state: () => ({ active, pred, view, keys }) };
