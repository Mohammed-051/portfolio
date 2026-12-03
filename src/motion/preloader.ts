/** Real preloader. A fixed manifest per mode, fetched once (shared items count in both), measured in bytes as they
 *  stream. Essentials gate the hero; the tail (world chunk, first GLB) starts after the pick (startTail) and never blocks. Lazy: only
 *  src/intro/intro.ts imports this. */
import bodoni from "../styles/fonts/bodoni-moda-latin-opsz-normal.woff2?url";
import caveat from "../styles/fonts/caveat-latin-500-basic.woff2?url";
import doto from "../styles/fonts/doto-latin-wght-normal.woff2?url";
import sans from "../styles/fonts/instrument-sans-latin-wght-normal.woff2?url";
import jersey from "../styles/fonts/jersey-25-latin-400-normal.woff2?url";
import mono from "../styles/fonts/jetbrains-mono-latin-wght-normal.woff2?url";
import news from "../styles/fonts/newsreader-latin-display-wght.woff2?url";
import type { Mode } from "../rr/store.ts";
import { deferred, eligible } from "../world/eligible.ts";

export interface Rec { name: string; tail: boolean; loaded: number; size: number | null; done: boolean; failed: boolean }
export const TIMEOUT = 10_000; // ms from navigation: past it the hero enters with what is loaded

const SIG = "/portrait/signature.svg";
const GLB = "/world/desk-kit-v2.glb"; // the tail's first model, the name world/glb.ts loads
const MANIFEST: Record<Mode, string[]> = {
  render: ["/portrait/portrait-ink.webp", SIG, bodoni, news, sans], // Caveat (About notes only) is fetched at idle by settle()
  raster: ["/portrait/portrait-px.png", "/portrait/portrait-px-raster.png", SIG, jersey, doto, mono],
};
const recs = new Map<string, Rec>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const base = (u: string) => u.split("/").pop()!.replace(/-[\w-]{8}(?=\.woff2)/, "");

async function get(url: string, tail = false): Promise<void> {
  if (recs.has(url)) return;
  const r: Rec = { name: base(url), tail, loaded: 0, size: null, done: false, failed: false };
  recs.set(url, r);
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(String(res.status));
    // Content-Length is the encoded size; with a content-encoding the streamed (decoded) bytes would overrun it.
    const len = Number(res.headers.get("content-length"));
    if (len > 0 && !res.headers.get("content-encoding")) r.size = len;
    const rd = res.body.getReader();
    for (let c = await rd.read(); !c.done; c = await rd.read()) { r.loaded += c.value.length; emit(); }
    r.size = r.loaded;
  } catch { r.failed = true; } // skipped, never blocks
  r.done = true;
  emit();
}

/** The world chunk has no byte count: one manifest item, weighted like an average asset. */
async function mod(name: string, load: () => Promise<unknown>): Promise<void> {
  const r: Rec = { name, tail: true, loaded: 0, size: null, done: false, failed: false };
  recs.set(name, r);
  await load().catch(() => { r.failed = true; });
  r.done = true;
  emit();
}

/** What the picker itself draws (intro.css): the page's name face and both panes' faces. No portraits: those are for the hero. */
let PICK: string[] = [];

let tailed = false;
let firstMode: Mode | null = null, loadSet: ((m: Mode) => Promise<void>) | null = null;
/** Starts the picker's faces, then the page's own look's set. The other look's set is lazy: load(m) starts it (the intro
 *  calls it on pointer or focus intent on that pane, on the pick, and via settle() at idle). The picker shows once its faces
 *  are in; the hero waits for the picked look's set. The tail starts only when the intro calls startTail(). */
export function start(): { pick: Promise<void>; load: (m: Mode) => Promise<void> } {
  const first: Mode = document.documentElement.dataset["mode"] === "raster" ? "raster" : "render";
  firstMode = first;
  PICK = [first === "raster" ? jersey : bodoni, news, sans, mono, doto];
  const pick = Promise.all(PICK.map((u) => get(u))).then(() => {});
  const sets: Partial<Record<Mode, Promise<void>>> = {};
  const fetchSet = (m: Mode) => Promise.all(MANIFEST[m].map((u) => get(u))).then(() => {});
  sets[first] = pick.then(() => fetchSet(first));
  return { pick, load: (loadSet = (m) => (sets[m] ??= fetchSet(m))) };
}
/** After the hand-off, at idle: the other look's set and Caveat, so a later mode switch and About's notes show no swap. */
export function settle() {
  if (!firstMode || !loadSet) return;
  const go = () => { void get(caveat); void loadSet!(firstMode === "raster" ? "render" : "raster"); };
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 3000 });
  else setTimeout(go, 1500);
}
// Whether this device skips the tail, decided once: the counter asks every frame, and each ask was two matchMedia calls
// and an innerWidth read (a forced layout mid-load).
let noTail: boolean | undefined;
const skipTail = () => (noTail ??= !eligible() || deferred());
/** Called by the intro once the visitor has picked and it hands off: nothing 3D is requested before that. Two frames, then
 *  a task, so three.js does not start in the hand-off's own frame. */
export function startTail() {
  if (tailed || skipTail()) return; // phones, reduced motion: the world loads on first interaction (world/index.ts)
  tailed = true;
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
    void mod("world chunk", () => import("../world/core.ts"));
    void get(GLB, true);
  })));
}

/** Progress 0..1 of a set: "pick", the picker's faces (the counter's 100%), or one mode's essentials, the set the hero
 *  waits for. Bytes where the size is known (Content-Length, or streamed
 *  once done); an item with no size yet weighs the mean known size (count weighting when nothing is known). `method` says which held. */
export function progress(m: Mode | "pick"): { p: number; method: "bytes" | "bytes+count"; items: Rec[] } {
  const keys = m === "pick" ? PICK : MANIFEST[m];
  const items = keys.map((k) => recs.get(k) ?? { name: k, tail: false, loaded: 0, size: null, done: false, failed: false });
  const known = items.filter((r) => r.size !== null);
  const mean = known.length ? known.reduce((s, r) => s + r.size!, 0) / known.length : 1;
  let num = 0, den = 0;
  for (const r of items) {
    const w = r.size ?? mean;
    den += w;
    num += r.done ? w : Math.min(r.loaded, w);
  }
  return { p: num / den, method: items.every((r) => r.size !== null || r.failed) ? "bytes" : "bytes+count", items: keys.flatMap((k) => recs.get(k) ?? []) };
}

export const onProgress = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
