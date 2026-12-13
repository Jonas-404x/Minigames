/* Spielfigur auf Sockel. Zeichnet jedes Teil aus GiG.figureParts als SVG.
   Ein Spieler = eine Figur, überall gleich: Menü, Lobby, Editor und im Spiel. */
(function () {
  "use strict";
  const K = "#2b1f17";
  const shade = (hex, p) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) hex = "#888888";
    const n = parseInt(hex.slice(1), 16),
      f = (v) => Math.max(0, Math.min(255, Math.round(v + (p < 0 ? v : 255 - v) * p)));
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("");
  };
  const safeColor = (c, fallback) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : fallback);
  let uid = 0;

  function hairBack(o, hc, R) {
    if (o.hair === "long")
      return `<path d="M13 27C13 9 47 9 47 27v15c-3 3-6 2-7-2H20c-1 4-4 5-7 2z" fill="${hc}" stroke="${R}" stroke-width="2"/>`;
    if (o.hair === "pigtails")
      return `<circle cx="11" cy="31" r="5.5" fill="${hc}" stroke="${R}" stroke-width="1.6"/><circle cx="49" cy="31" r="5.5" fill="${hc}" stroke="${R}" stroke-width="1.6"/>`;
    if (o.hair === "afro")
      return `<circle cx="30" cy="21" r="20" fill="${hc}" stroke="${R}" stroke-width="2"/>`;
    return "";
  }
  function hairFront(o, hc) {
    switch (o.hair) {
      case "short":
        return `<path d="M15 25C14 12 22 9.5 30 9.5S46 12 45 25c-3-6-8-8.5-15-8.5S18 19 15 25z" fill="${hc}"/>`;
      case "long":
        return `<path d="M15 26C14 12 22 9.5 30 9.5S46 12 45 26c-2-5-5-7-8-8-3 3-9 4-14 3-4 1-6 2-8 5z" fill="${hc}"/>`;
      case "curly":
        return [[17, 19], [22, 13], [30, 10.5], [38, 13], [43, 19]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.2" fill="${hc}"/>`).join("");
      case "bun":
        return `<circle cx="30" cy="7.5" r="6" fill="${hc}"/><path d="M15 25C14 12 22 9.5 30 9.5S46 12 45 25c-4-5-9-7-15-7s-11 2-15 7z" fill="${hc}"/>`;
      case "buzz":
        return `<path d="M15.6 22.5C16 13 22.5 10.8 30 10.8S44 13 44.4 22.5c-3.5-4.2-8.5-6-14.4-6s-10.9 1.8-14.4 6z" fill="${hc}" opacity=".85"/>`;
      case "spiky":
        return `<path d="M15 24l1-9 4 3 3-8 4 5 3-7 3 7 4-5 3 8 4-3 1 9c-4-5-9-6.5-15-6.5S19 19 15 24z" fill="${hc}"/>`;
      case "mohawk":
        return `<path d="M26 19c-1-7 1-13 4-16 3 3 5 9 4 16-2.5-1.2-5.5-1.2-8 0z" fill="${hc}"/><path d="M17 22c2-5 6-7.5 13-7.5S41 17 43 22c-4-3-8.5-4.2-13-4.2S21 19 17 22z" fill="${shade(hc, -0.15)}" opacity=".6"/>`;
      case "afro":
        return `<path d="M14.5 26c-1-7 3-13 9-15.2 4-1.4 8.6-1.4 12.6 0 6 2.2 10 8.2 9 15.2-3-5-8.5-7.5-15.1-7.5S17.5 21 14.5 26z" fill="${hc}"/>`;
      case "pigtails":
        return `<path d="M15 25C14 12 22 9.5 30 9.5S46 12 45 25c-4-5-9-7-15-7s-11 2-15 7z" fill="${hc}"/><path d="M12 26l4-3M48 26l-4-3" stroke="${shade(hc, 0.3)}" stroke-width="2.4" stroke-linecap="round"/>`;
      default:
        return "";
    }
  }
  function eyes(o) {
    switch (o.eyes) {
      case "happy":
        return `<path d="M21.8 28.5q2.7-3.4 5.4 0M32.8 28.5q2.7-3.4 5.4 0" fill="none" stroke="${K}" stroke-width="2.2" stroke-linecap="round"/>`;
      case "wink":
        return `<circle cx="24.5" cy="27.5" r="2.5" fill="${K}"/><path d="M32.8 28q2.7 1.6 5.4 0" fill="none" stroke="${K}" stroke-width="2.2" stroke-linecap="round"/>`;
      case "sleepy":
        return `<path d="M21.6 27.2h5.8M32.6 27.2h5.8" stroke="${K}" stroke-width="2.2" stroke-linecap="round"/><path d="M22 28.6q2.5 1.8 5 0M33 28.6q2.5 1.8 5 0" fill="none" stroke="${K}" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`;
      case "star": {
        const star = (cx) => `<path d="M${cx} 23.6l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z" fill="#e5a630" stroke="${K}" stroke-width=".9" stroke-linejoin="round"/>`;
        return star(24.5) + star(35.5);
      }
      case "hearts": {
        const heart = (cx) => `<path d="M${cx} 30.4l-3.3-3.2a2 2 0 0 1 3.3-2.6 2 2 0 0 1 3.3 2.6z" fill="#c2452f" stroke="${K}" stroke-width=".8" stroke-linejoin="round"/>`;
        return heart(24.5) + heart(35.5);
      }
      default:
        return `<circle cx="24.5" cy="27.5" r="2.5" fill="${K}"/><circle cx="35.5" cy="27.5" r="2.5" fill="${K}"/><circle cx="25.3" cy="26.7" r=".9" fill="#fff"/><circle cx="36.3" cy="26.7" r=".9" fill="#fff"/>`;
    }
  }
  function mouth(o) {
    switch (o.mouth) {
      case "grin":
        return `<path d="M24.5 32.5h11q-.6 5.6-5.5 5.6t-5.5-5.6z" fill="${K}"/><path d="M26.5 32.6h7v1.6h-7z" fill="#fff"/>`;
      case "open":
        return `<ellipse cx="30" cy="34.5" rx="3" ry="3.4" fill="${K}"/><ellipse cx="30" cy="36" rx="1.8" ry="1.3" fill="#e0675a"/>`;
      case "smirk":
        return `<path d="M26 34.5q5 1.4 8.8-2" fill="none" stroke="${K}" stroke-width="2.1" stroke-linecap="round"/>`;
      case "tongue":
        return `<path d="M25.5 33q4.5 3.4 9 0" fill="none" stroke="${K}" stroke-width="2.1" stroke-linecap="round"/><path d="M28 34.6h4v2.2a2 2 0 0 1-4 0z" fill="#e0675a" stroke="${K}" stroke-width="1"/>`;
      case "fangs":
        return `<path d="M25 32.8q5 3.2 10 0" fill="none" stroke="${K}" stroke-width="2.1" stroke-linecap="round"/><path d="M26.8 33.6l1 2.6 1-2.2zM31.2 33.6l1 2.6 1-2.6z" fill="#fff" stroke="${K}" stroke-width=".7" stroke-linejoin="round"/>`;
      default:
        return `<path d="M25.5 33.5q4.5 3.6 9 0" fill="none" stroke="${K}" stroke-width="2.1" stroke-linecap="round"/>`;
    }
  }
  function acc(o) {
    switch (o.acc) {
      case "glasses":
        return `<g fill="rgb(255 255 255/.25)" stroke="${K}" stroke-width="1.7"><circle cx="24.5" cy="27.5" r="4.6"/><circle cx="35.5" cy="27.5" r="4.6"/></g><path d="M29.1 27.3h1.8" stroke="${K}" stroke-width="1.7"/>`;
      case "shades":
        return `<path d="M19 25h9.5v3.5a3.6 3.6 0 0 1-3.6 3.6h-2.3A3.6 3.6 0 0 1 19 28.5zM31.5 25H41v3.5a3.6 3.6 0 0 1-3.6 3.6h-2.3a3.6 3.6 0 0 1-3.6-3.6zM28.5 26h3" fill="${K}" stroke="${K}" stroke-width="1.2"/><path d="M20.6 26.4l2.4 0" stroke="#fff" stroke-width="1" opacity=".6"/>`;
      case "mustache":
        return `<path d="M30 31.6c-1.6-1.6-4.6-2-6.6-.4-1 .8-.4 2.2.8 1.8 2-.7 4-.4 5.8-.3 1.8-.1 3.8-.4 5.8.3 1.2.4 1.8-1 .8-1.8-2-1.6-5-1.2-6.6.4z" fill="${K}"/>`;
      case "monocle":
        return `<circle cx="35.5" cy="27.5" r="4.8" fill="rgb(255 255 255/.25)" stroke="#a8740f" stroke-width="1.8"/><path d="M40 30q2 6-1 12" fill="none" stroke="#a8740f" stroke-width="1"/>`;
      case "mask":
        return `<path d="M17.5 24.5q12.5-3 25 0l-.6 5.6q-3 2-6.4.4L30 28.6l-5.5 1.9q-3.4 1.6-6.4-.4z" fill="#c2452f" stroke="${K}" stroke-width="1"/><circle cx="24.5" cy="27.4" r="1.9" fill="#fff8ec"/><circle cx="35.5" cy="27.4" r="1.9" fill="#fff8ec"/><circle cx="24.5" cy="27.4" r="1" fill="${K}"/><circle cx="35.5" cy="27.4" r="1" fill="${K}"/>`;
      default:
        return "";
    }
  }
  function hat(o) {
    switch (o.hat) {
      case "cap":
        return `<path d="M14.6 21.5C14.6 8 45.4 8 45.4 21.5z" fill="${K}"/><path d="M30 20h18.5a1.6 1.6 0 0 1 1 2.8L48 24H30z" fill="${K}"/><circle cx="30" cy="9.6" r="1.6" fill="${shade(K, 0.25)}"/>`;
      case "beanie":
        return `<path d="M14.6 22C14.6 6.5 45.4 6.5 45.4 22z" fill="#3d6fa3"/><rect x="13.6" y="18.5" width="32.8" height="6" rx="3" fill="${shade("#3d6fa3", -0.2)}"/><circle cx="30" cy="5.5" r="3.6" fill="${shade("#3d6fa3", 0.35)}"/>`;
      case "leaf":
        return `<path d="M38 15c3-6 10-6 10-6s.5 7-6.5 8.5z" fill="#3f9a5a"/><path d="M38.5 15.5l5-4" stroke="#2c6b3d" stroke-width="1"/>`;
      case "phones":
        return `<path d="M15 26a15 15 0 0 1 30 0" fill="none" stroke="${K}" stroke-width="3"/><rect x="11" y="22.5" width="6.5" height="10" rx="3" fill="#e8662c" stroke="${K}" stroke-width="1.4"/><rect x="42.5" y="22.5" width="6.5" height="10" rx="3" fill="#e8662c" stroke="${K}" stroke-width="1.4"/>`;
      case "propeller":
        return `<path d="M15 20.5C15 8.5 45 8.5 45 20.5z" fill="#e5a630"/><path d="M15 20.5C15 14 22 10 30 10v10.5z" fill="#c2452f"/><path d="M30 10c8 0 15 4 15 10.5H30z" fill="#3d6fa3"/><path d="M30 10V5" stroke="${K}" stroke-width="1.6"/><path d="M22 4.5q8-3 16 0q-8 3-16 0z" fill="#3f9a5a" stroke="${K}" stroke-width=".8"/>`;
      case "cowboy":
        return `<path d="M7 19.5q23 7 46 0-3 4-23 5.5-20-1.5-23-5.5z" fill="#8b5a2f" stroke="${K}" stroke-width="1.1"/><path d="M17.5 20C17 10 21 5 30 5s13 5 12.5 15q-12.5 2.5-25 0z" fill="#a8703d" stroke="${K}" stroke-width="1.1"/><path d="M18 17.5q12 2.5 24 0" stroke="#5a3a1c" stroke-width="2.2" fill="none"/>`;
      case "wizard":
        return `<path d="M14 20.5q16 4 32 0L32 -6q-3-3-4.5 1z" fill="#47304f" stroke="${K}" stroke-width="1.1" stroke-linejoin="round"/><path d="M14 20.5q16 4 32 0" stroke="#e5a630" stroke-width="2.4" fill="none"/><path d="M26 9.5l.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.2 1.8-.3z" fill="#e5a630"/><circle cx="33.5" cy="3" r="1.2" fill="#e5a630"/>`;
      case "crown":
        return `<path d="M17 17.5l1.5-10 5.5 5 6-7.5 6 7.5 5.5-5 1.5 10z" fill="#f2b632" stroke="#a8740f" stroke-width="1.3" stroke-linejoin="round"/><circle cx="30" cy="13.5" r="1.7" fill="#c2452f"/><circle cx="21" cy="15" r="1.1" fill="#3d6fa3"/><circle cx="39" cy="15" r="1.1" fill="#3f9a5a"/>`;
      default:
        return "";
    }
  }
  // Hüte, die das Deckhaar verdecken: Frisur nur am Rand sichtbar lassen.
  const COVERING = new Set(["cap", "beanie", "propeller", "cowboy", "wizard"]);
  function pattern(o, c, id) {
    switch (o.pattern) {
      case "stripes":
        return `<path d="M16 52h28M15 57h30" stroke="${shade(c, 0.35)}" stroke-width="2.6"/>`;
      case "star":
        return `<path d="M30 46l1.9 3.8 4.2.6-3 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3-3 4.2-.6z" fill="#fff8ec"/>`;
      case "flames":
        return `<path d="M17 62c0-5 2-6 3-9 1 3 2 3 3 1 1-3 0-6 2-9 1 4 3 5 4 3 1-3 2-5 3-6 0 4 2 6 3 4 1-2 1-4 3-5-.5 4 1 6 2 8 1-1 2-2 2-4 1 4 1 9 1 17z" fill="#e5a630" opacity=".95"/><path d="M21 62c0-3 1-4 2-6 1 2 2 2 2.5.5 1-2 .5-4 2-6 .8 3 2 3.5 3 2 .8-2 1.5-3 2.2-4 0 3 1.5 4.5 2.2 3 .8-1.4.8-3 2-3.5-.3 3 .7 4.5 1.4 6 .8-.7 1.4-1.4 1.4-3 .8 3 .8 6.5.8 11z" fill="#c2452f"/>`;
      case "galaxy":
        return `<defs><clipPath id="b${id}"><path d="M15.5 63C15.5 49 21 41.5 30 41.5S44.5 49 44.5 63z"/></clipPath></defs><g clip-path="url(#b${id})"><rect x="14" y="40" width="32" height="24" fill="#241a3d"/><ellipse cx="30" cy="54" rx="13" ry="4" fill="#6b4a7a" opacity=".8" transform="rotate(-18 30 54)"/><circle cx="21" cy="48" r=".8" fill="#fff"/><circle cx="37" cy="50" r="1" fill="#fff"/><circle cx="27" cy="58" r=".7" fill="#fff"/><circle cx="34" cy="45.5" r=".6" fill="#fff"/><circle cx="40" cy="58" r=".7" fill="#e5a630"/></g>`;
      default:
        return `<circle cx="37.5" cy="50.5" r="2.3" fill="#fff8ec" opacity=".85"/>`;
    }
  }
  function base(o, R) {
    switch (o.base) {
      case "cream":
        return `<ellipse cx="30" cy="65.5" rx="17.5" ry="5" fill="#cdb9a4"/><ellipse cx="30" cy="63.5" rx="17.5" ry="5" fill="#fff8ec" stroke="${R}" stroke-width="1.6"/>`;
      case "neon":
        return `<ellipse cx="30" cy="65.5" rx="19" ry="6" fill="#4fb39a" opacity=".35"/><ellipse cx="30" cy="65.5" rx="17.5" ry="5" fill="#1d5e51"/><ellipse cx="30" cy="63.5" rx="17.5" ry="5" fill="#2b1f17" stroke="#7cf0c8" stroke-width="2"/>`;
      case "gold":
        return `<ellipse cx="30" cy="65.5" rx="17.5" ry="5" fill="#a8740f"/><ellipse cx="30" cy="63.5" rx="17.5" ry="5" fill="#f2b632" stroke="#fff3c4" stroke-width="1.6"/><path d="M20 62.5q4-1.6 8-1.2" stroke="#fff8ec" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>`;
      default:
        return `<ellipse cx="30" cy="65.5" rx="17.5" ry="5" fill="#7a5233"/><ellipse cx="30" cy="63.5" rx="17.5" ry="5" fill="#a8784d" stroke="${R}" stroke-width="1.6"/>`;
    }
  }
  const DEFAULT = {
    skin: "#f0c49b", hair: "short", hairC: "#3b2618", eyes: "dot", mouth: "smile",
    hat: "none", acc: "none", top: "#2f8a78", pattern: "none", base: "wood",
  };
  // o: figure-Objekt (wie GiG.figure). opts.noHat zeichnet ohne Kopfbedeckung (Frisur-Vorschau).
  function body(o, opts = {}) {
    o = { ...DEFAULT, ...(o || {}) };
    const R = opts.ring || "#fff8ec",
      c = safeColor(o.top, DEFAULT.top),
      sk = safeColor(o.skin, DEFAULT.skin),
      hc = safeColor(o.hairC, DEFAULT.hairC),
      id = ++uid;
    const showHat = !opts.noHat && o.hat !== "none";
    const covered = showHat && COVERING.has(o.hat);
    return `<ellipse cx="30" cy="69.5" rx="19" ry="3.2" fill="${K}" opacity=".22"/>
    ${opts.noBase ? "" : base(o, R)}
    <ellipse cx="15.5" cy="52" rx="3.6" ry="6.5" transform="rotate(18 15.5 52)" fill="${shade(c, -0.12)}" stroke="${R}" stroke-width="1.6"/><ellipse cx="44.5" cy="52" rx="3.6" ry="6.5" transform="rotate(-18 44.5 52)" fill="${shade(c, -0.12)}" stroke="${R}" stroke-width="1.6"/>
    <path d="M15.5 63C15.5 49 21 41.5 30 41.5S44.5 49 44.5 63z" fill="${c}" stroke="${R}" stroke-width="2"/>
    ${pattern(o, c, id)}
    <path d="M26 42.2l4 4 4-4" fill="none" stroke="${shade(c, -0.3)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    ${covered && o.hair !== "afro" && o.hair !== "pigtails" ? "" : hairBack(o, hc, R)}
    <circle cx="15.2" cy="28" r="3.2" fill="${sk}" stroke="${R}" stroke-width="1.6"/><circle cx="44.8" cy="28" r="3.2" fill="${sk}" stroke="${R}" stroke-width="1.6"/>
    <circle cx="30" cy="26" r="15.2" fill="${sk}" stroke="${R}" stroke-width="2"/>
    ${covered ? "" : hairFront(o, hc)}
    ${eyes(o)}${mouth(o)}${acc(o)}${showHat ? hat(o) : ""}`;
  }
  function svg(o, size = 40, opts = {}) {
    const label = opts.label ? ` role="img" aria-label="${String(opts.label).replace(/[<&"]/g, "")}"` : ` aria-hidden="true"`;
    return `<svg class="fig" width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 -8 60 80"${label}>${body(o, opts)}</svg>`;
  }
  // Nur der Kopf, für die Auswahl im Editor.
  function head(o, opts = {}) {
    return `<svg width="56" height="56" viewBox="4 -6 52 52" aria-hidden="true">${body(o, { ...opts, noBase: true })}</svg>`;
  }
  function torso(o) {
    return `<svg width="56" height="56" viewBox="10 38 40 32" aria-hidden="true">${body(o)}</svg>`;
  }
  // Nur das Gesicht (Augen, Mund, Brille) auf durchsichtigem Grund, als Textur für 3D-Köpfe.
  function face(o) {
    o = { ...DEFAULT, ...(o || {}) };
    return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="14 17 32 24">${eyes(o)}${mouth(o)}${acc(o)}</svg>`;
  }
  window.GiGFigure = { svg, head, torso, body, face, shade, DEFAULT, COVERING };
})();
