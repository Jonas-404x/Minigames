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
// Wasserfläche mit leichtem Wellenmuster
function water(color, x, z, w, h) {
  const tex = canvasTexture(128, 128, (g, cw, ch) => {
    g.fillStyle = color;
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = "rgba(255,255,255,.14)";
    g.lineWidth = 2;
    for (let k = 0; k < 14; k++) {
      const y = Math.random() * ch,
        x0 = Math.random() * cw;
      g.beginPath();
      g.moveTo(x0, y);
      g.quadraticCurveTo(x0 + 8, y - 3, x0 + 16, y);
      g.stroke();
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: repeatTex(tex, w / 40, h / 40) }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, -0.02, z);
  scene.add(m);
  return m;
}
const THEMES = {
  coast: {
    name: "Küstenkurs",
    fog: "#f1dcc0",
    skyTop: "#8fb8d0",
    ground: "#9fb66f",
    road: "#57504d",
    side: "#e9dcc4",
    gravel: "#d8c39a",
    kerb: "#c4553f",
    wood: "#8a5a35",
    sun: "#fff1d6",
    amb: 1.05,
    pine: 0.35,
    greens: ["#5f7a4c", "#6f8c50", "#4f6b44", "#7f9a5a"],
    hills: ["#8ea56a", "#7f9862", "#97ad74"],
    water: (x, z, m) => x > 500 - m,
    build({ inst, dummy, rand, box, free }) {
      water("#5f9aa6", 1250, 0, 1500, 3000);
      const sand = new THREE.Mesh(new THREE.PlaneGeometry(60, 3000), mat("#e6d3a8"));
      sand.rotation.x = -Math.PI / 2;
      sand.position.set(495, -0.03, 0);
      scene.add(sand);
      // Leuchtturm auf den Felsen
      const tower = new THREE.Group();
      tower.position.set(520, 0, box.z0 + 60);
      scene.add(tower);
      for (let k = 0; k < 5; k++) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.4 - k * 0.3, 3.7 - k * 0.3, 5.5, 14), mat(k % 2 ? "#c4553f" : "#f3ead8"));
        ring.position.y = 2.75 + k * 5.5;
        tower.add(ring);
      }
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3, 10), new THREE.MeshBasicMaterial({ color: "#ffe6a0" }));
      lamp.position.y = 29;
      tower.add(lamp);
      const top = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3, 10), mat("#2b2522"));
      top.position.y = 32;
      tower.add(top);
      inst(new THREE.DodecahedronGeometry(6, 0), new THREE.MeshLambertMaterial({ color: "#8f8a82", flatShading: true }), [[512, box.z0 + 52], [530, box.z0 + 70], [505, box.z0 + 75]], ([x, z]) => {
        dummy.position.set(x, 1, z);
        dummy.scale.set(1.2, 0.6, 1);
      });
      // Segelboote
      const boats = [];
      for (let k = 0; k < 7; k++) boats.push([560 + rand() * 260, box.z0 + rand() * (box.z1 - box.z0), rand() * 6]);
      inst(new THREE.BoxGeometry(2.4, 1.2, 7), mat("#f3ead8"), boats, ([x, z, a]) => {
        dummy.position.set(x, 0.4, z);
        dummy.rotation.y = a;
      });
      const sail = new THREE.BufferGeometry();
      sail.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, -2.5, 0, 11, 0, 0, 1, 2.5], 3));
      sail.computeVertexNormals();
      inst(sail, new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.DoubleSide }), boats, ([x, z, a]) => {
        dummy.position.set(x, 0, z);
        dummy.rotation.y = a;
      }, (_, k) => (k % 3 ? "#fff8ec" : "#e86a2c"));
      // Strandhütten zwischen Wiese und Sand
      const huts = [];
      for (let z = box.z0 + 120; z < box.z1 - 40; z += 70) if (free(470, z, 10)) huts.push([470, z]);
      inst(new THREE.BoxGeometry(4, 3, 4), new THREE.MeshLambertMaterial({ color: "#ffffff" }), huts, ([x, z]) => dummy.position.set(x, 1.5, z), (_, k) => ["#3d6fa3", "#f3ead8", "#e5a630", "#2f8a78"][k % 4]);
      inst(new THREE.ConeGeometry(3.3, 1.8, 4), mat("#c4553f"), huts, ([x, z]) => {
        dummy.position.set(x, 3.9, z);
        dummy.rotation.y = Math.PI / 4;
      });
    },
  },
  alpine: {
    name: "Alpenkehren",
    fog: "#e3e6e1",
    skyTop: "#9cb9d6",
    ground: "#8aa274",
    road: "#524d4b",
    side: "#eee8dc",
    gravel: "#cfc7b6",
    kerb: "#b94b3a",
    wood: "#7a4f30",
    sun: "#ffffff",
    amb: 1.1,
    pine: 0.8,
    greens: ["#3f5a45", "#4a6a4c", "#35503d", "#5b7a55"],
    hills: ["#7d9270", "#6f866a", "#889b78"],
    build({ inst, dummy, rand, cx, cz, free, openSpot, blocked }) {
      // Berge mit Schneekappen ringsum
      const peaks = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + rand() * 0.25,
          r = 640 + rand() * 180;
        peaks.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, 150 + rand() * 120, 110 + rand() * 50]);
      }
      const rock = new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true });
      inst(new THREE.ConeGeometry(1, 1, 7), rock, peaks, ([x, z, h, r]) => {
        dummy.position.set(x, h / 2 - 6, z);
        dummy.scale.set(r, h, r);
      }, (_, k) => (k % 2 ? "#8c958e" : "#7b857f"));
      inst(new THREE.ConeGeometry(1, 1, 7), mat("#f6f2ea"), peaks, ([x, z, h, r]) => {
        dummy.position.set(x, h - 6 - h * 0.15, z);
        dummy.scale.set(r * 0.31, h * 0.31, r * 0.31);
      });
      // Bergsee im Innenfeld
      const lake = openSpot(26);
      if (lake) {
        const r = Math.min(46, lake[2] - 22);
        const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), mat("#6f9fb3"));
        m.rotation.x = -Math.PI / 2;
        m.position.set(lake[0], 0.01, lake[1]);
        scene.add(m);
        const shore = new THREE.Mesh(new THREE.RingGeometry(r, r + 3, 28), mat("#c9c1ad"));
        shore.rotation.x = -Math.PI / 2;
        shore.position.set(lake[0], 0.005, lake[1]);
        scene.add(shore);
        blocked.push([lake[0], lake[1], r + 6]);
      }
      // Holzhütten
      const huts = [];
      for (let t = 0; huts.length < 6 && t < 400; t++) {
        const a = rand() * Math.PI * 2,
          r = 60 + rand() * 260,
          x = cx + Math.cos(a) * r,
          z = cz + Math.sin(a) * r;
        if (free(x, z, 16)) {
          huts.push([x, z, rand() * 3]);
          blocked.push([x, z, 10]);
        }
      }
      inst(new THREE.BoxGeometry(8, 4.5, 6), mat("#8a5a35"), huts, ([x, z, a]) => {
        dummy.position.set(x, 2.25, z);
        dummy.rotation.y = a;
      });
      const roof = new THREE.CylinderGeometry(0.01, 5, 3, 4, 1);
      roof.rotateY(Math.PI / 4);
      inst(roof, mat("#5a3a2a"), huts, ([x, z, a]) => {
        dummy.position.set(x, 6, z);
        dummy.rotation.y = a;
        dummy.scale.set(1.3, 1, 1);
      });
      inst(new THREE.BoxGeometry(8.2, 0.6, 6.2), mat("#f6f2ea"), huts, ([x, z, a]) => {
        dummy.position.set(x, 7.2, z);
        dummy.rotation.y = a;
        dummy.scale.set(0.3, 1, 0.3);
      });
    },
  },
  night: {
    name: "Hafen bei Nacht",
    fog: "#2a2333",
    skyTop: "#120f1c",
    hemi: "#a39dd0",
    ground: "#45413d",
    road: "#47413f",
    side: "#7a7068",
    gravel: "#5a524a",
    kerb: "#b8573d",
    wood: "#6a4329",
    sun: "#b9b2ff",
    amb: 1.25,
    pine: 0.5,
    trees: 40,
    bushes: 50,
    greens: ["#2f3d33", "#35473a", "#283429"],
    hills: ["#25212c", "#2c2733"],
    water: (x, z, m) => z > 225 - m,
    build({ lite, inst, dummy, rand, box, free, scatter, blocked, segs, at, n, W, V }) {
      water("#1d2a3a", 0, 1225, 3000, 2000);
      const quay = new THREE.Mesh(new THREE.BoxGeometry(3000, 1.2, 4), mat("#5a524a"));
      quay.position.set(0, 0, 225);
      scene.add(quay);
      // Kräne am Kai
      for (let k = 0; k < 6; k++) {
        const x = box.x0 + 80 + k * ((box.x1 - box.x0 - 160) / 5),
          crane = new THREE.Group();
        crane.position.set(x, 0, 218);
        scene.add(crane);
        const red = mat(k % 2 ? "#c4553f" : "#e5a630");
        for (const [lx, lz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1, 30, 1), red);
          leg.position.set(lx, 15, lz);
          crane.add(leg);
        }
        const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 10), red);
        deck.position.y = 31;
        crane.add(deck);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 60), red);
        boom.position.set(0, 33, 18);
        crane.add(boom);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), new THREE.MeshBasicMaterial({ color: "#ff5a4a" }));
        tip.position.set(0, 34.5, 47);
        crane.add(tip);
      }
      // Containerstapel
      const stacks = scatter(lite ? 14 : 46, 12, (x, z) => z > -10 || x < 0 || x > 360);
      const boxes = [];
      stacks.forEach(([x, z, k, r]) => {
        const h = 1 + Math.floor(r * 3),
          a = Math.round(r * 4) * (Math.PI / 2);
        for (let y = 0; y < h; y++) boxes.push([x, z, y, a]);
        blocked.push([x, z, 8]);
      });
      inst(new THREE.BoxGeometry(2.6, 2.6, 6.2), new THREE.MeshLambertMaterial({ color: "#ffffff" }), boxes, ([x, z, y, a]) => {
        dummy.position.set(x, 1.3 + y * 2.6, z);
        dummy.rotation.y = a;
      }, (_, k) => ["#b8573d", "#3d6fa3", "#2f8a78", "#e5a630", "#6b5a8a", "#8a8a8a"][(k * 7) % 6]);
      // Hallen mit erleuchteten Fenstern
      const win = canvasTexture(128, 64, (g, w, h) => {
        g.fillStyle = "#3a3440";
        g.fillRect(0, 0, w, h);
        for (let y = 8; y < h - 8; y += 18)
          for (let x = 6; x < w - 6; x += 16) {
            g.fillStyle = Math.random() < 0.55 ? "#ffcf7a" : "#26222c";
            g.fillRect(x, y, 10, 10);
          }
      });
      const winMat = new THREE.MeshLambertMaterial({ map: win, emissive: "#ffffff", emissiveMap: win, emissiveIntensity: 0.9 }),
        roofMat = mat("#2a2630");
      for (let t = 0, made = 0; made < (lite ? 3 : 7) && t < 300; t++) {
        const x = box.x0 + rand() * (box.x1 - box.x0),
          z = box.z0 + rand() * (box.z1 - box.z0 - 60);
        if (!free(x, z, 30)) continue;
        const hgt = 10 + rand() * 18;
        const hall = new THREE.Mesh(new THREE.BoxGeometry(28, hgt, 18), [winMat, winMat, roofMat, roofMat, winMat, winMat]);
        hall.position.set(x, hgt / 2, z);
        hall.rotation.y = Math.round(rand() * 4) * (Math.PI / 2);
        scene.add(hall);
        blocked.push([x, z, 24]);
        made++;
      }
      // Straßenlaternen mit Lichtkegel auf dem Asphalt
      const lamps = [];
      for (let i = 0; i < n; i += 14) {
        const side = (i / 14) % 2 ? 1 : -1;
        lamps.push([...at(i, side * (W / 2 + V + 1.5)), side, ...at(i, side * (W / 2 - 2))]);
      }
      inst(new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6), mat("#4a4450"), lamps, ([x, z]) => dummy.position.set(x, 3.25, z));
      inst(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffd890" }), lamps, ([x, z]) => dummy.position.set(x, 6.6, z));
      const pool = canvasTexture(128, 128, (g, w, h) => {
        const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        r.addColorStop(0, "rgba(255,210,140,.55)");
        r.addColorStop(1, "rgba(255,210,140,0)");
        g.fillStyle = r;
        g.fillRect(0, 0, w, h);
      });
      inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), lamps, ([, , , , px, pz]) => {
        dummy.position.set(px, 0.1, pz);
        dummy.rotation.x = -Math.PI / 2;
        dummy.scale.set(18, 18, 1);
      });
      // Sterne und Mond
      const stars = [];
      for (let k = 0; k < 500; k++) {
        const a = rand() * Math.PI * 2,
          e = 0.15 + rand() * 1.3;
        stars.push(Math.cos(a) * Math.cos(e) * 1000, Math.sin(e) * 1000, Math.sin(a) * Math.cos(e) * 1000);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: "#fff8ec", size: 2, sizeAttenuation: false, fog: false })));
      const moon = new THREE.Mesh(new THREE.CircleGeometry(30, 24), new THREE.MeshBasicMaterial({ color: "#f3ead8", fog: false }));
      moon.position.set(-500, 420, -700);
      moon.lookAt(0, 0, 0);
      scene.add(moon);
    },
  },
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
const fps = { time: 0, frames: 0, told: false };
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
/* ---------- Strecke ---------- */
// Fester Zufall je Strecke, damit alle Spieler dieselbe Landschaft sehen.
function rng(seed) {
  let a = 0;
  for (const ch of String(seed)) a = (a * 31 + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function repeatTex(t, x = 1, y = 1) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(x, y);
  t.anisotropy = 4;
  return t;
}
function grain(g, w, h, base, n, amount) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${amount})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
// Linkes Lot und Kurvenmaß je Abschnitt (positiv = Linkskurve).
function trackInfo() {
  const segs = track.segments,
    n = segs.length,
    side = (s) => [s.dz / s.length, -s.dx / s.length],
    ang = segs.map((s) => Math.atan2(s.dx, s.dz));
  const normals = segs.map((s, i) => {
    const [ax, az] = side(s),
      [px, pz] = side(segs[(i - 1 + n) % n]),
      l = Math.hypot(ax + px, az + pz) || 1;
    return [(ax + px) / l, (az + pz) / l];
  });
  const turn = segs.map((_, i) => RS.wrap(ang[(i + 5) % n] - ang[(i - 5 + n) % n]));
  return { segs, n, normals, turn, ang };
}
// Band entlang der Strecke zwischen zwei seitlichen Abständen (positiv = links).
// mask(i) wählt Abschnitte aus, uvLen ist die Texturlänge in Metern.
function ribbon(info, o1, o2, y, material, { mask = null, uvLen = 10 } = {}) {
  const { segs, n, normals } = info,
    v = [],
    uv = [];
  for (let i = 0; i < n; i++) {
    if (mask && !mask(i)) continue;
    const s = segs[i],
      j = (i + 1) % n,
      t = segs[j],
      [ax, az] = normals[i],
      [bx, bz] = normals[j],
      v1 = s.at / uvLen,
      v2 = (s.at + s.length) / uvLen;
    const q = [
      [s.x + ax * o1, s.z + az * o1, 0, v1],
      [s.x + ax * o2, s.z + az * o2, 1, v1],
      [t.x + bx * o2, t.z + bz * o2, 1, v2],
      [t.x + bx * o1, t.z + bz * o1, 0, v2],
    ];
    for (const k of [0, 2, 1, 0, 3, 2]) {
      v.push(q[k][0], y, q[k][1]);
      uv.push(q[k][2], q[k][3]);
    }
  }
  if (!v.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  scene.add(m);
  return m;
}
function buildScene() {
  disposeScene();
  scene = new THREE.Scene();
  const T = theme,
    W = track.width,
    V = RS.VERGE || 3,
    night = meta.track === "night",
    lite = !!S.perf?.(),
    rand = rng(track.id),
    info = trackInfo(),
    { segs, n, normals, turn } = info;
  scene.fog = new THREE.Fog(T.fog, 170, 720);
  scene.add(new THREE.HemisphereLight(T.hemi || T.skyTop, T.ground, T.amb));
  const sun = new THREE.DirectionalLight(T.sun, night ? 0.8 : 1.3);
  sun.position.set(-120, 160, 80);
  scene.add(sun);
  // Himmel: Verlauf vom Horizont nach oben
  {
    const g = new THREE.SphereGeometry(1100, 32, 16),
      pos = g.attributes.position,
      cols = [],
      lo = new THREE.Color(T.fog),
      hi = new THREE.Color(T.skyTop),
      c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const k = Math.max(0, Math.min(1, pos.getY(i) / 500));
      c.copy(lo).lerp(hi, Math.pow(k, 0.6));
      cols.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  }
  // Boden: Wiese mit Mähstreifen
  const grassTex = canvasTexture(256, 256, (g, w, h) => {
    grain(g, w, h, T.ground, 2600, 0.06);
    g.fillStyle = "rgba(255,255,255,.045)";
    g.fillRect(0, 0, w / 2, h);
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ map: repeatTex(grassTex, 110, 110) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  // Kurven erkennen: Randsteine innen und außen, Kiesbett außen
  const corner = (i) => Math.abs(turn[i]) > 0.32,
    sharp = (i) => Math.abs(turn[i]) > 0.75,
    near = (f, i, r = 4) => {
      for (let k = -r; k <= r; k++) if (f((i + k + n) % n)) return true;
      return false;
    };
  // Seitenstreifen (zählt noch als Strecke), Asphalt mit Linien
  const vergeTex = canvasTexture(64, 128, (g, w, h) => grain(g, w, h, T.side, 500, 0.05));
  const vergeMat = new THREE.MeshLambertMaterial({ map: repeatTex(vergeTex) });
  ribbon(info, W / 2 - 0.2, W / 2 + V, 0.0, vergeMat, { uvLen: 8 });
  ribbon(info, -W / 2 - V, -W / 2 + 0.2, 0.0, vergeMat, { uvLen: 8 });
  const gravelTex = canvasTexture(64, 128, (g, w, h) => grain(g, w, h, T.gravel, 900, 0.1));
  const gravelMat = new THREE.MeshLambertMaterial({ map: repeatTex(gravelTex) });
  ribbon(info, W / 2 + V, W / 2 + V + 9, -0.02, gravelMat, { uvLen: 8, mask: (i) => turn[i] < -0.5 && near(sharp, i, 3) });
  ribbon(info, -W / 2 - V - 9, -W / 2 - V, -0.02, gravelMat, { uvLen: 8, mask: (i) => turn[i] > 0.5 && near(sharp, i, 3) });
  const roadTex = canvasTexture(128, 256, (g, w, h) => {
    grain(g, w, h, T.road, 3500, 0.05);
    g.fillStyle = "rgba(0,0,0,.08)";
    g.fillRect(w * 0.22, 0, w * 0.12, h);
    g.fillRect(w * 0.66, 0, w * 0.12, h);
    g.fillStyle = "#efe6d4";
    g.fillRect(3, 0, 5, h);
    g.fillRect(w - 8, 0, 5, h);
    g.globalAlpha = 0.85;
    g.fillRect(w / 2 - 2, 0, 4, h * 0.42);
  });
  ribbon(info, -W / 2, W / 2, 0.03, new THREE.MeshLambertMaterial({ map: repeatTex(roadTex) }), { uvLen: 14 });
  const kerbTex = canvasTexture(32, 64, (g, w, h) => {
    g.fillStyle = T.kerb;
    g.fillRect(0, 0, w, h / 2);
    g.fillStyle = "#f6efe2";
    g.fillRect(0, h / 2, w, h / 2);
  });
  const kerbMat = new THREE.MeshLambertMaterial({ map: repeatTex(kerbTex) });
  ribbon(info, W / 2 - 0.4, W / 2 + 1.3, 0.07, kerbMat, { uvLen: 3.2, mask: (i) => near(corner, i, 2) });
  ribbon(info, -W / 2 - 1.3, -W / 2 + 0.4, 0.07, kerbMat, { uvLen: 3.2, mask: (i) => near(corner, i, 2) });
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
    m.position.set(p.x, 0.09, p.z);
    scene.add(m);
    pads.push(m);
  }
  const dummy = new THREE.Object3D(),
    col = new THREE.Color();
  // Viele gleiche Teile in einem Aufruf; color(k) färbt einzeln.
  const inst = (geo, material, spots, place, color) => {
    if (!spots.length) return null;
    const m = new THREE.InstancedMesh(geo, material, spots.length);
    spots.forEach((sp, k) => {
      dummy.position.set(0, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      place(sp, k);
      dummy.updateMatrix();
      m.setMatrixAt(k, dummy.matrix);
      if (color) m.setColorAt(k, col.set(color(sp, k)));
    });
    scene.add(m);
    return m;
  };
  const at = (i, off) => {
    const s = segs[(i + n) % n],
      [nx, nz] = normals[(i + n) % n];
    return [s.x + nx * off, s.z + nz * off, Math.atan2(s.dx, s.dz)];
  };
  // Start/Ziel: Schachbrett, Startbrücke mit Ampel und Banner
  const s0 = segs[0],
    a0 = Math.atan2(s0.dx, s0.dz);
  const checker = canvasTexture(256, 32, (g, w, h) => {
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (x + y) % 2 ? "#f3ead8" : "#2a211b";
        g.fillRect((x * w) / 16, (y * h) / 2, w / 16, h / 2);
      }
  });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.6), new THREE.MeshBasicMaterial({ map: checker }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = a0;
  line.position.set(s0.x, 0.08, s0.z);
  scene.add(line);
  const gate = new THREE.Group();
  gate.position.set(s0.x, 0, s0.z);
  gate.rotation.y = a0;
  scene.add(gate);
  const steel = mat(night ? "#3b3540" : "#4b4a4f");
  for (const sx of [-W / 2 - 2, W / 2 + 2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.5, 0.7), steel);
    post.position.set(sx, 3.75, 0);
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
  const bm = new THREE.MeshBasicMaterial({ map: banner });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W + 4.8, 1.7, 0.4), [steel, steel, steel, steel, bm, bm]);
  sign.position.set(0, 7, 0);
  gate.add(sign);
  for (let k = 0; k < 5; k++) {
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.32, 14), new THREE.MeshBasicMaterial({ color: "#c2452f" }));
    lamp.position.set((k - 2) * 0.9, 5.7, -0.21);
    lamp.rotation.y = Math.PI;
    gate.add(lamp);
  }
  // Tribüne an der Start-Geraden, rechts
  {
    const stand = new THREE.Group(),
      [x, z, a] = at(Math.round(n * 0.012), -(W / 2 + V + 7));
    stand.position.set(x, 0, z);
    stand.rotation.y = a;
    scene.add(stand);
    const crowd = canvasTexture(512, 64, (g, w, h) => {
      g.fillStyle = "#3a2e27";
      g.fillRect(0, 0, w, h);
      const tones = ["#e86a2c", "#2f8a78", "#f2b632", "#3d6fa3", "#c2452f", "#fff3dc", "#8a5a9a", "#5a9a5a"];
      for (let i = 0; i < 260; i++) {
        g.fillStyle = tones[(Math.random() * tones.length) | 0];
        const px = Math.random() * w,
          py = 10 + Math.random() * (h - 20);
        g.beginPath();
        g.arc(px, py, 4 + Math.random() * 2, 0, Math.PI * 2);
        g.fill();
      }
    });
    const crowdMat = new THREE.MeshLambertMaterial({ map: crowd }),
      concrete = mat("#cfc6b8");
    for (let r = 0; r < 4; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 42), [concrete, concrete, concrete, concrete, concrete, concrete]);
      step.position.set(-(r * 2.2 + 1.1), 0.55 + r * 1.1, 0);
      stand.add(step);
      const people = new THREE.Mesh(new THREE.PlaneGeometry(42, 1), crowdMat);
      people.position.set(-(r * 2.2 + 0.2), 1.6 + r * 1.1, 0);
      people.rotation.y = Math.PI / 2;
      stand.add(people);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 44), mat(T.kerb));
    roof.position.set(-4.6, 7.6, 0);
    roof.rotation.z = -0.08;
    stand.add(roof);
    for (const pz of [-20, 0, 20]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 7.6, 0.35), steel);
      p.position.set(-9, 3.8, pz);
      stand.add(p);
    }
  }
  // Kurven: Reifenstapel hinter dem Kiesbett, Pfeiltafeln außen
  const tireSpots = [],
    chevSpots = [];
  for (let i = 0; i < n; i += 3) {
    if (!near(sharp, i, 2)) continue;
    const outside = turn[i] > 0 ? -1 : 1;
    const [x, z, a] = at(i, outside * (W / 2 + V + 10.5));
    tireSpots.push([x, z, a]);
  }
  for (let i = 0; i < n; i++) {
    if (!sharp(i) || !(i % 6 === 0)) continue;
    const outside = turn[i] > 0 ? -1 : 1;
    const [x, z, a] = at(i, outside * (W / 2 + V + 2.5));
    if (RS.nearest(track, { x, z }).distance > W / 2 + V + 1) chevSpots.push([x, z, a, turn[i] > 0 ? -1 : 1]);
  }
  const tireMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  for (let h = 0; h < (lite ? 1 : 3); h++)
    inst(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 10), tireMat, tireSpots, ([x, z, a]) => {
      dummy.position.set(x, 0.21 + h * 0.42, z);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(1, 1, 1);
    }, (_, k) => ((k + h) % 3 === 0 ? "#f3ead8" : (k + h) % 3 === 1 ? T.kerb : "#2b2522"));
  const chevTex = (dir) =>
    canvasTexture(256, 96, (g, w, h) => {
      g.fillStyle = "#fff3dc";
      g.fillRect(0, 0, w, h);
      g.fillStyle = T.kerb;
      for (let k = 0; k < 3; k++) {
        const x = 40 + k * 70;
        g.beginPath();
        if (dir < 0) {
          g.moveTo(x + 34, 12);
          g.lineTo(x + 6, h / 2);
          g.lineTo(x + 34, h - 12);
          g.lineTo(x + 52, h - 12);
          g.lineTo(x + 24, h / 2);
          g.lineTo(x + 52, 12);
        } else {
          g.moveTo(x, 12);
          g.lineTo(x + 28, h / 2);
          g.lineTo(x, h - 12);
          g.lineTo(x + 18, h - 12);
          g.lineTo(x + 46, h / 2);
          g.lineTo(x + 18, 12);
        }
        g.fill();
      }
    });
  const chevMats = { "-1": new THREE.MeshBasicMaterial({ map: chevTex(-1) }), 1: new THREE.MeshBasicMaterial({ map: chevTex(1) }) };
  for (const [x, z, a, dir] of chevSpots) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), chevMats[dir]);
    board.position.set(x, 1.5, z);
    board.rotation.y = a + Math.PI;
    scene.add(board);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), steel);
    back.position.set(x, 1.5, z);
    back.rotation.y = a;
    scene.add(back);
  }
  // Zaunpfosten mit Seil an den Geraden
  const postSpots = [];
  for (let i = 0; i < n; i += 2) {
    if (near(sharp, i, 4)) continue;
    for (const side of [-1, 1]) {
      const [x, z] = at(i, side * (W / 2 + V + 1.2));
      postSpots.push([x, z]);
    }
  }
  inst(new THREE.BoxGeometry(0.18, 1.1, 0.18), mat(T.wood), postSpots, ([x, z]) => dummy.position.set(x, 0.55, z));
  // Landschaft zufällig, aber für alle gleich
  const xs = track.points.map((p) => p.x),
    zs = track.points.map((p) => p.z),
    box = { x0: Math.min(...xs) - 260, x1: Math.max(...xs) + 260, z0: Math.min(...zs) - 260, z1: Math.max(...zs) + 260 },
    cx = (box.x0 + box.x1) / 2,
    cz = (box.z0 + box.z1) / 2;
  const blocked = [];
  const free = (x, z, margin) => RS.nearest(track, { x, z }).distance > W / 2 + V + margin && blocked.every(([bx, bz, r]) => Math.hypot(x - bx, z - bz) > r) && (!T.water || !T.water(x, z, 6));
  const scatter = (count, margin, f = () => true) => {
    const out = [];
    for (let tries = 0; out.length < count && tries < count * 8; tries++) {
      const x = box.x0 + rand() * (box.x1 - box.x0),
        z = box.z0 + rand() * (box.z1 - box.z0);
      if (f(x, z) && free(x, z, margin)) out.push([x, z, 0.7 + rand() * 0.7, rand()]);
    }
    return out;
  };
  // Freier Platz im Innenfeld für etwas Großes (See, Halle)
  const openSpot = (r) => {
    let best = null;
    for (let x = box.x0 + 260; x < box.x1 - 260; x += 8)
      for (let z = box.z0 + 260; z < box.z1 - 260; z += 8) {
        const d = RS.nearest(track, { x, z }).distance;
        if (!best || d > best[2]) best = [x, z, d];
      }
    return best && best[2] > r + W / 2 + V + 8 ? best : null;
  };
  T.build?.({ lite, scene, inst, dummy, col, mat, rand, box, cx, cz, at, free, scatter, blocked, openSpot, W, V, n, segs });
  // Bäume: Nadel- und Laubbäume in Grüntönen
  const trees = scatter(Math.round((T.trees ?? 260) * (lite ? 0.3 : 1)), 9);
  const pines = trees.filter((t) => t[3] < T.pine),
    leafy = trees.filter((t) => t[3] >= T.pine);
  const leafMat = new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true });
  const greens = T.greens;
  inst(new THREE.ConeGeometry(2.4, 5.2, 7), leafMat, pines, ([x, z, k]) => {
    dummy.position.set(x, 3.6 * k + 1.6 * k, z);
    dummy.scale.setScalar(k);
  }, (t, k) => greens[k % greens.length]);
  inst(new THREE.ConeGeometry(3.1, 5, 7), leafMat, pines, ([x, z, k]) => {
    dummy.position.set(x, 3.6 * k - 0.4 * k, z);
    dummy.scale.setScalar(k);
  }, (t, k) => greens[(k + 1) % greens.length]);
  inst(new THREE.IcosahedronGeometry(2.9, 0), leafMat, leafy, ([x, z, k, r]) => {
    dummy.position.set(x, 4.6 * k, z);
    dummy.rotation.set(r * 3, r * 5, 0);
    dummy.scale.set(k, k * 0.9, k);
  }, (t, k) => greens[(k + 2) % greens.length]);
  inst(new THREE.CylinderGeometry(0.3, 0.42, 2.4, 6), mat("#6b4a33"), trees, ([x, z, k]) => {
    dummy.position.set(x, 1.2 * k, z);
    dummy.scale.setScalar(k);
  });
  // Büsche und Steine nah an der Strecke
  if (!lite) inst(new THREE.IcosahedronGeometry(1, 0), leafMat, scatter(T.bushes ?? 160, 5), ([x, z, k, r]) => {
    dummy.position.set(x, 0.5 * k, z);
    dummy.rotation.set(r, r * 4, 0);
    dummy.scale.set(1.3 * k, 0.8 * k, 1.1 * k);
  }, (t, k) => greens[(k + 3) % greens.length]);
  if (!lite) inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), scatter(70, 6), ([x, z, k, r]) => {
    dummy.position.set(x, 0.3 * k, z);
    dummy.rotation.set(r * 2, r * 6, r);
    dummy.scale.set(1.4 * k, 0.8 * k, 1.1 * k);
  }, (t, k) => (k % 2 ? "#9a948b" : "#b3ada3"));
  // Hügel am Horizont
  const hills = [];
  for (let k = 0; k < (lite ? 10 : 22); k++) {
    const a = (k / 22) * Math.PI * 2 + rand() * 0.2,
      r = 520 + rand() * 160;
    const x = cx + Math.cos(a) * r,
      z = cz + Math.sin(a) * r;
    if (!T.water || !T.water(x, z, 60)) hills.push([x, z, 0.7 + rand() * 0.8]);
  }
  inst(new THREE.SphereGeometry(70, 12, 8), new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), hills, ([x, z, k]) => {
    dummy.position.set(x, -18, z);
    dummy.scale.set(k * 1.6, k * 0.75, k * 1.3);
  }, (t, k) => T.hills[k % T.hills.length]);
  // Wolken
  if (!night && !lite) {
    const puffs = [];
    for (let k = 0; k < 14; k++) {
      const a = rand() * Math.PI * 2,
        r = 200 + rand() * 450,
        x = cx + Math.cos(a) * r,
        z = cz + Math.sin(a) * r,
        y = 120 + rand() * 70;
      for (let j = 0; j < 4; j++) puffs.push([x + (j - 1.5) * 16 + rand() * 6, y + rand() * 6, z + rand() * 10, 0.7 + rand() * 0.6]);
    }
    inst(new THREE.IcosahedronGeometry(14, 1), new THREE.MeshLambertMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.35, flatShading: true, fog: false }), puffs, ([x, y, z, k]) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(k * 1.3, k * 0.6, k);
    });
  }
  // Funken für Drift
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(240 * 3), 3));
  sg.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(240 * 3), 3));
  sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  sparkData = [];
  camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2400);
}

/* ---------- Seifenkiste mit Fahrer ---------- */
// Seitenansicht der Kiste (z nach vorn, y nach oben), wird in die Breite gezogen.
const HULL = [[-1.62, 0.3], [1.2, 0.3], [1.82, 0.44], [1.74, 0.62], [0.75, 0.76], [0.32, 0.84], [-0.85, 0.72], [-1.32, 0.98], [-1.62, 0.98]];
let hullGeo = null;
function hullGeometry() {
  if (hullGeo) return hullGeo;
  const sh = new THREE.Shape();
  HULL.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.96, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.07, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);
  g.translate(0.48, 0, 0);
  g.computeVertexNormals();
  return (hullGeo = g);
}
function faceTexture(f) {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 120;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => {
    c.getContext("2d").drawImage(img, 0, 0, 160, 120);
    t.needsUpdate = true;
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(window.GiGFigure.face(f));
  return t;
}
function numberTexture(num, color) {
  return canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = "#fff3dc";
    g.beginPath();
    g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#2b1f17";
    g.font = "700 38px 'IBM Plex Sans', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(num), w / 2, h / 2 + 2);
  });
}
// Kopf mit Frisur und Kopfbedeckung wie im Figuren-Editor
function makeHead(f) {
  const head = new THREE.Group(),
    R = 0.36,
    skin = mat(f.skin),
    hair = mat(f.hairC),
    K = "#2b1f17";
  head.add(new THREE.Mesh(new THREE.SphereGeometry(R, 18, 14), skin));
  const faceMesh = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.01, 18, 10, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.36, Math.PI * 0.36),
    new THREE.MeshLambertMaterial({ map: faceTexture(f), transparent: true, depthWrite: false }),
  );
  head.add(faceMesh);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), skin);
    ear.position.set(sx * R, -0.02, -0.02);
    head.add(ear);
  }
  const covered = f.hat !== "none" && window.GiGFigure.COVERING?.has(f.hat);
  const capGeo = (k = 1.07, len = 0.5) => new THREE.SphereGeometry(R * k, 18, 10, 0, Math.PI * 2, 0, Math.PI * len);
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    head.add(o);
    return o;
  };
  // Frisur: Kappe nach hinten gekippt, damit Stirn frei bleibt
  const capHair = () => add(capGeo(), hair, 0, 0.01, -0.03, -0.45);
  if (!covered || f.hair === "afro" || f.hair === "pigtails" || f.hair === "long")
    switch (f.hair) {
      case "short":
        capHair();
        break;
      case "buzz":
        add(capGeo(1.03, 0.46), hair, 0, 0, -0.02, -0.4);
        break;
      case "long":
        if (!covered) capHair();
        add(new THREE.BoxGeometry(0.66, 0.62, 0.24), hair, 0, -0.18, -0.24, 0.08);
        break;
      case "curly":
        capHair();
        for (const [x, y, z] of [[-0.24, 0.2, 0.08], [0, 0.32, 0.06], [0.24, 0.2, 0.08], [-0.2, 0.22, -0.2], [0.2, 0.22, -0.2], [0, 0.28, -0.24]]) add(new THREE.SphereGeometry(0.15, 8, 6), hair, x, y, z);
        break;
      case "bun":
        capHair();
        add(new THREE.SphereGeometry(0.15, 10, 8), hair, 0, 0.36, -0.18);
        break;
      case "spiky":
        capHair();
        for (const [x, z, rx, rz] of [[-0.18, 0.05, -0.2, 0.5], [0, 0.08, -0.1, 0], [0.18, 0.05, -0.2, -0.5], [-0.1, -0.15, -0.6, 0.3], [0.1, -0.15, -0.6, -0.3]]) add(new THREE.ConeGeometry(0.09, 0.3, 6), hair, x, 0.36, z, rx, 0, rz);
        break;
      case "mohawk":
        add(capGeo(1.02, 0.45), mat(window.GiGFigure.shade(f.hairC, -0.15)), 0, 0, -0.02, -0.4);
        add(new THREE.BoxGeometry(0.1, 0.26, 0.62), hair, 0, 0.36, -0.06, -0.15);
        break;
      case "afro":
        add(new THREE.SphereGeometry(0.52, 14, 10), hair, 0, 0.1, -0.1);
        break;
      case "pigtails":
        if (!covered) capHair();
        for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.15, 10, 8), hair, sx * 0.4, -0.06, -0.12);
        break;
    }
  // Kopfbedeckung
  switch (f.hat) {
    case "cap": {
      const m = mat(K);
      add(capGeo(1.09, 0.46), m, 0, 0.02, 0, -0.25);
      add(new THREE.BoxGeometry(0.46, 0.04, 0.32), m, 0, 0.17, 0.4, -0.12);
      break;
    }
    case "beanie": {
      add(capGeo(1.1, 0.48), mat("#3d6fa3"), 0, 0.03, -0.02, -0.2);
      add(new THREE.TorusGeometry(R * 1.06, 0.06, 6, 18), mat("#30598a"), 0, 0.09, -0.01, Math.PI / 2 - 0.2);
      add(new THREE.SphereGeometry(0.1, 8, 6), mat("#7fa3c8"), 0, 0.44, -0.08);
      break;
    }
    case "leaf":
      add(new THREE.SphereGeometry(0.16, 8, 6), mat("#3f9a5a"), 0.12, 0.42, 0, 0, 0, -0.6).scale.set(1.4, 0.35, 0.8);
      break;
    case "phones":
      add(new THREE.TorusGeometry(R * 1.08, 0.035, 6, 16, Math.PI), mat(K), 0, 0, -0.02);
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), mat("#e8662c"), sx * R * 1.05, -0.02, 0, 0, 0, Math.PI / 2);
      break;
    case "propeller": {
      add(capGeo(1.09, 0.46), mat("#e5a630"), 0, 0.02, 0, -0.2);
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 5), mat(K), 0, 0.44, 0);
      const prop = new THREE.Group();
      prop.position.set(0, 0.52, 0);
      for (const [c, r] of [["#3f9a5a", 0], ["#c2452f", Math.PI / 2]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.08), mat(c));
        b.rotation.y = r;
        prop.add(b);
      }
      head.add(prop);
      head.userData.prop = prop;
      break;
    }
    case "cowboy":
      add(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 20), mat("#8b5a2f"), 0, 0.16, 0);
      add(new THREE.CylinderGeometry(0.28, 0.34, 0.34, 14), mat("#a8703d"), 0, 0.34, 0);
      add(new THREE.CylinderGeometry(0.345, 0.345, 0.07, 14), mat("#5a3a1c"), 0, 0.22, 0);
      break;
    case "wizard":
      add(new THREE.ConeGeometry(0.4, 0.95, 14), mat("#47304f"), 0, 0.56, -0.04, -0.15);
      add(new THREE.TorusGeometry(0.38, 0.04, 6, 18), mat("#e5a630"), 0, 0.13, -0.02, Math.PI / 2);
      break;
    case "crown": {
      const gold = mat("#f2b632");
      add(new THREE.CylinderGeometry(0.27, 0.27, 0.18, 12, 1, true), gold, 0, 0.36, -0.02);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.06, 0.16, 5), gold, Math.sin(a) * 0.25, 0.52, -0.02 + Math.cos(a) * 0.25);
      }
      add(new THREE.SphereGeometry(0.05, 6, 5), mat("#c2452f"), 0, 0.38, 0.27);
      break;
    }
  }
  return head;
}
function makeKart(id) {
  const f = figOf(id),
    g = new THREE.Group(),
    body = new THREE.Group(),
    shade = window.GiGFigure.shade;
  g.add(body);
  const paint = new THREE.MeshPhongMaterial({ color: f.top, shininess: 60, specular: "#3a3a3a" }),
    trim = mat(shade(f.top, -0.28)),
    wood = mat("#b5804e"),
    woodDark = mat("#8a5a35"),
    dark = mat("#2b2019"),
    cream = mat("#f3ead8");
  // Kiste in Hemdfarbe, Holzleisten an den Seiten
  body.add(new THREE.Mesh(hullGeometry(), paint));
  for (const sx of [-1, 1]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 2.9), wood);
    plank.position.set(sx * 0.6, 0.5, -0.1);
    body.add(plank);
    const nr = new THREE.Mesh(new THREE.CircleGeometry(0.27, 18), new THREE.MeshBasicMaterial({ map: numberTexture(kartNumber(id)) }));
    nr.position.set(sx * 0.61, 0.62, 0.55);
    nr.rotation.y = (sx * Math.PI) / 2;
    body.add(nr);
  }
  // Rand ums Cockpit und Lehne
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 1.2), trim);
  rim.position.set(0, 0.86, -0.35);
  body.add(rim);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.7, 0.09), woodDark);
  seat.position.set(0, 1.15, -1.02);
  seat.rotation.x = -0.18;
  body.add(seat);
  // Nase mit Plakette
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.16, 14), cream);
  badge.position.set(0, 0.55, 1.93);
  badge.rotation.x = -0.25;
  body.add(badge);
  // Achsen aus Holz, dünne Speichenräder
  const wheels = [];
  for (const z of [1.15, -1.15]) {
    const axle = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.14, 0.2), woodDark);
    axle.position.set(0, 0.42, z);
    body.add(axle);
    for (const sx of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(sx * 1.02, 0.44, z);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.08, 8, 18), dark);
      tire.rotation.y = Math.PI / 2;
      w.add(tire);
      for (let k = 0; k < 3; k++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7, 0.04), cream);
        sp.rotation.x = (k * Math.PI) / 3;
        w.add(sp);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 10), paint);
      hub.rotation.z = Math.PI / 2;
      w.add(hub);
      body.add(w);
      wheels.push(w);
    }
  }
  // Fahrer: Figur aus dem Editor
  const shirt = mat(f.top),
    sleeve = mat(shade(f.top, -0.12)),
    skin = mat(f.skin);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.36, 4, 12), shirt);
  torso.position.set(0, 1.12, -0.55);
  torso.rotation.x = -0.15;
  body.add(torso);
  if (f.pattern === "stripes")
    for (const y of [1.02, 1.2]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.035, 6, 18), mat(shade(f.top, 0.35)));
      ring.position.set(0, y, -0.55);
      ring.rotation.x = Math.PI / 2 - 0.15;
      body.add(ring);
    }
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.5, 3, 8), sleeve);
    arm.position.set(sx * 0.33, 1.2, -0.2);
    arm.rotation.set(Math.PI / 2 - 0.5, 0, -sx * 0.25);
    body.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), skin);
    hand.position.set(sx * 0.2, 1.1, 0.16);
    body.add(hand);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 6, 16), dark);
  wheel.position.set(0, 1.08, 0.2);
  wheel.rotation.x = -0.6;
  body.add(wheel);
  const head = makeHead(f);
  head.position.set(0, 1.78, -0.5);
  body.add(head);
  // Wimpel hinten links
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 5), dark);
  pole.position.set(-0.4, 1.7, -1.45);
  body.add(pole);
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(-0.75, -0.16);
  flagShape.lineTo(0, -0.34);
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), new THREE.MeshLambertMaterial({ color: shade(f.top, 0.55), side: THREE.DoubleSide }));
  flag.rotation.y = Math.PI / 2;
  const flagPivot = new THREE.Group();
  flagPivot.position.set(-0.4, 2.48, -1.45);
  flagPivot.add(flag);
  body.add(flagPivot);
  // Nachts: Scheinwerfer mit Lichtkegel auf der Straße
  if (meta.track === "night") {
    for (const sx of [-0.3, 0.3]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffe6a0" }));
      lamp.position.set(sx, 0.62, 1.84);
      body.add(lamp);
    }
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 9),
      new THREE.MeshBasicMaterial({ map: lightPool(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.12, 6);
    g.add(beam);
  }
  // Boost-Flamme
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.4, 8), new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.9 }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 0.6, -2.4);
  flame.visible = false;
  body.add(flame);
  // Weicher Schatten
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.24, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1, 1.75, 1);
  shadow.position.y = 0.1;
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
    label.position.set(0, 3.5, 0);
    label.renderOrder = 10;
    g.add(label);
    g.userData.label = label;
  }
  g.scale.setScalar(1.12);
  scene.add(g);
  const k = { g, body, wheels, flame, flag: flagPivot, prop: head.userData.prop, spin: 0 };
  karts.set(id, k);
  return k;
}
let poolTex = null;
function lightPool() {
  if (poolTex && scene && poolTex.userData.scene === scene) return poolTex;
  poolTex = canvasTexture(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(255,225,160,.5)");
    r.addColorStop(1, "rgba(255,225,160,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  poolTex.userData.scene = scene;
  return poolTex;
}
const kartNumber = (id) => Math.max(1, Object.keys(view?.players || {}).indexOf(id) + 1);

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
  shown = {};
  net.off = null;
  net.delay = 110;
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
// Leistungsmodus umgeschaltet: Landschaft neu aufbauen
S.on("perf", () => {
  if (!active || !renderer) return;
  buildScene();
  resize();
});
S.on("state", (packet) => {
  if (!active || packet?.roundId !== roundId || !packet.data?.players) return;
  snaps.push({ at: performance.now(), serverNow: packet.serverNow, data: packet.data });
  if (snaps.length > 30) snaps.shift();
  measureNet();
  view = packet.data;
  reconcile();
});
addEventListener("resize", () => active && resize());
function resize() {
  const w = innerWidth,
    h = innerHeight;
  if (renderer) {
    // Leistungsmodus: weniger Pixel
    renderer.setPixelRatio(S.perf?.() ? Math.min(1, (devicePixelRatio || 1) * 0.75) : Math.min(devicePixelRatio || 1, isTouch() ? 1.25 : 1.5));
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
// Gerechnet wird auf der Uhr des Servers, nicht nach Ankunft der Pakete. Kommen Pakete
// ungleichmäßig an, wächst der Puffer; fehlt eins, fährt der Wagen kurz geradeaus weiter.
const net = { off: null, delay: 110 };
let shown = {};
function measureNet() {
  let off = -Infinity;
  for (const s of snaps) off = Math.max(off, s.serverNow - s.at);
  net.off = net.off === null || Math.abs(off - net.off) > 400 ? off : net.off + (off - net.off) * 0.1;
  let late = 0;
  for (const s of snaps) late = Math.max(late, off - (s.serverNow - s.at));
  const want = Math.max(100, Math.min(320, late + 70));
  net.delay += (want - net.delay) * (want > net.delay ? 0.25 : 0.02);
}
function targetOf(id) {
  const t = performance.now() + net.off - net.delay;
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].serverNow > t) i--;
  const a = snaps[i],
    b = snaps[i + 1],
    pa = a?.data.players[id],
    pb = b?.data.players[id];
  if (!pa) return snaps.at(-1)?.data.players[id];
  if (!pb) {
    const ahead = pa.finished ? 0 : Math.max(0, Math.min(0.25, (t - a.serverNow) / 1000));
    return { ...pa, x: pa.x + (pa.vx || 0) * ahead, z: pa.z + (pa.vz || 0) * ahead };
  }
  if (pa.resetAt !== pb.resetAt) return pb;
  const k = Math.max(0, Math.min(1, (t - a.serverNow) / Math.max(1, b.serverNow - a.serverNow)));
  return { ...pb, x: pa.x + (pb.x - pa.x) * k, z: pa.z + (pb.z - pa.z) * k, heading: pa.heading + RS.wrap(pb.heading - pa.heading) * k };
}
function interpolated(id) {
  const p = targetOf(id);
  if (!p) return p;
  const now = performance.now(),
    last = shown[id],
    dt = last ? (now - last.at) / 1000 : 1;
  let { x, z, heading } = p;
  if (last && dt < 0.25 && last.resetAt === p.resetAt) {
    const ex = last.x + (p.vx || 0) * dt,
      ez = last.z + (p.vz || 0) * dt;
    // Kleine Abweichungen weich ausgleichen, nur echte Sprünge übernehmen
    if (Math.hypot(x - ex, z - ez) < 14) {
      const k = 1 - Math.exp(-dt * 12);
      x = ex + (x - ex) * k;
      z = ez + (z - ez) * k;
      heading = last.heading + RS.wrap(heading - last.heading) * (1 - Math.exp(-dt * 18));
    }
  }
  shown[id] = { x, z, heading, at: now, resetAt: p.resetAt };
  return { ...p, x, z, heading };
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
  // Ruckelt es dauerhaft, einmal auf den Leistungsmodus hinweisen
  if (t - lastFrame < 500) {
    fps.time += t - lastFrame;
    fps.frames++;
  }
  if (fps.time > 5000) {
    if (!fps.told && !S.perf?.() && fps.frames / (fps.time / 1000) < 28 && racing()) {
      fps.told = true;
      S.toast("Ruckelt es? Im Menü kannst du den Leistungsmodus einschalten.");
    }
    fps.time = fps.frames = 0;
  }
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
    k.flag.rotation.y = Math.sin(performance.now() / 90 + k.spin * 0.05) * (0.15 + Math.min(0.3, spd / 120));
    if (k.prop) k.prop.rotation.y += dt * (6 + spd * 0.8);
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
    // Testansicht: Kamera kreist um den eigenen Wagen
    if (peek) {
      const a = car.heading + peek.angle;
      camera.position.set(car.x + Math.sin(a) * peek.dist, peek.h, car.z + Math.cos(a) * peek.dist);
      camera.lookAt(car.x, 1.2, car.z);
    }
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
let peek = null;
window.GiGRaceClient = { state: () => ({ active, pred, view, keys }), peek: (p) => (peek = p) };
