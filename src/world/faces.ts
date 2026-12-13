// Canvas-drawn plate faces for the Work station. Real WORK content only: a generated title plate first, and once a
// project's cover (hero image) has loaded, that cover over a title strip.
import type { WorkItem } from "../lib/content";
import { LINKS, SECTIONS, SITE, UI } from "../lib/site";
import type { Mode } from "../rr/store.ts";
import { scribble } from "./doodles.ts";

// Light faces in Raster too: dark faces dither into noise and the titles stop reading.
const INK = {
  render: { bg: "#EDE9E0", panel: "#E2DDD1", ink: "#11110F", ink2: "#3D3A34", mute: "#5F5A51", rule: "#CFC9BB" },
  raster: { bg: "#D9D4C8", panel: "#B8B3A7", ink: "#080807", ink2: "#2C2A26", mute: "#55504A", rule: "#8C877C" },
};
// Render card ink is handwriting (Caveat, one weight, latin basic covers every glyph drawn here; arrows are strokes).
const HAND = '"Caveat"';
const FONT = {
  render: { display: HAND, mono: HAND, dw: 500 },
  raster: { display: '"Doto Variable"', mono: '"JetBrains Mono Variable"', dw: 800 },
};

/** Loads the faces' fonts for a mode; drawing before they arrive would bake a fallback face into the texture. */
export async function fontsFor(mode: Mode): Promise<void> {
  const f = FONT[mode];
  try {
    await Promise.all([document.fonts.load(`${f.dw} 64px ${f.display}`), document.fonts.load(`500 24px ${f.mono}`)]);
    await document.fonts.ready;
  } catch { /* fallback faces */ }
}
/** True once the Render hand face is loaded: a texture drawn before that has a fallback face baked in (kit.face redraws it). */
export const handReady = () => document.fonts.check(`500 64px ${HAND}`);

/** The small-type font: mono in Raster; in Render the hand face, 1.3x larger (Caveat sets small), one weight. */
const small = (mode: Mode, wt: number, px: number) => (mode === "raster" ? `${wt} ${px}px ${FONT.raster.mono}` : `500 ${Math.round(px * 1.3)}px ${HAND}`);

/** Render text as ink: each glyph a hair off its baseline and angle, its alpha a touch uneven, seeded by the text so a
 *  redraw is identical. amp 0.5 for titles (crisp). Honours the context's font, fill, textAlign. Kerning kept by prefix widths. */
function ink(g: CanvasRenderingContext2D, text: string, x: number, y: number, amp = 1) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0), (h >>> 0) / 4294967296);
  const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(g.font)?.[1] ?? "16"), total = g.measureText(text).width;
  const x0 = g.textAlign === "right" ? x - total : g.textAlign === "center" ? x - total / 2 : x, a0 = g.globalAlpha, al = g.textAlign;
  g.textAlign = "left";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === " ") continue;
    const dx = g.measureText(text.slice(0, i)).width;
    g.save();
    g.translate(x0 + dx, y + (rnd() - 0.5) * px * 0.03 * amp);
    g.rotate((rnd() - 0.5) * 0.04 * amp);
    g.globalAlpha = a0 * (1 - rnd() * 0.12 * amp);
    g.fillText(text[i]!, 0, 0);
    g.restore();
  }
  g.textAlign = al;
}
/** fillText in Raster, ink in Render. */
const put = (g: CanvasRenderingContext2D, mode: Mode, t: string, x: number, y: number, amp = 1) => (mode === "raster" ? g.fillText(t, x, y) : ink(g, t, x, y, amp));

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** The largest size on the grid from, from - step, ... (not below min) for which ok holds, else the lowest: what stepping
 *  down from `from` finds. A canvas pays 1-2 ms for the first measure at each new font size (a phone at 4x CPU blocked
 *  3 s building the faces), so the walk starts at a guess (text widths scale with size) and checks only around it. */
function largest(from: number, min: number, step: number, guess: number, ok: (s: number) => boolean): number {
  const lo = from - Math.floor((from - min) / step) * step;
  let s = Math.min(from, Math.max(lo, from - Math.ceil((from - guess) / step) * step));
  if (Number.isNaN(s)) s = from;
  if (ok(s)) { while (s + step <= from && ok(s + step)) s += step; return s; }
  while (s - step >= lo) { s -= step; if (ok(s)) return s; }
  return s;
}

/** wrap() predicted at any size from the words' widths at `from` (g.font is set to it here): line count and widest line.
 *  No measuring per size, so it only guesses; the caller confirms with a real wrap. */
function predictWrap(g: CanvasRenderingContext2D, t: string, font: string, W: number) {
  g.font = font;
  const ww = t.split(" ").map((w) => g.measureText(w).width), sp = g.measureText(" ").width;
  return (k: number) => {
    let n = 1, cur = -1, widest = 0;
    for (const w of ww) {
      const x = cur < 0 ? w * k : cur + (sp + w) * k;
      if (x > W && cur >= 0) { n++; cur = w * k; } else cur = x;
      widest = Math.max(widest, cur);
    }
    return { n, widest };
  };
}

/** Largest size from `from` down whose wrap fits a W x H box at line height lh x size; returns the size and lines,
 *  with g.font left at that size. */
function fit(g: CanvasRenderingContext2D, t: string, font: (s: number) => string, from: number, min: number, W: number, H: number, lh: number) {
  const at = predictWrap(g, t, font(from), W);
  const looks = (s: number) => { const p = at(s / from); return p.n * s * lh <= H && p.widest <= W; };
  let guess = from;
  while (guess > min && !looks(guess)) guess--;
  const ok = (s: number) => {
    g.font = font(s);
    const lines = wrap(g, t, W);
    return lines.length * s * lh <= H && lines.every((l) => g.measureText(l).width <= W);
  };
  const s = largest(from, min, 1, guess, ok);
  g.font = font(s);
  return { s, lines: wrap(g, t, W) };
}

/** Render paper wear over a finished face (kit.face, after the paper tint), seeded so a redraw is identical: soft tone
 *  mottling, short fibres, faint foxing, darkened edges and corners, and now and then a crease or a dog-ear. Every layer
 *  is a few low-alpha canvas ops; the corner dog-ear stays inside the 56 px margin so no text is touched. */
export function wearPaper(c: HTMLCanvasElement, seed: number) {
  const g = c.getContext("2d")!, W = c.width, H = c.height, k = W / 1024;
  let s = seed | 0;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const blob = (x: number, y: number, r: number, rgb: string, a: number) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 6; i++) { // large-scale tone: warm patches and pale ones
    const warm = i % 2 === 0;
    blob(rnd() * W, rnd() * H, W * (0.22 + rnd() * 0.28), warm ? "150,118,76" : "255,252,244", warm ? 0.1 + rnd() * 0.07 : 0.1 + rnd() * 0.08); // doubled after a capture: the first pass did not read at 1440
  }
  g.lineCap = "round";
  g.lineWidth = Math.max(0.7, 0.9 * k);
  for (let i = 0, n = Math.round(200 * (H / W) * 1.6); i < n; i++) { // short fibres, dark and pale
    const x = rnd() * W, y = rnd() * H, t = rnd() * Math.PI, l = (4 + rnd() * 9) * k, dark = i % 2 === 0;
    g.strokeStyle = dark ? "rgba(120,98,66,0.22)" : "rgba(255,255,250,0.32)";
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
  }
  for (let i = 0, n = 2 + Math.floor(rnd() * 3); i < n; i++) { // foxing: a stain with a darker tide line and pin spots (raised again at his "more wear")
    const x = (0.08 + rnd() * 0.84) * W, y = (0.08 + rnd() * 0.84) * H, r = (10 + rnd() * 20) * k;
    blob(x, y, r * 1.6, "150,98,48", 0.16 + rnd() * 0.1);
    g.strokeStyle = `rgba(128,82,38,${0.12 + rnd() * 0.08})`; g.lineWidth = Math.max(0.8, 1.4 * k);
    g.beginPath(); g.ellipse(x, y, r * 1.3, r * (1 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * (1.2 + rnd() * 0.7)); g.stroke();
    for (let j = 0; j < 6; j++) blob(x + (rnd() - 0.5) * r * 3, y + (rnd() - 0.5) * r * 3, (2 + rnd() * 3.5) * k, "120,72,30", 0.28);
  }
  g.lineWidth = Math.max(0.7, 0.8 * k);
  for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) { // scuffs: short pale scratches from handling
    const x = rnd() * W, y = rnd() * H, t = rnd() * Math.PI, l = (24 + rnd() * 60) * k;
    g.strokeStyle = `rgba(255,252,240,${0.22 + rnd() * 0.16})`;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(t) * l * 0.5 + (rnd() - 0.5) * 8 * k, y + Math.sin(t) * l * 0.5, x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
  }
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number, a: number) => {
    const q = g.createLinearGradient(x0, y0, x1, y1);
    q.addColorStop(0, `rgba(95,70,40,${a})`); q.addColorStop(1, "rgba(95,70,40,0)");
    g.fillStyle = q; g.fillRect(rx, ry, rw, rh);
  };
  const e = (22 + rnd() * 16) * k;
  edge(0, 0, e, 0, 0, 0, e, H, 0.28 + rnd() * 0.1); edge(W, 0, W - e, 0, W - e, 0, e, H, 0.28 + rnd() * 0.1);
  edge(0, 0, 0, e, 0, 0, W, e, 0.26 + rnd() * 0.1); edge(0, H, 0, H - e, 0, H - e, W, e, 0.28 + rnd() * 0.1);
  const worn = Math.floor(rnd() * 4);
  for (let i = 0; i < 4; i++) blob(i & 1 ? W : 0, i & 2 ? H : 0, (i === worn ? 120 : 64) * k, "95,70,40", i === worn ? 0.48 : 0.28); // corners, one rubbed more
  const odd = rnd();
  if (odd < 0.45) { // a crease: a thin dark and a pale line, fading out at both ends
    const y0 = (0.3 + rnd() * 0.4) * H, dy = (rnd() - 0.5) * 0.1 * H, x0 = rnd() * 0.1 * W, x1 = W - rnd() * 0.1 * W;
    for (const [off, rgb, a] of [[0, "70,52,30", 0.32], [1.8 * k, "255,255,250", 0.5]] as const) {
      const q = g.createLinearGradient(x0, 0, x1, 0);
      q.addColorStop(0, `rgba(${rgb},0)`); q.addColorStop(0.25, `rgba(${rgb},${a})`); q.addColorStop(0.75, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`);
      g.strokeStyle = q; g.lineWidth = Math.max(0.8, 1.3 * k);
      g.beginPath(); g.moveTo(x0, y0 + off); g.lineTo(x1, y0 + dy + off); g.stroke();
    }
  }
  if (odd > 0.3 && odd < 0.75) { // a softened dog-ear (some cards also carry the crease): the folded corner pale, a dark fold line and a short shadow on the page
    const sx = rnd() < 0.5 ? 1 : -1, sy = rnd() < 0.5 ? 1 : -1, cx = sx > 0 ? W : 0, cy = sy > 0 ? H : 0, L = 54 * k;
    g.beginPath(); g.moveTo(cx - sx * L, cy); g.lineTo(cx, cy - sy * L); g.lineTo(cx, cy); g.closePath();
    g.save();
    g.shadowColor = "rgba(40,28,14,0.28)"; g.shadowBlur = 5 * k; g.shadowOffsetX = -sx * 2 * k; g.shadowOffsetY = -sy * 2 * k;
    g.fillStyle = "rgba(246,240,226,0.6)"; g.fill();
    g.restore();
    g.strokeStyle = "rgba(80,58,32,0.2)"; g.lineWidth = Math.max(0.8, 1.2 * k);
    g.beginPath(); g.moveTo(cx - sx * L, cy); g.lineTo(cx, cy - sy * L); g.stroke();
  }
  g.restore();
}

/** The cover's box on a plate, logical px on the 1024 x 640 face; 372 = 62 Raster cells of 6. */
const COVER = { x: 32, y: 32, w: 960, h: 372 };
const CLUSTER = [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14]; // clustered-dot 4 x 4: neighbours switch on together, so shapes hold

/** img cropped to fill the box (dx, dy, dw, dh). */
function cropTo(g: CanvasRenderingContext2D, img: ImageBitmap, dx: number, dy: number, dw: number, dh: number) {
  const k = Math.max(dw / img.width, dh / img.height), sw = dw / k, sh = dh / k;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, dx, dy, dw, dh);
}

/** A title set on a grid of 8 px cells (o.cell): drawn small in mono, thresholded to 1 bit, scaled up without smoothing
 *  (a coarse bitmap survives Raster's dither, fine type does not). x, y, W in logical px, gh in cells; o.min the smallest
 *  size in cells, o.color tints the bits (default black). One line sits with its baseline 5 cells below y. */
function bitTitle(g: CanvasRenderingContext2D, mono: string, text: string, x: number, y: number, W: number, gh: number, from: number, o: { cell?: number; min?: number; color?: string } = {}) {
  const CELL = o.cell ?? 8, gw = Math.floor(W / CELL);
  const b = document.createElement("canvas");
  b.width = gw;
  b.height = gh;
  const bg = b.getContext("2d", { willReadFrequently: true })!;
  const { s, lines } = fit(bg, text, (z) => `800 ${z}px ${mono}`, from, o.min ?? 7, gw, gh, 1.15);
  bg.fillStyle = "#000";
  bg.textBaseline = "alphabetic";
  const lh = Math.round(s * 1.15), y0 = Math.round((gh - lh * lines.length) / 2 + s * 0.8);
  lines.forEach((ln, k) => bg.fillText(ln, 0, y0 + k * lh));
  const img = bg.getImageData(0, 0, gw, gh);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i]! >= 110 ? 255 : 0;
  bg.putImageData(img, 0, 0);
  if (o.color) { bg.globalCompositeOperation = "source-in"; bg.fillStyle = o.color; bg.fillRect(0, 0, gw, gh); }
  g.imageSmoothingEnabled = false;
  g.drawImage(b, x, y, gw * CELL, gh * CELL);
}

/** The plate with its cover: the cover over a title strip (kind, title, number and year). Raster sets the cover on the
 *  title's 1-bit grid (10 px cells, normalised, clustered-dot) so it reads as Raster, not noise. False: Raster cover too flat, draw nothing. */
function drawCovered(g: CanvasRenderingContext2D, item: WorkItem, cover: ImageBitmap, mode: Mode): boolean {
  const p = INK[mode], f = FONT[mode], { x: L, y, w: W, h } = COVER, R = L + W;
  const label = item.year ? `${item.n} / ${item.year}` : item.n;
  g.textBaseline = "alphabetic";
  if (mode === "raster") {
    const CELL = 10, gw = W / CELL, gh = Math.round(h / CELL), b = document.createElement("canvas");
    b.width = gw;
    b.height = gh;
    const bg = b.getContext("2d", { willReadFrequently: true })!;
    cropTo(bg, cover, 0, 0, gw, gh);
    const img = bg.getImageData(0, 0, gw, gh), d = img.data, c = parseInt(p.ink.slice(1), 16);
    const lum = Array.from({ length: gw * gh }, (_, n) => 0.299 * d[n * 4]! + 0.587 * d[n * 4 + 1]! + 0.114 * d[n * 4 + 2]!);
    const sorted = [...lum].sort((a, z) => a - z), lo = sorted[Math.floor(lum.length * 0.02)]!, hi = sorted[Math.floor(lum.length * 0.98)]!;
    if (hi - lo < 30) return false; // flat cover: the title-only face reads better than a grey smear
    for (let n = 0; n < lum.length; n++) {
      const t = Math.min(1, Math.max(0, (lum[n]! - lo) / (hi - lo))), s = t * t * (3 - 2 * t); // stretch, then an S curve to part the mid-tones
      d[n * 4 + 3] = s < (CLUSTER[(((n / gw) | 0) & 3) * 4 + ((n % gw) & 3)]! + 0.5) / 16 ? 255 : 0;
      d[n * 4] = (c >> 16) & 255; d[n * 4 + 1] = (c >> 8) & 255; d[n * 4 + 2] = c & 255;
    }
    bg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(b, L, y, W, h);
    g.strokeStyle = p.ink;
    g.lineWidth = 6;
    g.strokeRect(L, y, W, h);
    bitTitle(g, f.mono, item.kind.toUpperCase(), L, 406, W, 7, 6, { min: 5, color: p.ink }); // small labels on the same 1-bit grid: antialiased 30 to 34 px type dithers to noise
    bitTitle(g, f.mono, item.title.toUpperCase(), L, 462, W, 12, 10);
    bitTitle(g, f.mono, label, L, 574, 400, 7, 6, { min: 5, color: p.ink2 });
    return true;
  }
  cropTo(g, cover, L, y, W, h);
  g.strokeStyle = p.ink2;
  g.lineWidth = 2;
  g.strokeRect(L, y, W, h);
  g.fillStyle = p.ink2;
  g.font = small(mode, 500, 22);
  put(g, mode, item.kind.toUpperCase(), L, 448);
  const top = 462, bot = 578;
  const { s, lines } = fit(g, item.title, (z) => `${f.dw} ${z}px ${f.display}`, 88, 40, W, bot - top, 1.02);
  g.fillStyle = p.ink;
  lines.forEach((ln, k) => put(g, mode, ln, L - s * 0.04, top + s * 0.8 + k * s * 1.02, 0.5));
  g.font = small(mode, 500, 18);
  g.fillStyle = p.mute;
  g.textAlign = "right";
  put(g, mode, label, R, 616);
  g.textAlign = "left";
  return true;
}

/** One 1.6:1 plate face, drawn in a 1024 x 640 logical box at width w. Without a cover it is a generated typographic
 *  plate of the title (site data only); with one (the project's hero, loaded after the first frame) it is that cover over a title strip. */
export function drawFace(item: WorkItem, mode: Mode, w: number, cover?: ImageBitmap): HTMLCanvasElement {
  const p = INK[mode], f = FONT[mode];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(w / 1.6);
  const g = c.getContext("2d")!;
  g.scale(w / 1024, w / 1024);
  g.fillStyle = p.bg;
  g.fillRect(0, 0, 1024, 640);
  if (cover && drawCovered(g, item, cover, mode)) return c;
  const L = 56, R = 968, W = R - L;
  const t = item.pre ? `${item.pre} ${item.title}` : item.title;
  const label = item.year ? `${item.n} / ${item.year}` : item.n; // the plate's number and year, not an internal name
  g.textBaseline = "alphabetic";
  if (mode === "raster") {
    // Raster draws the scene at a third of the resolution: a coarse bitmap title survives the dither, fine type does not.
    bitTitle(g, f.mono, item.kind.toUpperCase(), L, 80, W, 7, 6, { min: 5, color: p.ink }); // the kind, not a number
    g.fillStyle = p.rule;
    g.fillRect(L, 152, W, 8);
    bitTitle(g, f.mono, t.toUpperCase(), L, 184, W, 46, 16);
    bitTitle(g, f.mono, label, L, 564, 400, 7, 6, { min: 5, color: p.ink2 });
    return c;
  }
  g.fillStyle = p.ink2;
  g.font = small(mode, 500, 24);
  put(g, mode, item.kind.toUpperCase(), L, 76);
  g.fillStyle = p.rule;
  g.fillRect(L, 98, W, 2);
  // The plate: the title set large, up to three lines, centred in the field between the rules.
  const top = 112, bot = 548;
  const { s, lines } = fit(g, t, (z) => `${f.dw} ${z}px ${f.display}`, 156, 48, W, bot - top - 24, 1.02);
  const lh = s * 1.02, y0 = top + (bot - top - lh * lines.length) / 2 + s * 0.8;
  g.fillStyle = p.ink;
  lines.forEach((ln, k) => put(g, mode, ln, L - s * 0.04, y0 + k * lh, 0.5));
  g.fillStyle = p.rule;
  g.fillRect(L, 566, W, 2);
  g.font = small(mode, 500, 18);
  g.fillStyle = p.mute;
  const lw = g.measureText(label).width;
  g.textAlign = "right";
  put(g, mode, label, R, 604);
  g.textAlign = "left";
  g.fillStyle = p.ink2;
  g.font = small(mode, 400, 22);
  let meta = item.stack.slice(0, 4).join(", ");
  while (g.measureText(meta).width > W - lw - 32 && meta.includes(", ")) meta = meta.slice(0, meta.lastIndexOf(", "));
  put(g, mode, meta, L, 604);
  return c;
}

// Strips (logical px) where a neighbour plate's title peeks out above/below the front plate; stretch undoes the ~2x foreshortening.
const PEEK = { top: [28, 150], bottom: [490, 612], stretch: 1.6 } as const;

/** A plate's title alone, once in each peek strip, one line: what shows of a neighbour plate on the drum. */
export function drawPeek(item: WorkItem, mode: Mode, w: number): HTMLCanvasElement {
  const p = INK[mode], f = FONT[mode], raster = mode === "raster", S = PEEK.stretch, CELL = 6, gh = 11, L = 56, W = 912;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(w / 1.6);
  const g = c.getContext("2d")!;
  g.scale(w / 1024, w / 1024);
  g.fillStyle = p.bg;
  g.fillRect(0, 0, 1024, 640);
  // Raster measures and draws on a tiny bitmap (1 bit, scaled up unsmoothed); Render on the card itself.
  const b = document.createElement("canvas");
  b.width = W / CELL;
  b.height = gh;
  const bg = b.getContext("2d", { willReadFrequently: true })!, mg = raster ? bg : g;
  const font = (z: number) => (raster ? `800 ${z}px ${f.mono}` : small(mode, 500, z)), lim = raster ? b.width : W;
  let t = item.pre ? `${item.pre} ${item.title}` : item.title, s = raster ? 12 : 38;
  if (raster) t = t.toUpperCase();
  mg.font = font(s);
  s = largest(s, raster ? 7 : 20, 1, (s * lim) / mg.measureText(t).width, (z) => { mg.font = font(z); return mg.measureText(t).width <= lim; });
  mg.font = font(s);
  if (mg.measureText(t).width > lim) {
    while (t.length > 1 && mg.measureText(`${t}...`).width > lim) t = t.slice(0, -1);
    t = `${t.trimEnd()}...`;
  }
  if (raster) {
    bg.fillStyle = "#000";
    bg.textBaseline = "alphabetic";
    bg.fillText(t, 0, 9);
    const img = bg.getImageData(0, 0, b.width, gh);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i]! >= 110 ? 255 : 0;
    bg.putImageData(img, 0, 0);
    bg.globalCompositeOperation = "source-in"; // tint the 1-bit mask with the ink colour
    bg.fillStyle = p.ink2;
    bg.fillRect(0, 0, b.width, gh);
    g.imageSmoothingEnabled = false;
  }
  for (const [y0, y1] of [PEEK.top, PEEK.bottom]) {
    const cy = (y0 + y1) / 2;
    if (raster) { g.drawImage(b, L, cy - (gh * CELL * S) / 2, W, gh * CELL * S); continue; }
    g.save();
    g.translate(L, cy + s * 1.3 * 0.3 * S);
    g.scale(1, S);
    g.fillStyle = p.mute;
    g.globalAlpha = 0.75;
    ink(g, t, 0, 0);
    g.restore();
  }
  return c;
}

/** A plain paper card (Lab tray, sign-off stack): the kind on top, a title, an honest chip on dummy entries.
 *  `n` is accepted and not printed: no numbers on faces. */
export function drawCard(o: { n?: string; kind?: string; title: string; chip?: boolean; big?: boolean; bit?: boolean; ring?: boolean }, mode: Mode, w: number, ratio = 1.6): HTMLCanvasElement {
  const p = INK[mode], f = FONT[mode], H = Math.round(1024 / ratio);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(w / ratio);
  const g = c.getContext("2d")!;
  g.scale(w / 1024, w / 1024);
  g.fillStyle = p.bg;
  g.fillRect(0, 0, 1024, H);
  const L = 64, R = 960, W = R - L, raster = mode === "raster", bit = raster && o.bit;
  g.fillStyle = p.ink2;
  g.font = small(mode, 500, raster ? 64 : 34);
  if (o.kind) {
    if (bit) bitTitle(g, f.mono, o.kind.toUpperCase(), L, 58, W, 7, 6, { cell: 12, min: 5, color: p.ink2 });
    else if (raster) g.fillText(o.kind.toUpperCase(), L, 120, W);
    else put(g, mode, o.kind.toUpperCase(), L, 96);
  }
  g.fillStyle = p.rule;
  g.fillRect(L, raster ? 156 : 124, W, raster ? 8 : 2);
  if (bit) bitTitle(g, f.mono, o.title.toUpperCase(), L, 184, W, o.chip ? 28 : 34, 14, { cell: 12, min: 5, color: p.ink }); // 12 px cells, about a texel at 1440: Doto dots and 64 px type decimate to noise on a card this small
  else {
    const from = o.big ? 200 : raster ? 120 : 92, t = raster ? o.title.toUpperCase() : o.title, font = (z: number) => `${f.dw} ${z}px ${f.display}`;
    const at = predictWrap(g, t, font(from), W);
    let guess = from;
    while (guess > 40) { const p = at(guess / from); if (p.n <= 2 && p.widest <= W) break; guess -= 4; }
    const s = largest(from, 37, 4, guess, (z) => { g.font = font(z); const ls = wrap(g, t, W); return ls.length <= 2 && ls.every((l) => g.measureText(l).width <= W); });
    g.font = font(s);
    const lines = wrap(g, t, W);
    g.fillStyle = p.ink;
    const y0 = H - 72 - (o.chip ? 70 : 0) - (Math.min(2, lines.length) - 1) * s * 1.04;
    lines.slice(0, 2).forEach((ln, k) => put(g, mode, ln, L, y0 + k * s * 1.04, 0.5));
  }
  if (o.chip) {
    g.font = small(mode, 500, raster ? 44 : 28);
    const cw = g.measureText(UI.dummy).width + 32;
    g.strokeStyle = p.mute;
    g.lineWidth = raster ? 6 : 2;
    g.strokeRect(L, H - (raster ? 110 : 106), cw, raster ? 60 : 46);
    g.fillStyle = p.mute;
    put(g, mode, UI.dummy, L + 16, H - (raster ? 64 : 74));
  }
  if (o.ring && !raster) { // one dried mug ring (Render): a wide pale wash and a darker thin outer edge, uneven, with a gap
    g.lineCap = "butt";
    for (let i = 0; i < 44; i++) {
      const a = 0.9 + i * 0.125, w = 5 + 3 * Math.sin(a * 1.7 + 2), q = (t: number) => 92 * (1 + 0.045 * Math.sin(2 * t + 1) + 0.03 * Math.sin(3 * t + 4));
      for (const [d, lw, al] of [[0, w, 0.07], [w / 2, 2.2, 0.2 + 0.06 * Math.sin(a * 2.3)]] as const) {
        g.strokeStyle = `rgba(112,72,36,${al})`; g.lineWidth = lw;
        g.beginPath(); g.moveTo(850 + (q(a) + d) * Math.cos(a), 132 + (q(a) + d) * Math.sin(a)); g.lineTo(850 + (q(a + 0.14) + d) * Math.cos(a + 0.14), 132 + (q(a + 0.14) + d) * Math.sin(a + 0.14)); g.stroke();
      }
    }
  }
  return c;
}

/** The four contact tiles on the sign's top face, in its 1024 x 640 logical box: Email then the LINKS, in DOM order, a
 *  2 x 2 grid read row by row (wide tiles: ARTSTATION stays legible through Raster's dither). */
export const TILES = [0, 1, 2, 3].map((i) => ({ x: 64 + (i % 2) * 460, y: 168 + (i >> 1) * 224, w: 436, h: 200 }));
export const TILE_LABELS = ["Email", ...LINKS.map((l) => l.label)];

/** The sign's top face: the section name, a rule, and the four channels as printed tiles. Real channels
 *  only; the DOM controls sit exactly over the tiles (index.ts). */
export function drawContact(mode: Mode, w: number): HTMLCanvasElement {
  const p = INK[mode], raster = mode === "raster", sec = SECTIONS.at(-1)!;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(w / 1.6);
  const g = c.getContext("2d")!;
  g.scale(w / 1024, w / 1024);
  g.fillStyle = p.bg;
  g.fillRect(0, 0, 1024, 640);
  const L = 64, R = 960;
  g.fillStyle = p.ink2;
  g.font = small(mode, 700, raster ? 48 : 30);
  put(g, mode, sec.title.toUpperCase(), L, raster ? 108 : 100);
  g.fillStyle = p.rule;
  g.fillRect(L, raster ? 136 : 128, R - L, raster ? 8 : 2);
  scribble(g, "plane", 850, 72, raster ? 0.6 : 1.1, raster, p.ink2); // free top-right corner, above the rule
  const lw = raster ? 8 : 3;
  TILES.forEach((t, i) => {
    g.fillStyle = p.panel;
    g.beginPath(); g.roundRect(t.x, t.y, t.w, t.h, raster ? 0 : 14); g.fill();
    g.strokeStyle = p.ink2;
    g.lineWidth = lw;
    g.beginPath(); g.roundRect(t.x + lw / 2, t.y + lw / 2, t.w - lw, t.h - lw, raster ? 0 : 13); g.stroke();
    // The label, fitted to the tile; Raster sets it larger and heavier so the dither keeps it.
    const label = TILE_LABELS[i]!.toUpperCase();
    const from = raster ? 64 : 44, room = t.w - 56;
    g.font = small(mode, 800, from);
    const size = largest(from, 13, 1, (from * room) / g.measureText(label).width, (z) => { g.font = small(mode, 800, z); return g.measureText(label).width <= room; });
    g.font = small(mode, 800, size);
    const s = size - 1; // the baseline offset has always been one under the size
    g.fillStyle = p.ink;
    put(g, mode, label, t.x + 28, t.y + 28 + s);
    // Along the bottom: the address on Email, fitted to the tile; an out-arrow on the links. Paths, not a glyph.
    g.strokeStyle = p.ink;
    g.lineWidth = raster ? 10 : 4;
    g.lineCap = "square";
    const ax = t.x + t.w - 32, ay = t.y + t.h - 32, a = raster ? 60 : 44;
    if (i === 0) {
      const top = raster ? 40 : 30;
      g.font = small(mode, 700, top);
      const z = largest(top, 13, 1, (top * room) / g.measureText(SITE.email).width, (q) => { g.font = small(mode, 700, q); return g.measureText(SITE.email).width <= room; });
      g.font = small(mode, 700, z);
      put(g, mode, SITE.email, t.x + 28, ay);
    } else {
      g.beginPath();
      g.moveTo(ax - a, ay); g.lineTo(ax, ay - a);
      g.moveTo(ax - a * 0.6, ay - a); g.lineTo(ax, ay - a); g.lineTo(ax, ay - a * 0.4);
      g.stroke();
    }
  });
  return c;
}
