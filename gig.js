"use strict";
/* Gemeinsamer GiG-Server: GiG Games unter /, GiG-Drift unter /drift/, GiG-Race unter /race/.
   Ein Render-Dienst statt drei, damit die freien Stunden reichen. Die beiden Spiele holt
   scripts/gig-build.sh beim Bauen von GitHub nach apps/; jedes Spiel behält seinen eigenen Server
   und bekommt nur die Anfragen mit seinem Pfad, ohne den Pfad davor. */
const http = require("node:http");
const path = require("node:path");
const { monitorEventLoopDelay } = require("node:perf_hooks");

const port = Number(process.env.PORT) || 3000;
// Konten liegen bei GiG Games im selben Prozess: Drift und Race fragen über die eigene Adresse
process.env.GIG_ACCOUNT_URL ||= "http://127.0.0.1:" + port;

const { createArcade } = require("./server");
const arcade = createArcade();
const apps = { "/": arcade.server };
const load = (prefix, dir, pick) => {
  try {
    apps[prefix] = pick(require(path.join(__dirname, "apps", dir, "server.js")));
  } catch (e) {
    console.error(`${dir} fehlt oder startet nicht:`, e.message);
  }
};
load("/drift", "gig-drift", (m) => m.createServer().server);
load("/race", "gig-race", (m) => m.server);

// Welcher Server ist zuständig, und wie heißt der Pfad dort?
function route(req) {
  const [pathname, query = ""] = req.url.split(/\?(.*)/s);
  for (const prefix of ["/drift", "/race"]) {
    if (!apps[prefix] || (pathname !== prefix && !pathname.startsWith(prefix + "/"))) continue;
    if (pathname === prefix) return { redirect: prefix + "/" + (query ? "?" + query : "") };
    req.url = pathname.slice(prefix.length) + (query ? "?" + query : "");
    return { server: apps[prefix] };
  }
  return { server: arcade.server };
}

const front = http.createServer((req, res) => {
  const r = route(req);
  if (r.redirect) {
    res.writeHead(301, { Location: r.redirect });
    return res.end();
  }
  r.server.emit("request", req, res);
});
front.on("upgrade", (req, socket, head) => {
  const r = route(req);
  if (r.redirect) return socket.destroy();
  r.server.emit("upgrade", req, socket, head);
});
front.keepAliveTimeout = 65000; // länger als der Proxy von Render

// Auslastung ab und zu ins Log, damit man sieht, ob der kleine Rechner reicht
const lag = monitorEventLoopDelay({ resolution: 20 });
lag.enable();
let cpu = process.cpuUsage(), at = Date.now();
setInterval(() => {
  const mb = Math.round(process.memoryUsage().rss / 1048576), used = process.cpuUsage(cpu), share = (used.user + used.system) / 10 / (Date.now() - at);
  console.log(`GiG: ${mb} MB Speicher, ${share.toFixed(1)} % eines Kerns, Verzögerung im Mittel ${(lag.mean / 1e6).toFixed(1)} ms, höchstens ${(lag.max / 1e6).toFixed(0)} ms`);
  lag.reset();
  cpu = process.cpuUsage();
  at = Date.now();
}, Number(process.env.GIG_STATS_MS) || 10 * 60 * 1000).unref();

front.listen(port, "0.0.0.0", () => console.log(`GiG läuft auf http://localhost:${port} (Spiele: ${Object.keys(apps).join(" ")})`));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => arcade.close().then(() => process.exit(0)));
