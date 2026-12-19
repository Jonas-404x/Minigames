/* GIG-DRIFT: was sich an einem Auto einstellen lässt. Dieselbe Prüfung im Browser und auf dem Server,
   damit online nur gültige Werte bei den anderen ankommen. Fehlt ein Feld, gilt der Serienzustand. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GiGDriftTune = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  // Felgen: erst die der Autos, dann die Zubehörfelgen
  const CARS = ["s15", "sx180", "ae86", "rx7", "r34", "m3", "lp770"];
  const RIMS = [["sechs", "Sechsspeiche"], ["tief5", "Fünfstern tief"], ["gitter", "Kreuzspeiche"], ["netz", "Netz tief"], ["stern", "Achtstern"], ["fuenf", "Fünfstern"], ["renn7", "Siebenloch"], ["zehn", "Zehnspeiche"], ["zwanzig", "Zwölfspeiche"], ["retro4", "Vierstern"]];
  // Designs (Folien): gezeichnet in livery.js
  const LIV = [["", "Ohne"], ["sticker", "Nur Aufkleber"], ["kaze", "Sturm"], ["nippon", "Sonne"], ["sakura", "Nachtkirsche"], ["team", "Werksteam"], ["nami", "Welle"], ["shuto", "Nachtlinie"], ["bomb", "Stickerbombe"]];
  const WHEELS = ["orig", ...CARS, ...RIMS.map((e) => e[0])];
  /* Anbauteile je Auto: Feld -> [Name, [[Wert, Name], …]], der erste Wert ist immer „nichts verändert“ */
  const PARTS = {
    s15: {
      front: ["Frontlippe", [["", "Ohne"], ["front_lip", "Lippe"], ["front_race", "Splitter"]]],
      canards: ["Canards", [["", "Ohne"], ["canards", "Doppelt"]]],
      side: ["Seitenschweller", [["", "Ohne"], ["side_blade", "Klinge"]]],
      wing: ["Heckflügel", [["", "Ohne"], ["wing_duck", "Entenbürzel"], ["wing_arch", "Bogen"], ["wing_gt", "GT-Flügel"]]],
      rear: ["Diffusor", [["", "Ohne"], ["diffuser", "Finnen"]]],
      exhaust: ["Auspuff", [["", "Serie"], ["exhaust_twin", "Doppelrohr"], ["exhaust_cannon", "Kanone"]]],
      tow: ["Abschlepphaken", [["", "Ohne"], ["tow_hook", "Ring"]]],
      banner: ["Scheibenstreifen", [["", "Ohne"], ["走り屋", "走り屋"], ["夜走り", "夜走り"], ["ドリフト", "ドリフト"], ["極", "極"]]],
    },
    // Im Original mit Carbonhaube, Splitter und Flügel: hier Serie, alles zum Selberanbauen
    r34: {
      hood: ["Motorhaube", [["", "Wagenfarbe"], ["carbon", "Carbon"]]],
      front: ["Frontlippe", [["", "Ohne"], ["front_lip", "Lippe"], ["front_race", "Splitter"]]],
      canards: ["Canards", [["", "Ohne"], ["canards", "Doppelt"]]],
      side: ["Seitenschweller", [["", "Ohne"], ["side_blade", "Klinge"]]],
      wing: ["Heckflügel", [["", "Ohne"], ["wing_duck", "Entenbürzel"], ["wing_gt", "GT-Flügel"]]],
      exhaust: ["Auspuff", [["", "Serie"], ["exhaust_cannon", "Kanone"]]],
      tow: ["Abschlepphaken", [["", "Ohne"], ["tow_hook", "Ring"]]],
      banner: ["Scheibenstreifen", [["", "Ohne"], ["走り屋", "走り屋"], ["夜走り", "夜走り"], ["ドリフト", "ドリフト"], ["極", "極"]]],
    },
  };
  // Licht unter dem Auto: Ablauf und welche Seiten leuchten
  const GLOWP = [["still", "Dauerlicht"], ["pulse", "Atmen"], ["run", "Lauflicht"], ["cycle", "Farbwechsel"], ["split", "Zweifarbig"], ["rainbow", "Regenbogen"], ["rev", "Drehzahl"], ["flash", "Blitz"]];
  const GLOWZ = [["front", "Vorne"], ["side", "Seiten"], ["rear", "Hinten"]];
  const FINISH = [["paint", "Wagenfarbe"], ["carbon", "Carbon"], ["black", "Schwarz"]];
  // Lackarten gibt es nur mit Konto, siehe PERKS in account.js
  const COATS = [["", "Glanz"], ["satin", "Seidenmatt"], ["pearl", "Perlglanz"], ["chrome", "Chrom"]];
  const STROBE = [["", "Ohne"], ["head", "Scheinwerfer"], ["bay", "Motorraum"], ["grill", "Grill"]];
  const PATTERN = [["wig", "Wechsel"], ["twin", "Doppelblitz"], ["storm", "Gewitter"]];
  const PLATES = [["orig", "Original"], ["jp", "Japan weiß"], ["kei", "Japan gelb"], ["biz", "Japan grün"], ["black", "Japan schwarz"], ["eu", "Deutschland"]];
  const AREAS = ["品川", "横浜", "湾岸", "足立", "群馬", "名古屋", "大阪", "京都", "神戸", "福岡", "札幌", "沖縄"];
  const KANA = [..."さすせそたちつてとなにぬねのはひふほまみむめもやゆよらりるろ"];
  const HAS_PLATE = ["s15", "ae86"];
  // Grenzen: Höhe und Spur in cm, Sturz in Grad. null = wie im Modell
  const RANGE = { lift: [-4, 6], track: [0, 4], camF: [0, 12], camR: [0, 10], glowS: [0.5, 3], glowI: [0.5, 2] };
  const BASE = {
    coat: "", liv: "", livA: "", livB: "", livN: "86", wheel: "orig", lift: 0, track: 0, camF: null, camR: null,
    hood: "", front: "", canards: "", side: "", wing: "", rear: "", exhaust: "", tow: "", banner: "", bannerC: "#e8452a", finish: "paint",
    glow: "", glow2: "#2a5cff", glowP: "still", glowS: 1, glowI: 1, glowZ: "front,side,rear", strobe: "", strobeC: "#ffffff", strobeP: "wig",
    plate: "orig", pArea: "品川", pClass: "330", pKana: "さ", pNum: "8686", pText: "GIG D 15",
  };
  const pick = (v, list, d) => (typeof v === "string" && list.includes(v) ? v : d);
  const hex = (v, d) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const num = (v, [a, b], d) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(a, Math.min(b, v)) * 2) / 2 : d);
  // Mehrfachauswahl als Text in fester Reihenfolge, zum Beispiel "head,grill"
  const multi = (v, list, d) => {
    if (typeof v !== "string") return d;
    const has = v.split(","), o = list.filter((k) => k && has.includes(k)).join();
    return o || (v ? d : "");
  };
  /* Blitzer, die es an diesem Auto gibt: Motorraum und Grill brauchen die Bauteile dazu */
  const strobeOf = (car) => STROBE.filter((e) => e[0] && (e[0] === "head" || (e[0] === "bay" ? car === "s15" : PARTS[car])));
  const keys = (l) => l.map((e) => e[0]);
  const chars = (v, re, n, d) => (typeof v === "string" ? v.toUpperCase().replace(re, "").slice(0, n) : d);
  /* Liefert alle Tuning-Felder; unbekannte oder ungültige Werte fallen auf prev zurück */
  function clean(l, car, prev) {
    const p = { ...BASE, ...prev }, o = { ...BASE }, kit = PARTS[car];
    o.coat = pick(l.coat, keys(COATS), p.coat);
    o.wheel = pick(l.wheel, WHEELS, p.wheel);
    o.liv = pick(l.liv, keys(LIV), p.liv);
    // Leer heißt: Farben, die zum Design gehören
    for (const k of ["livA", "livB"]) o[k] = l[k] === "" ? "" : hex(l[k], p[k]);
    o.livN = chars(l.livN, /[^0-9]/g, 3, p.livN);
    for (const k of ["lift", "track"]) o[k] = num(l[k], RANGE[k], p[k]);
    for (const k of ["camF", "camR"]) o[k] = l[k] === null ? null : num(l[k], RANGE[k], p[k]);
    if (kit) {
      for (const k in kit) o[k] = pick(l[k], keys(kit[k][1]), p[k]);
      o.finish = pick(l.finish, keys(FINISH), p.finish);
      o.bannerC = hex(l.bannerC, p.bannerC);
    }
    o.glow = l.glow === "" ? "" : hex(l.glow, p.glow);
    o.glow2 = hex(l.glow2, p.glow2);
    o.glowP = pick(l.glowP, keys(GLOWP), p.glowP);
    o.glowZ = multi(l.glowZ, keys(GLOWZ), p.glowZ) || BASE.glowZ;
    for (const k of ["glowS", "glowI"]) o[k] = num(l[k], RANGE[k], p[k]);
    // "all" gab es in einer älteren Fassung
    const lamps = keys(strobeOf(car));
    o.strobe = multi(l.strobe === "all" ? lamps.join() : l.strobe, lamps, multi(p.strobe, lamps, ""));
    o.strobeC = hex(l.strobeC, p.strobeC);
    o.strobeP = pick(l.strobeP, keys(PATTERN), p.strobeP);
    if (HAS_PLATE.includes(car)) {
      o.plate = pick(l.plate, keys(PLATES), p.plate);
      o.pArea = pick(l.pArea, AREAS, p.pArea);
      o.pKana = pick(l.pKana, KANA, p.pKana);
      o.pClass = chars(l.pClass, /[^0-9]/g, 3, p.pClass);
      o.pNum = chars(l.pNum, /[^0-9]/g, 4, p.pNum);
      o.pText = chars(l.pText, /[^A-Z0-9ÄÖÜ -]/g, 10, p.pText);
    }
    return o;
  }
  /* Schalter am Auto als Bits: Abblendlicht, Fernlicht, Blinker links und rechts, Blitzer, Unterboden aus, Hupe */
  const LIGHT = { head: 1, high: 2, left: 4, right: 8, strobe: 16, dark: 32, horn: 64 };
  return { CARS, RIMS, LIV, WHEELS, PARTS, FINISH, COATS, STROBE, strobeOf, GLOWP, GLOWZ, PATTERN, PLATES, AREAS, KANA, HAS_PLATE, RANGE, BASE, LIGHT, clean };
});
