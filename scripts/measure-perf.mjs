// Perf measurement, no dependency. Serves a dist dir (or takes --url), drives headless Chromium over the DevTools
// protocol with Node's built-in WebSocket. Fresh profile per run = cold cache.
//   node scripts/measure-perf.mjs --dist dist --scenario all --runs 3 --label inc0
//   node scripts/measure-perf.mjs --compare research/phase3/a.json research/phase3/b.json
// Limits: headless Chromium on this machine, emulated throttling, not a phone. Numbers compare only within one machine.
// "before pick" = requests that STARTED before the pick click; `inflight` = of those, bytes still unfinished at the pick.
// Sizes: KB = 1000 B, encodedDataLength (transfer). Local server gzips text, so JS/CSS are gz sizes.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KB = 1000;
const SLUG = "smart-life";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCENARIOS = {
  "desktop-render": { pick: "render" },
  "desktop-raster": { pick: "raster" },
  "desktop-reduced": { pick: "render", reduced: true },
  "phone-render": { phone: true, slow: true, pick: "render" },
  "phone-raster": { phone: true, slow: true, pick: "raster" },
  "phone-reduced": { phone: true, pick: "render", reduced: true },
  "desktop-deeplink": { path: `/work/${SLUG}` },
  "phone-deeplink": { phone: true, slow: true, path: `/work/${SLUG}` },
};

// Zero-count checks from the spec. Return a message when violated. Never timing.
const CHECKS = {
  "desktop-render": (r) => r.before && [r.before.three && "three before pick", r.before.reqs.world && "world files before pick"],
  "desktop-raster": (r) => r.before && [r.before.three && "three before pick", r.before.reqs.world && "world files before pick"],
  "desktop-reduced": (r) => [r.after.three && "three without input", r.after.reqs.world && "world files without input"],
  "phone-deeplink": (r) => [r.after.three && "three without input"],
  "phone-render": (r) => [r.after.three && "three without input"],
  "phone-raster": (r) => [r.after.three && "three without input"],
  "phone-reduced": (r) => [r.after.three && "three without input"],
  "desktop-deeplink": (r) => [!r.after.three && "three never requested"],
};

// ---------- args ----------
function parseArgs(argv) {
  const a = { runs: 3, scenario: "all" };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--assert") a.assert = true;
    else if (k === "--compare") { a.compare = [argv[++i], argv[++i]]; }
    else if (k.startsWith("--")) a[k.slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${k}`);
  }
  a.runs = Math.max(1, Number(a.runs) || 1);
  return a;
}

// ---------- browser ----------
function findBrowser(arg) {
  const env = process.env;
  const list = [arg, env.CHROME_PATH];
  for (const base of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]) {
    if (!base) continue;
    list.push(join(base, "Google", "Chrome", "Application", "chrome.exe"), join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
  }
  list.push("/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  const caches = [env.LOCALAPPDATA && join(env.LOCALAPPDATA, "ms-playwright"), env.HOME && join(env.HOME, ".cache", "ms-playwright"), env.HOME && join(env.HOME, "Library", "Caches", "ms-playwright")];
  for (const dir of caches) {
    if (!dir || !existsSync(dir)) continue;
    for (const d of readdirSync(dir).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse()) {
      for (const sub of readdirSync(join(dir, d)).filter((n) => n.startsWith("chrome-"))) list.push(join(dir, d, sub, "chrome.exe"), join(dir, d, sub, "chrome"));
    }
  }
  const hit = list.find((p) => p && existsSync(p));
  if (!hit) throw new Error("no Chromium-family browser found: pass --chrome <path> or set CHROME_PATH");
  return hit;
}

async function launch(exe) {
  const dir = mkdtempSync(join(tmpdir(), "measure-perf-"));
  const child = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--enable-unsafe-swiftshader", "about:blank"], { stdio: "ignore" });
  const kill = () => {
    try { if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }); else child.kill("SIGKILL"); } catch {}
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  };
  try {
    const portFile = join(dir, "DevToolsActivePort");
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
    if (!existsSync(portFile)) throw new Error("browser did not open a debugging port");
    const port = readFileSync(portFile, "utf8").split("\n")[0].trim();
    let page;
    for (let i = 0; i < 50 && !page; i++) {
      page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
      if (!page) await sleep(100);
    }
    if (!page) throw new Error("no page target");
    return { ws: page.webSocketDebuggerUrl, kill };
  } catch (e) { kill(); throw e; }
}

function cdp(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pend = new Map();
    const hs = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const p = pend.get(d.id); pend.delete(d.id); if (p) { if (d.error) p.rej(new Error(d.error.message)); else p.res(d.result); } }
      else for (const h of hs.get(d.method) || []) h(d.params);
    };
    ws.onerror = () => rej(new Error("websocket error"));
    ws.onopen = () => res({
      send: (method, params = {}) => new Promise((r, j) => { pend.set(++id, { res: r, rej: j }); ws.send(JSON.stringify({ id, method, params })); }),
      on: (method, fn) => hs.set(method, [...(hs.get(method) || []), fn]),
      close: () => { try { ws.close(); } catch {} },
    });
  });
}

// ---------- page-side collector (runs before any page script) ----------
function collector() {
  const P = (window.__perf = { cls: 0, shifts: [], lcp: null, longMs: 0, ev: {} });
  const mark = (k) => { if (!(k in P.ev)) P.ev[k] = performance.now(); };
  const label = (n) => {
    const e = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!e) return "(gone)";
    return e.id ? `#${e.id}` : e.classList && e.classList.length ? `.${e.classList[0]}` : e.tagName.toLowerCase();
  };
  const obs = (type, fn) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true }); } catch {} };
  obs("layout-shift", (e) => {
    if (e.hadRecentInput) return;
    P.cls += e.value;
    P.shifts.push({ t: e.startTime, v: e.value, src: (e.sources || []).map((s) => label(s.node)), pane: (e.sources || []).some((s) => s.node && s.node.nodeType === 1 && s.node.classList.contains("intro__pane")) });
  });
  obs("largest-contentful-paint", (e) => { P.lcp = { t: e.startTime, el: e.element ? label(e.element) : e.url || "(none)" }; });
  obs("longtask", (e) => { P.longMs += e.duration; });
  const cls = () => { for (const c of ["rr-intro-out", "booted", "has-world", "world-wait"]) if (document.documentElement.classList.contains(c)) mark(c); };
  new MutationObserver(cls).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  addEventListener("rr:world-warm", () => mark("world-warm"));
  addEventListener("rr:world-off", () => mark("world-off"));
}

// ---------- one run ----------
const kindOf = (url) => {
  const p = new URL(url).pathname;
  if (p.includes("/world/") || p.endsWith(".glb")) return "world";
  const e = extname(p).toLowerCase();
  if (e === ".js" || e === ".mjs") return "js";
  if (e === ".css") return "css";
  if ([".woff", ".woff2", ".ttf", ".otf"].includes(e)) return "fonts";
  if ([".png", ".jpg", ".jpeg", ".webp", ".avif", ".svg", ".gif", ".ico"].includes(e)) return "images";
  return "other";
};
const KINDS = ["js", "css", "fonts", "images", "world", "other"];
const THREE = /\/assets\/three-[^/]*\.js$/;

function agg(reqs, keep) {
  const o = { bytes: { total: 0 }, reqs: { total: 0 }, three: 0 };
  for (const k of KINDS) { o.bytes[k] = 0; o.reqs[k] = 0; }
  for (const r of reqs.filter(keep)) {
    o.bytes.total += r.bytes; o.reqs.total++; o.bytes[r.kind] += r.bytes; o.reqs[r.kind]++;
    if (THREE.test(new URL(r.url).pathname)) o.three++;
  }
  for (const k of Object.keys(o.bytes)) o.bytes[k] = +(o.bytes[k] / KB).toFixed(1);
  return o;
}

async function runOnce(name, origin, exe) {
  const sc = SCENARIOS[name];
  const b = await launch(exe);
  let c;
  try {
    c = await cdp(b.ws);
    const ev = async (expr) => (await c.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
    const reqs = new Map();
    c.on("Network.requestWillBeSent", (p) => {
      if (reqs.has(p.requestId) || p.request.url.startsWith("data:")) return;
      reqs.set(p.requestId, { url: p.request.url, wall: p.wallTime * 1000, mono: p.timestamp, end: null, bytes: 0 });
    });
    c.on("Network.loadingFinished", (p) => { const r = reqs.get(p.requestId); if (r) { r.endMono = p.timestamp; r.bytes = p.encodedDataLength; } });
    await c.send("Network.enable");
    await c.send("Page.enable");
    await c.send("Runtime.enable");
    await c.send("Emulation.setDeviceMetricsOverride", sc.phone ? { width: 390, height: 844, deviceScaleFactor: 3, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    if (sc.phone) {
      await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await c.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
    }
    if (sc.reduced) await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    if (sc.slow) {
      await c.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 1.6e6 / 8 });
      await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${collector})()` });
    await c.send("Page.navigate", { url: origin + (sc.path || "/") });

    let pickAt = null, pickerAt = null;
    if (sc.pick) {
      const sel = `[data-pick="${sc.pick}"]`;
      let ready = false;
      for (let i = 0; i < 600 && !ready; i++) { ready = await ev(`!!document.querySelector('.intro[data-ph="sel"] .intro__pane:not([inert]) ${sel}')`); if (!ready) await sleep(50); }
      if (!ready) throw new Error("picker never showed");
      const center = async () => ev(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
      pickerAt = await ev("performance.now()");
      const [x, y] = await center();
      // A real phone tap never hovers; on desktop the move and the click go together (no dwell for the picker spring to start).
      if (!sc.phone) await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      pickAt = await ev("performance.now()");
      await c.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await c.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
      for (let i = 0; i < 240 && !(await ev(`document.documentElement.classList.contains('booted')`)); i++) await sleep(50);
      await sleep(6000);
    } else await sleep(12000);

    const endState = await ev(`document.documentElement.className + ' | ph=' + (document.querySelector('.intro')?.dataset.ph ?? 'gone')`);
    const origin0 = await ev("performance.timeOrigin");
    const P = JSON.parse(await ev("JSON.stringify(window.__perf)"));
    const sceneReady = await ev(`(performance.getEntriesByName('rr:scene-ready')[0]||{}).startTime ?? null`);
    const list = [...reqs.values()].filter((r) => r.endMono != null).map((r) => {
      const start = r.wall - origin0;
      return { url: r.url, kind: kindOf(r.url), start, end: start + (r.endMono - r.mono) * 1000, bytes: r.bytes };
    });
    const first = (re) => { const h = list.filter((r) => re.test(new URL(r.url).pathname)).sort((a, z) => a.start - z.start)[0]; return h ? h.start : null; };
    const before = pickAt == null ? null : agg(list, (r) => r.start < pickAt);
    if (before) before.inflightKB = +(list.filter((r) => r.start < pickAt && r.end > pickAt).reduce((s, r) => s + r.bytes, 0) / KB).toFixed(1);
    const big = P.shifts.filter((s) => s.v >= 0.005).map((s) => ({ t: +s.t.toFixed(0), v: +s.v.toFixed(4), src: s.src }));
    const pane = P.shifts.filter((s) => s.pane).reduce((s, x) => s + x.v, 0);
    return {
      endState, before, after: agg(list, () => true),
      threeAt: first(THREE), pickAt, pickerAt, // pickerAt: first poll (50 ms steps) that finds the picker usable
      cls: +P.cls.toFixed(4), paneShare: P.cls > 0 ? +(pane / P.cls).toFixed(3) : null, shifts: big,
      lcpT: P.lcp ? +P.lcp.t.toFixed(0) : null, lcpEl: P.lcp ? P.lcp.el : null,
      longMs: +P.longMs.toFixed(0), sceneReady, bootedAt: P.ev.booted ?? null,
      pickToOut: pickAt != null && P.ev["rr-intro-out"] != null ? +(P.ev["rr-intro-out"] - pickAt).toFixed(0) : null,
      fonts: list.filter((r) => r.kind === "fonts").sort((a, z) => a.end - z.end).map((r) => ({ file: r.url.split("/").pop(), kb: +(r.bytes / KB).toFixed(1), start: +r.start.toFixed(0), arrive: +r.end.toFixed(0), afterPick: pickAt != null && r.start >= pickAt })),
    };
  } finally {
    c?.close();
    b.kill();
  }
}

// ---------- local server ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".glb": "model/gltf-binary", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };
const GZ = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".xml", ".webmanifest", ".glb"]); // live host compresses .glb too (baseline: desk model 47 KB)

function serve(dist) {
  const root = resolve(dist);
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const m = p.match(/^\/work\/([^/]+)\/?$/);
    if (m) p = `/work/${m[1]}/index.html`;
    const file = resolve(join(root, p));
    if (!file.startsWith(root + sep) || !existsSync(file) || !extname(file)) { res.writeHead(404); return res.end("not found"); }
    const ext = extname(file).toLowerCase();
    let body = readFileSync(file);
    const h = { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600" };
    if (GZ.has(ext) && /gzip/.test(req.headers["accept-encoding"] || "")) { body = gzipSync(body); h["Content-Encoding"] = "gzip"; }
    h["Content-Length"] = body.length;
    res.writeHead(200, h);
    res.end(body);
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}

// ---------- stats and output ----------
const median = (xs) => { const a = xs.filter((x) => typeof x === "number").sort((p, q) => p - q); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
const mode = (xs) => { const n = {}; for (const x of xs) if (x) n[x] = (n[x] || 0) + 1; return Object.entries(n).sort((a, z) => z[1] - a[1])[0]?.[0] ?? null; };
function flat(o, pre = "", out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    if (typeof v === "number") out[pre + k] = v;
    else if (v && typeof v === "object" && !Array.isArray(v)) flat(v, `${pre}${k}.`, out);
  }
  return out;
}
function summarize(runs) {
  const f = runs.map((r) => flat(r));
  const med = {};
  for (const k of new Set(f.flatMap(Object.keys))) med[k] = median(f.map((x) => x[k]));
  med.threeRuns = runs.filter((r) => r.threeAt != null).length;
  return { runs, median: med, lcpEl: mode(runs.map((r) => r.lcpEl)) };
}

const n = (x, d = 0) => (x == null ? "-" : x.toFixed(d));
const COLS = [
  ["scenario", (s) => s],
  ["pre KB", (s, m) => n(m["before.bytes.total"])],
  ["post KB", (s, m) => n(m["after.bytes.total"])],
  ["three at s", (s, m, r, N) => (m.threeAt == null ? "-" : n(m.threeAt / 1000, 2) + (r.median.threeRuns < N ? ` (${r.median.threeRuns}/${N})` : ""))],
  ["world KB", (s, m) => n(m["after.bytes.world"])],
  ["CLS", (s, m) => n(m.cls, 3)],
  ["pane%", (s, m) => (m.paneShare == null ? "-" : n(m.paneShare * 100))],
  ["LCP ms", (s, m) => n(m.lcpT)],
  ["LT ms", (s, m) => n(m.longMs)],
  ["scene ms", (s, m) => n(m.sceneReady)],
  ["pick>out ms", (s, m) => n(m.pickToOut)],
  ["picker ms", (s, m) => n(m.pickerAt)],
];
function table(res) {
  const rows = [COLS.map((c) => c[0])];
  for (const [s, r] of Object.entries(res)) rows.push(COLS.map((c) => c[1](s, r.median, r, r.runs.length)));
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows.map((r) => r.map((c, i) => String(c).padEnd(w[i])).join("  ")).join("\n");
}

function compare([a, b]) {
  const A = JSON.parse(readFileSync(a, "utf8")), B = JSON.parse(readFileSync(b, "utf8"));
  const keys = ["before.bytes.total", "after.bytes.total", "threeAt", "after.bytes.world", "cls", "lcpT", "longMs", "sceneReady", "pickToOut"];
  for (const s of Object.keys(B.scenarios)) {
    const x = A.scenarios[s]?.median, y = B.scenarios[s].median;
    if (!x) { console.log(`${s}: only in ${b}`); continue; }
    console.log(`${s}: ` + keys.map((k) => `${k} ${n(x[k], 3).replace(/\.?0+$/, "")} -> ${n(y[k], 3).replace(/\.?0+$/, "")}${x[k] != null && y[k] != null ? ` (${y[k] - x[k] >= 0 ? "+" : ""}${+(y[k] - x[k]).toFixed(3)})` : ""}`).join(" | "));
  }
}

// ---------- main ----------
const args = parseArgs(process.argv.slice(2));
if (args.compare) { compare(args.compare); process.exit(0); }
if (!args.dist && !args.url) { console.error("usage: measure-perf.mjs --dist <dir> | --url <origin> [--scenario all|name,name] [--runs N] [--label x] [--assert] [--chrome path]"); process.exit(2); }
const names = args.scenario === "all" ? Object.keys(SCENARIOS) : args.scenario.split(",");
for (const s of names) if (!SCENARIOS[s]) { console.error(`unknown scenario ${s}`); process.exit(2); }

let srv = null, exe;
try { exe = findBrowser(args.chrome); } catch (e) { console.error(e.message); process.exit(2); }
if (args.dist) srv = await serve(args.dist);
const origin = srv ? srv.origin : args.url.replace(/\/$/, "");
const out = { meta: { target: args.dist ? `dist:${resolve(args.dist)}` : origin, runs: args.runs, date: new Date().toISOString(), browser: exe, node: process.version }, scenarios: {} };
let failed = false;
try {
  for (const s of names) {
    const runs = [];
    for (let i = 0; i < args.runs; i++) {
      try { runs.push(await runOnce(s, origin, exe)); } catch (e) { console.error(`${s} run ${i + 1}: ${e.message}`); }
      process.stderr.write(`${s} ${i + 1}/${args.runs}\n`);
    }
    if (!runs.length) { failed = true; continue; }
    out.scenarios[s] = summarize(runs);
    if (args.assert && CHECKS[s]) {
      for (const [i, r] of runs.entries()) for (const msg of (CHECKS[s](r) || []).filter(Boolean)) { failed = true; console.log(`ASSERT FAIL ${s} run ${i + 1}: ${msg}`); }
    }
  }
} finally { srv?.server.close(); }

console.log(table(out.scenarios));
if (args.label) {
  const f = join(ROOT, "research", "phase3", `${args.label}.json`);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(out, null, 1));
  console.log(`wrote ${f}`);
}
process.exit(failed && args.assert ? 1 : 0);
