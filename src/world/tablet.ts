// Tablet: a screen plane and a soft halo on the iPad prop (scatter.ts calls this once the prop lands). Asleep until it is
// clicked; each click shows the next of three placeholder screens (wireframe, status readout, ink sketch) drawn on one
// canvas, and after a while it falls asleep again. Unlit, so it glows in the dark scenes; both follow the prop's fade.
// Desktop tier only: the first screen is an info card (name, role, place, Dhaka time, PLAY) and PLAY starts a pixel flappy
// game on the same canvas (paper plane, pencils). Other tiers keep the three placeholder screens. Desktop also swaps the boxy
// GLB for a procedural iPad of the same footprint, plays chiptune cues (Sound On only) and draws the card in the page's fonts.
import { AdditiveBlending, BufferAttribute, CanvasTexture, CircleGeometry, ExtrudeGeometry, LinearFilter, Mesh, MeshBasicMaterial, type MeshStandardMaterial, NearestFilter, PlaneGeometry, Raycaster, Shape, ShapeGeometry, SRGBColorSpace, Vector2, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SITE } from "../lib/site.ts";
import { store, type Mode } from "../rr/store.ts";
import type { Ctx, Frame } from "./core.ts";
import { SLOTS } from "./desk.ts";
import type { kit } from "./kit.ts";

const GLASS = SLOTS.indexOf("glass");
// inset: share of the glass kept as bezel on each side; lift: screen height over the glass (wu); halo: its opacity awake;
// haloSize: wu; haloZ: its height over the table; haloRate: ease 1/s; dip, dipDepth: the screen change (s, darkest share);
// sleepMs: idle time before it sleeps; px: the canvas's long side; thin: desktop screen inset (share of the short side, even all round).
const T = { inset: 0.03, thin: 0.018, lift: 0.002, halo: 0.18, haloSize: [2.5, 2.0], haloZ: 0.003, haloRate: 6, dip: 0.16, dipDepth: 0.65, sleepMs: 45000, px: 512 } as const;
const PAPER = "#EBE7DD", INK = "#11110F", GROUND = "#14130F", MUTE = "#8C877C", RED = "#FF4F3A";

/** The glass slot's box in the mesh's local space: [x0, y0, x1, y1, top z]. The tablet lies flat, so z is the thin axis. */
function glassBox(g: BufferGeometry): [number, number, number, number, number] {
  const p = g.getAttribute("position"), idx = g.index, b: [number, number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const gr of g.groups) {
    if (gr.materialIndex !== GLASS) continue;
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      const v = idx ? idx.getX(i) : i;
      b[0] = Math.min(b[0], p.getX(v)); b[1] = Math.min(b[1], p.getY(v));
      b[2] = Math.max(b[2], p.getX(v)); b[3] = Math.max(b[3], p.getY(v)); b[4] = Math.max(b[4], p.getZ(v));
    }
  }
  return b;
}

/** A rounded rectangle centred on the origin, corner radius r. */
function rrect(w: number, h: number, r: number) {
  const x = -w / 2, y = -h / 2, q = Math.PI / 2, p = new Shape();
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.absarc(x + w - r, y + r, r, -q, 0, false);
  p.lineTo(x + w, y + h - r); p.absarc(x + w - r, y + h - r, r, 0, q, false);
  p.lineTo(x + r, y + h); p.absarc(x + r, y + h - r, r, q, 2 * q, false);
  p.lineTo(x, y + r); p.absarc(x + r, y + r, r, 2 * q, 3 * q, false);
  return p;
}

/** An iPad on the old prop's footprint and centre, lying flat (z up): a bevelled steel slab, a glass front a thin lip in from the edge, a camera dot on a short edge. */
function ipad(old: BufferGeometry) {
  old.computeBoundingBox();
  const b = old.boundingBox!, w = b.max.x - b.min.x, h = b.max.y - b.min.y, s = Math.min(w, h), t = Math.min(0.07, b.max.z - b.min.z);
  const r = s * 0.08, bv = Math.min(0.006, t / 4), lip = s * 0.005, ins = lip + (T.thin * s) / 2, eps = 0.0015;
  const slab = new ExtrudeGeometry(rrect(w - 2 * bv, h - 2 * bv, r - bv), { depth: t - 2 * bv, bevelThickness: bv, bevelSize: bv, bevelSegments: 2, curveSegments: 10 });
  slab.translate(0, 0, bv); // the bevel runs from -bv, so the back sits at z 0
  const glass = new ShapeGeometry(rrect(w - 2 * lip, h - 2 * lip, r - lip), 10).toNonIndexed();
  glass.translate(0, 0, t + eps);
  const dot = new CircleGeometry(s * 0.0055, 12).toNonIndexed();
  dot.translate(w < h ? 0 : w / 2 - ins, w < h ? h / 2 - ins : 0, t + 2 * eps); // centred on a short edge, in the bezel
  const g = mergeGeometries([slab, glass, dot], true)!; // groups: slab, glass, dot
  [SLOTS.indexOf("steel"), GLASS, SLOTS.indexOf("graphite")].forEach((m, i) => (g.groups[i]!.materialIndex = m));
  g.setAttribute("color", new BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3)); // Render's AO dress reads COLOR_0; white leaves it flat
  g.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z);
  slab.dispose(); glass.dispose(); dot.dispose();
  return g;
}

/** Screen s (0 asleep, 1 wireframe, 2 status, 3 ink sketch) on a W x H canvas. Raster takes thick strokes and no small type. */
function draw(c: HTMLCanvasElement, s: number, raster: boolean) {
  const g = c.getContext("2d")!, W = c.width, H = c.height, m = W * 0.047, lw = raster ? 10 : 3.5;
  let seed = 7; // fixed, so the sketch is the same on every load
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const jit = (a: number) => (rnd() - 0.5) * a;
  g.lineWidth = lw;
  g.lineJoin = g.lineCap = "round";
  g.fillStyle = s === 3 ? PAPER : s ? GROUND : "#0B0D10";
  g.fillRect(0, 0, W, H);
  if (s === 0) { // asleep: a faint reflection across the glass
    if (raster) return;
    const r = g.createLinearGradient(0, 0, W * 0.7, H);
    r.addColorStop(0, "rgba(235,231,221,0.08)"); r.addColorStop(0.55, "rgba(235,231,221,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
  } else if (s === 1) { // wireframe: header, sidebar, three blocks, one red mark
    g.strokeStyle = PAPER;
    const hh = 44, sw = 110, x0 = m + sw + 14, y0 = m + hh + 14, bw = (W - m - x0 - 14) / 2, bh = (H - m - y0 - 14) / 2;
    g.strokeRect(m, m, W - 2 * m, hh);
    g.beginPath(); g.arc(m + 24, m + hh / 2, 9, 0, 7);
    g.moveTo(m + 60, m + hh / 2); g.lineTo(m + 130, m + hh / 2);
    g.stroke();
    g.fillStyle = RED; g.fillRect(W - m - 34, m + 12, 20, 20);
    g.strokeRect(m, y0, sw, H - m - y0);
    g.beginPath();
    for (let i = 0; i < 4; i++) { g.moveTo(m + 16, y0 + 24 + i * 38); g.lineTo(m + sw - 16 - (i % 2) * 24, y0 + 24 + i * 38); }
    g.rect(x0, y0, W - m - x0, bh); g.moveTo(x0, y0); g.lineTo(W - m, y0 + bh); g.moveTo(W - m, y0); g.lineTo(x0, y0 + bh); // the placeholder image
    g.rect(x0, y0 + bh + 14, bw, bh); g.rect(x0 + bw + 14, y0 + bh + 14, bw, bh);
    g.stroke();
  } else if (s === 2) { // status readout: four label and bar rows, one red dot, a tick rule
    g.fillStyle = RED; g.beginPath(); g.arc(m + 10, m + 12, 8, 0, 7); g.fill();
    g.fillStyle = PAPER; g.strokeStyle = PAPER;
    g.font = `bold ${raster ? 34 : 22}px monospace`; g.textBaseline = "middle";
    g.fillText("OK", m + 30, m + 12);
    ["RENDER", "RASTER", "LIGHT", "TABLE"].forEach((t, i) => {
      const y = 92 + i * 56, bx = 176, bw = W - m - bx;
      if (raster) g.fillRect(m, y - 7, 90, 14); else g.fillText(t, m, y);
      g.strokeStyle = MUTE; g.strokeRect(bx, y - 12, bw, 24);
      g.fillRect(bx, y - 12, bw * [0.82, 0.55, 0.7, 0.4][i]!, 24);
    });
    for (let k = 0; k <= 24; k++) g.fillRect(m + (k * (W - 2 * m - 6)) / 24, H - m - (k % 6 ? 10 : 22), raster ? 6 : 4, k % 6 ? 10 : 22);
  } else { // ink sketch: a loose box and sun over a ground line, a red scribble
    g.strokeStyle = INK;
    const loose = (pts: number[][], a: number) => {
      g.beginPath();
      pts.forEach(([x, y], i) => { const [px, py] = pts[i - 1] ?? [x!, y!]; if (!i) g.moveTo(x! + jit(a), y! + jit(a)); else g.quadraticCurveTo((x! + px!) / 2 + jit(a * 2), (y! + py!) / 2 + jit(a * 2), x! + jit(a), y! + jit(a)); });
      g.stroke();
    };
    const cx = W * 0.45, cy = H * 0.52, r = H * 0.3, hex = [0, 1, 2, 3, 4, 5, 0].map((k) => [cx + r * Math.sin((k * Math.PI) / 3), cy - r * Math.cos((k * Math.PI) / 3)]);
    for (let p = 0; p < (raster ? 1 : 2); p++) { loose(hex, 3.5); loose([hex[0]!, [cx, cy], hex[2]!], 3); loose([[cx, cy], hex[4]!], 3); }
    loose(Array.from({ length: 9 }, (_, k) => [W * 0.78 + H * 0.12 * Math.sin((k * Math.PI) / 4), H * 0.28 - H * 0.12 * Math.cos((k * Math.PI) / 4)]), 2.5);
    loose([[m, H - m - 20], [W * 0.5, H - m - 16], [W - m, H - m - 22]], 3);
    if (!raster) for (let k = 0; k < 5; k++) loose([[m + 20 + k * 40, H - m - 14], [m + 4 + k * 40, H - m + 2]], 2);
    g.strokeStyle = RED;
    loose([[W * 0.66, H * 0.8], [W * 0.7, H * 0.86], [W * 0.74, H * 0.8], [W * 0.78, H * 0.86]], 2);
  }
}

/** Desktop sleep frame: a dim lock screen (dark warm-to-cool wallpaper, a thin Dhaka clock and a date line), a barely-there vignette and one soft diagonal reflection from the top-left corner. Static; Raster dithers it, so it is a touch stronger there. */
function drawSleep(c: HTMLCanvasElement, raster: boolean) {
  const F = FACES[raster ? "raster" : "render"], g = c.getContext("2d")!, W = c.width, H = c.height, a = raster ? 0.16 : 0.13; // 0.05 vanished in captures
  const bg = g.createLinearGradient(0, 0, W * 0.4, H);
  bg.addColorStop(0, "#1C1510"); bg.addColorStop(0.55, "#0E1014"); bg.addColorStop(1, "#0B1218");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  ([[0.8, 0.18, 0.6, "255,79,58", raster ? 0.16 : 0.11], [0.15, 0.95, 0.7, "120,145,170", raster ? 0.14 : 0.1]] as const).forEach(([x, y, r, col, al]) => { // two soft blobs: signal red and cool slate
    const b = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * r);
    b.addColorStop(0, `rgba(${col},${al})`); b.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = b; g.fillRect(0, 0, W, H);
  });
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  const t = clock(), put = (s: string, wt: string, fam: string, px: number, mw: number, y: number, al: number) => {
    g.font = `${wt} 100px ${fam}`;
    g.font = `${wt} ${Math.min(px, (100 * mw) / g.measureText(s).width)}px ${fam}`;
    g.fillStyle = `rgba(235,231,221,${al})`; g.fillText(s, W / 2, y);
  };
  put(date(), F.sansWt, F.sans, W * 0.036, W * 0.8, H * 0.3, raster ? 0.6 : 0.42);
  put(t, raster ? F.nameWt : "300", F.name, Math.min(W * 0.3, H * 0.36), W * 0.8, H * 0.3 + Math.min(W * 0.3, H * 0.36) * 0.78, raster ? 0.7 : 0.5);
  g.textAlign = "left";
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.4)");
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const r = g.createLinearGradient(0, 0, W * 0.8, H * 0.9);
  r.addColorStop(0.08, "rgba(255,255,255,0)"); r.addColorStop(0.24, `rgba(255,255,255,${a})`); r.addColorStop(0.34, `rgba(255,255,255,${a * 0.25})`); r.addColorStop(0.5, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, W, H);
}

// The page's own faces per look (fonts.css, theme.css): Render Newsreader + Instrument Sans, Raster Doto + JetBrains Mono. Canvas falls back until a face is loaded.
const FACES = {
  render: { name: '"Newsreader Display", Georgia, serif', nameWt: "600", sans: '"Instrument Sans Variable", system-ui, sans-serif', sansWt: "600", clock: '"Instrument Sans Variable", system-ui, sans-serif', clockWt: "600", playWt: "700" },
  raster: { name: '"Doto Variable", monospace', nameWt: "800", sans: '"JetBrains Mono Variable", monospace', sansWt: "600", clock: '"Doto Variable", monospace', clockWt: "800", playWt: "800" },
} as const;
const loaded = new Set<Mode>();
/** Fetches a look's faces (1.5 s cap, so a slow font never blocks), then calls done once. */
function loadFaces(m: Mode, done: () => void) {
  if (loaded.has(m) || !document.fonts) return;
  const f = FACES[m], list = [`${f.nameWt} 24px ${f.name}`, `${f.sansWt} 24px ${f.sans}`, `${f.clockWt} 24px ${f.clock}`];
  void Promise.race([Promise.all(list.map((x) => document.fonts.load(x, "Aa0"))), new Promise((r) => setTimeout(r, 1500))]).then(() => { loaded.add(m); done(); }, () => done());
}
let dhaka: Intl.DateTimeFormat | undefined;
const clock = () => (dhaka ??= new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })).format(new Date());

let dayFmt: Intl.DateTimeFormat | undefined;
const date = () => (dayFmt ??= new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" })).format(new Date());

/** Info screen on one margin: name, role and place top-left; a time widget bottom-left; a PLAY pill bottom-right, level with the widget (hidden when play is off). */
function drawInfo(c: HTMLCanvasElement, play: boolean, raster: boolean) {
  const F = FACES[raster ? "raster" : "render"], g = c.getContext("2d")!, W = c.width, H = c.height, m = W * 0.07;
  g.fillStyle = GROUND; g.fillRect(0, 0, W, H);
  g.textBaseline = "alphabetic"; g.textAlign = "left";
  const put = (t: string, wt: string, fam: string, max: number, mw: number, y: number, col: string, x = m) => {
    g.font = `${wt} 100px ${fam}`;
    g.font = `${wt} ${Math.min(max, (100 * mw) / g.measureText(t).width)}px ${fam}`;
    g.fillStyle = col; g.fillText(t, x, y);
  };
  const row = W - 2 * m, ny = m + W * (raster ? 0.085 : 0.1), ry = ny + W * 0.075;
  put(SITE.name, F.nameWt, F.name, W * (raster ? 0.095 : 0.11), row, ny, PAPER);
  put(SITE.lab, F.sansWt, F.sans, W * 0.036, row, ry, PAPER);
  put(SITE.place, F.sansWt, F.sans, W * 0.036, row, ry + W * 0.055, MUTE);
  const bh = H * 0.15, bw = W * 0.27, gapx = W * 0.04, wy = H * 0.5, wh = H - m - wy, ww = play ? row - bw - gapx : row, pad = W * 0.04;
  g.fillStyle = "#1F1E1A"; g.beginPath(); g.roundRect(m, wy, ww, wh, W * 0.045); g.fill(); // the time widget
  g.fillStyle = RED; g.beginPath(); g.arc(m + pad + 4, wy + pad + 6, 4, 0, 7); g.fill();
  put("DHAKA", F.sansWt, F.sans, W * 0.03, ww * 0.4, wy + pad + 11, MUTE, m + pad + 16);
  put(clock(), F.clockWt, F.clock, Math.min(W * 0.24, wh * 0.52), ww - 2 * pad, wy + wh - pad, PAPER);
  if (!play) return;
  const bx = W - m - bw, by = H - m - bh;
  g.fillStyle = RED; g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fill();
  put("PLAY", F.playWt, F.sans, bh * 0.4, bw * 0.4, by + bh * 0.66, INK, bx + bh * 0.55);
  const u = bh / 10, ax = bx + bw - bh * 0.55 - 3 * u; // a right-pointing arrow, drawn as a triangle
  g.fillStyle = INK; g.beginPath(); g.moveTo(ax, by + bh / 2 - 2.4 * u); g.lineTo(ax + 3 * u, by + bh / 2); g.lineTo(ax, by + bh / 2 + 2.4 * u); g.fill();
}

// Game, in logical px (LW x LH) at 60 steps/s. Plane x is fixed; pencils scroll left and have a GH gap.
const LW = 80, FL = 3, PX = 16, PW = 8, PH = 5, OW = 9, STEP = 1 / 60;
const GRAV = 0.1, FLAP = -1.5, FALL = 2.2, SPEED = 0.5, SPACE = 40;
const gap = (lh: number) => Math.round(lh * 0.4);
// 3x5 glyphs, rows of 3 bits, for the few letters and digits the game says.
const GLYPH: Record<string, string> = {
  0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111",
  A: "010101111101101", B: "110101110101110", C: "011100100100011", E: "111100110100111", F: "111100110100100", I: "111010010010111", K: "101101110101101", L: "100100100100111",
  O: "111101101101111", P: "111101111100100", R: "110101110101101", S: "011100010001110", T: "111010010010010", Y: "101101010010010",
};
function say(g: CanvasRenderingContext2D, t: string, y: number, c: string, s = 1, dx = 0) {
  g.fillStyle = c;
  let x = Math.round((LW - (t.length * 4 - 1) * s) / 2) + dx;
  for (const ch of t) {
    const b = GLYPH[ch];
    if (b) for (let i = 0; i < 15; i++) if (b[i] === "1") g.fillRect(x + (i % 3) * s, y + Math.floor(i / 3) * s, s, s);
    x += 4 * s;
  }
}
const FLOOR = "#2A2822", SKY = ["#1A1A22", "#1E1C24", "#241F23", "#2B2222"], SHADOW = "#0B0B0A";
// Paper plane, 2 tones and a 1px outline: O outline, X lit fold, m shaded fold.
const PLANE = ["OO......", "OXOOO...", "OXXXXOOO", "OmmmmmO.", ".OOOOO.."], PCOL: Record<string, string> = { O: "#0B0B0A", X: PAPER, m: "#A9A599" };
const BITS = [PAPER, "#E3B53A", "#E58A9A", MUTE, RED, "#E3B53A", PAPER];
interface Pipe { x: number; gy: number; done?: boolean }
interface Game { y: number; vy: number; pipes: Pipe[]; score: number; best: number; phase: "ready" | "run" | "dead"; dist: number; t: number; deadAt: number; fx: number[][] }

/** True when a plane at height y hits the ceiling, the floor or a pencil. */
export const collides = (y: number, pipes: Pipe[], lh: number) =>
  y < 0 || y + PH > lh - FL || pipes.some((o) => PX + PW > o.x && PX < o.x + OW && (y < o.gy || y + PH > o.gy + gap(lh)));
if (import.meta.env.DEV) {
  const p = [{ x: PX, gy: 30 }];
  console.assert(!collides(40, p, 80) && collides(20, p, 80) && collides(60, p, 80) && !collides(40, [{ x: 100, gy: 30 }], 80) && collides(-1, [], 80) && collides(72, [], 80) && !collides(40, [{ x: PX - OW, gy: 90 }], 80), "tablet collides: off spec");
}

const fresh = (lh: number, best: number, phase: Game["phase"]): Game => ({ y: lh / 2 - PH / 2, vy: 0, pipes: [], score: 0, best, phase, dist: 0, t: 0, deadAt: 0, fx: [] });

/** One fixed step. */
function advance(s: Game, lh: number) {
  s.t++;
  if (s.phase === "ready") { s.y = lh / 2 - PH / 2 + Math.sin(s.t / 12) * 3; return; }
  s.vy = Math.min(FALL, s.vy + GRAV); s.y += s.vy; s.dist += SPEED;
  for (const o of s.pipes) { o.x -= SPEED; if (!o.done && o.x + OW < PX) { o.done = true; s.score++; } }
  if (s.pipes[0] && s.pipes[0].x < -OW) s.pipes.shift();
  const last = s.pipes[s.pipes.length - 1];
  if (!last || last.x < LW - SPACE) s.pipes.push({ x: LW, gy: 11 + Math.random() * (lh - FL - gap(lh) - 22) });
  if (collides(s.y, s.pipes, lh)) {
    s.phase = "dead"; s.best = Math.max(s.best, s.score); s.deadAt = performance.now();
    s.fx = BITS.map((_, i) => { const a = (i / BITS.length) * 6.283 + Math.random(), v = 0.4 + Math.random() * 0.8; return [Math.cos(a) * v, Math.sin(a) * v - 0.5, Math.max(0, Math.min(s.y, lh - FL - 1))]; }); // vx, vy, start y
  }
}

/** A pencil from y0 to y1, eraser at the screen edge (dir 1: top, -1: bottom): pink eraser, metal ferrule, yellow body with a highlight stripe, wood tip and graphite point toward the gap. */
function pencil(g: CanvasRenderingContext2D, x: number, y0: number, y1: number, dir: 1 | -1) {
  const L = y1 - y0, seg = (d0: number, d1: number, c: string, dx = 0, w = OW) => { g.fillStyle = c; g.fillRect(x + dx, dir > 0 ? y0 + d0 : y1 - d1, w, d1 - d0); };
  seg(0, 3, "#E58A9A"); seg(0, 1, "#F3B5C0", 1, OW - 2); seg(3, 6, "#A4A8AE"); seg(4, 5, "#6E7278"); // eraser, ferrule with a crimp line
  seg(6, L - 5, "#E3B53A"); seg(6, L - 5, "#F7DE8A", 2, 1); seg(6, L - 5, "#B58722", OW - 2, 2); // body, highlight, shade
  for (let r = 0; r < 5; r++) seg(L - 5 + r, L - 4 + r, r < 3 ? "#D9A877" : "#3A3A3C", r, OW - 2 * r); // wood, then graphite
}

function drawGame(low: HTMLCanvasElement, out: HTMLCanvasElement, s: Game) {
  const g = low.getContext("2d")!, lh = low.height, q = Math.ceil(lh / 4);
  SKY.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * q, LW, q); }); // dusk in four bands
  g.fillStyle = "rgba(235,231,221,0.05)"; // faint graph-paper grid, the verticals drift at half the pencils' speed
  for (let x = -((s.dist / 2) % 8); x < LW; x += 8) g.fillRect(Math.round(x), 0, 1, lh);
  for (let y = 4; y < lh; y += 8) g.fillRect(0, y, LW, 1);
  g.fillStyle = FLOOR; g.fillRect(0, lh - FL, LW, FL);
  g.fillStyle = MUTE;
  for (let x = -(s.dist % 8); x < LW; x += 8) g.fillRect(Math.round(x), lh - FL, 1, 2);
  for (const o of s.pipes) { const x = Math.round(o.x); pencil(g, x, 0, Math.round(o.gy), 1); pencil(g, x, Math.round(o.gy) + gap(lh), lh - FL, -1); }
  PLANE.forEach((r, j) => [...r].forEach((c, i) => { if (c === ".") return; g.fillStyle = PCOL[c]!; g.fillRect(PX + i, Math.round(s.y) + j, 1, 1); }));
  const top = Math.round(lh * 0.08), sh = (t: string, y: number, c: string, k = 1) => { say(g, t, y + 1, SHADOW, k, 1); say(g, t, y, c, k); }; // 1px shadow, down and right
  if (s.phase === "run") sh(String(s.score), top, PAPER, 2);
  if (s.phase === "ready") sh("CLICK TO FLAP", Math.round(lh * 0.7), PAPER);
  if (s.phase === "dead") {
    g.fillStyle = "rgba(17,17,15,0.75)"; g.fillRect(0, Math.round(lh * 0.18), LW, Math.round(lh * 0.62));
    sh(`SCORE ${s.score}`, Math.round(lh * 0.26), PAPER); sh(`BEST ${s.best}`, Math.round(lh * 0.42), MUTE); sh("CLICK TO RETRY", Math.round(lh * 0.62), RED);
    const k = (performance.now() - s.deadAt) / 16.7; // crash burst, about 0.4 s
    if (k < 24) s.fx.forEach(([vx, vy, y0], i) => { g.fillStyle = BITS[i]!; g.globalAlpha = 1 - k / 24; g.fillRect(Math.round(PX + PW / 2 + vx! * k), Math.round(y0! + PH / 2 + vy! * k + 0.05 * k * k), 1, 1); g.globalAlpha = 1; });
  }
  const o = out.getContext("2d")!;
  o.imageSmoothingEnabled = false;
  o.drawImage(low, 0, 0, out.width, out.height);
}

export interface Tablet { step(dt: number, f: Frame, fade: number): boolean; setMode(m: Mode): void; dispose(): void }

export function tablet(ctx: Ctx, K: ReturnType<typeof kit>, mesh: Mesh): Tablet {
  const ds = ctx.tier === "desktop";
  if (ds) mesh.geometry = K.keep(ipad(mesh.geometry)); // the old one stays scatter's to dispose
  const [x0, y0, x1, y1, z] = glassBox(mesh.geometry);
  const dx = ds ? T.thin * Math.min(x1 - x0, y1 - y0) : T.inset * (x1 - x0), dy = ds ? dx : T.inset * (y1 - y0); // desktop: one even bezel
  const sw = x1 - x0 - 2 * dx, sh = y1 - y0 - 2 * dy, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const cv = document.createElement("canvas");
  cv.width = T.px; cv.height = Math.round((T.px * sh) / sw);
  const map = K.keep(new CanvasTexture(cv));
  map.colorSpace = SRGBColorSpace;
  let sg: BufferGeometry = new PlaneGeometry(sw, sh);
  if (ds) { // the glass's corner radius (0.075 of the slab's short side) less the bezel, with UVs remapped to 0..1 so the canvas still maps edge to edge
    sg = new ShapeGeometry(rrect(sw, sh, Math.max(0, (0.075 * Math.min(x1 - x0, y1 - y0)) / 0.99 - dx)), 10);
    const uv = sg.getAttribute("uv"), pos = sg.getAttribute("position");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / sw + 0.5, pos.getY(i) / sh + 0.5);
  }
  const screen = new Mesh(K.keep(sg), K.keep(new MeshBasicMaterial({ map, toneMapped: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  screen.position.set(cx, cy, z + T.lift);
  const hc = document.createElement("canvas");
  hc.width = hc.height = 128;
  const hg = hc.getContext("2d")!, rg = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, "rgba(235,231,221,1)"); rg.addColorStop(0.5, "rgba(235,231,221,0.35)"); rg.addColorStop(1, "rgba(235,231,221,0)");
  hg.fillStyle = rg; hg.fillRect(0, 0, 128, 128);
  const glowM = K.keep(new MeshBasicMaterial({ map: K.keep(new CanvasTexture(hc)), color: 0xffffff, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
  glowM.map!.colorSpace = SRGBColorSpace;
  const halo = new Mesh(K.keep(new PlaneGeometry(T.haloSize[0], T.haloSize[1])), glowM);
  halo.position.set(cx, cy, T.haloZ);
  if (ds) mesh.add(screen); else mesh.add(halo, screen); // desktop: no glow on the desk (his call, 2026-12-12)

  const mat = screen.material as MeshBasicMaterial, root = document.documentElement, ray = new Raycaster(), ndc = new Vector2();
  // Desktop states: 0 asleep, 1 info, 2 game. Other tiers: 0 asleep, 1..3 the placeholder screens.
  const lh = Math.round((LW * cv.height) / cv.width);
  let raster = ctx.mode === "raster", state = 0, shown = 0, tr = 1, glow = 0, timer = 0, tick = 0, owned = false, gone = false, ac: AudioContext | undefined;
  /** Chiptune cue, quiet. Only with Sound On; the AudioContext is made at the first flap (a user gesture) and reused. */
  function cue(k: "flap" | "score" | "crash") {
    if (store.get().sound !== "on") return;
    if (k === "flap" && !ac && window.AudioContext) ac = new AudioContext();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume();
    const t = ac.currentTime, out = ac.destination;
    const tone = (type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number) => {
      const o = ac!.createOscillator(), v = ac!.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
      v.gain.setValueAtTime(vol, t + at); v.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(v); v.connect(out); o.start(t + at); o.stop(t + at + len);
    };
    if (k === "flap") tone("square", 320, 720, 0, 0.06, 0.07);
    else if (k === "score") { tone("square", 880, 880, 0, 0.07, 0.07); tone("square", 1320, 1320, 0.07, 0.12, 0.07); }
    else { // a low thud and a short noise burst
      tone("triangle", 140, 40, 0, 0.22, 0.1);
      const n = ac.createBuffer(1, Math.round(ac.sampleRate * 0.18), ac.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const s = ac.createBufferSource(), lp = ac.createBiquadFilter(), v = ac.createGain();
      lp.type = "lowpass"; lp.frequency.value = 500; v.gain.value = 0.09; s.buffer = n;
      s.connect(lp); lp.connect(v); v.connect(out); s.start(t);
    }
  }
  /** Draws the card's faces once they load (and after a look change), then repaints if the card is up. */
  const faces = () => loadFaces(raster ? "raster" : "render", () => { if (!gone && ds && shown < 2) { paint(); ctx.request(); } });
  let game = fresh(lh, 0, "ready"), acc = 0, drawn = "", focus = false, live = false, low: HTMLCanvasElement | undefined;
  const key = () => clock() + (ctx.reduced ? "r" : "");
  const paint = () => {
    if (ds && shown === 2) { if (!low) { low = document.createElement("canvas"); low.width = LW; low.height = lh; } drawGame(low, cv, game); }
    else if (ds && shown === 1) { drawInfo(cv, !ctx.reduced, raster); drawn = key(); }
    else if (ds) { drawSleep(cv, raster); drawn = key(); }
    else draw(cv, shown, raster);
    map.magFilter = ds && shown === 2 ? NearestFilter : LinearFilter;
    map.needsUpdate = true;
  };
  /** Space grey body (desktop): the steel slot's material here is this prop's own clone (scatter's dress), so it is set in place and survives mode swaps. */
  const grey = () => {
    const m = (mesh.material as MeshStandardMaterial[])[SLOTS.indexOf("steel")];
    if (!m) return;
    m.color.setHex(raster ? 0x3c3e42 : 0x55585d);
    if (!raster) { m.metalness = 0; m.roughness = 0.85; m.envMapIntensity = 0; } // bead-blasted matte: no metal, no bevel glint
  };
  if (ds) grey();
  paint();
  if (ds) { // the clock: ask for a frame once a minute (asleep or on the card), so the time stays right without a render loop
    const beat = () => { tick = window.setTimeout(() => { if (!document.hidden) ctx.request(); beat(); }, 60050 - (Date.now() % 60000)); };
    beat();
    faces();
  }
  const hits = (x: number, y: number, f: Frame) => {
    ndc.set((x / f.vw) * 2 - 1, 1 - (y / f.vh) * 2);
    ray.setFromCamera(ndc, ctx.camera);
    return ray.intersectObject(mesh, false).length > 0;
  };
  /** Goes to screen s; Render dips the brightness and swaps at the darkest point, Raster and reduced motion cut. */
  function go(s: number) {
    state = s;
    clearTimeout(timer);
    timer = s ? window.setTimeout(() => go(0), T.sleepMs) : 0;
    if (ctx.reduced || ctx.stepped) { shown = s; paint(); } else tr = 0;
    ctx.request();
  }
  const over = () => game.phase === "dead"; // a function, so TS does not narrow game.phase across the loop
  const arm = () => { clearTimeout(timer); timer = window.setTimeout(() => go(0), T.sleepMs); };
  function flap() {
    if (game.phase === "ready") game.phase = "run";
    game.vy = FLAP;
    cue("flap");
    arm();
  }
  /** A click on the screen. */
  function press() {
    if (!ds) return go(state === 3 ? 1 : state + 1);
    if (!state) return go(1);
    if (state === 1) { if (!ctx.reduced) { game = fresh(lh, game.best, "ready"); acc = 0; go(2); } else arm(); return; }
    act();
  }
  /** Game input (click or Space): start, flap, or retry. */
  function act() {
    if (game.phase !== "dead") flap();
    else if (performance.now() - game.deadAt > 400) { game = fresh(lh, game.best, "run"); acc = 0; flap(); } // the pause keeps a late input from skipping the score
    ctx.request();
  }
  // Space drives the game (any phase) only while the tablet was the last thing clicked; otherwise it scrolls as usual.
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey || !focus || !live || state !== 2) return;
    if ((e.target as Element | null)?.closest?.("input,textarea,select,button,a,[contenteditable]")) { focus = false; return; } // Space belongs to the control
    e.preventDefault();
    if (!e.repeat) act();
  };
  const drop = () => { focus = false; };
  const down = (e: PointerEvent) => { if (!(e.target instanceof HTMLCanvasElement)) focus = false; }; // a press on the page, not the world
  if (ds) {
    window.addEventListener("keydown", onKey); window.addEventListener("scroll", drop, { passive: true }); window.addEventListener("blur", drop);
    window.addEventListener("focusin", drop); window.addEventListener("pointerdown", down, true);
  }
  function cursor(on: boolean) {
    const want = on && !(ds && (state === 2 || (state === 1 && ctx.reduced))) ? (state ? "NEXT" : "WAKE") : "";
    if (want) { owned = true; if (root.dataset["cursor"] !== want) root.dataset["cursor"] = want; }
    else if (owned) { owned = false; if (/^(WAKE|NEXT)$/.test(root.dataset["cursor"] ?? "")) delete root.dataset["cursor"]; }
  }
  return {
    step(dt, f, fade) {
      const ok = fade > 0.5 && mesh.visible;
      cursor(ok && f.over && f.px >= 0 && hits(f.px, f.py, f));
      if (f.click) { focus = ok && hits(f.click.x, f.click.y, f); if (focus) press(); }
      live = ok && !document.hidden;
      if (!live) focus = false;
      if (ds && state === 2 && ctx.reduced) go(1);
      let busy = false;
      if (tr < 1) {
        tr = Math.min(1, tr + dt / T.dip);
        if (tr >= 0.5 && shown !== state) { shown = state; paint(); }
        busy = tr < 1;
      }
      if (ds && live && tr >= 1 && state < 2 && shown === state && drawn !== key()) paint(); // a new minute, or reduced motion changed
      if (ds && shown === 2 && state === 2) {
        if (!live) acc = 0; // paused: off screen, faded or the tab hidden
        else if (game.phase !== "dead") {
          acc = Math.min(acc + dt, 0.1);
          const sc = game.score;
          for (; acc >= STEP && !over(); acc -= STEP) advance(game, lh);
          if (game.score > sc) cue("score");
          if (over()) cue("crash");
          paint();
          if (!over()) { busy = true; ctx.request(); }
        } else if (performance.now() - game.deadAt < 420) { paint(); busy = true; ctx.request(); } // the crash burst
      }
      mat.color.setScalar(tr < 1 ? 1 - T.dipDepth * Math.sin(Math.PI * tr) : 1);
      const goal = state ? 1 : 0;
      if (ctx.stepped || ctx.reduced) glow = goal;
      else if (Math.abs(goal - glow) > 0.002) { glow += (goal - glow) * (1 - Math.exp(-dt * T.haloRate)); busy = true; } else glow = goal;
      mat.opacity = fade;
      glowM.opacity = T.halo * glow * fade;
      return busy;
    },
    setMode(m) { raster = m === "raster"; shown = state; tr = 1; if (ds) grey(); paint(); if (ds) faces(); },
    dispose() { gone = true; void ac?.close().catch(() => {}); ac = undefined; clearTimeout(timer); clearTimeout(tick); window.removeEventListener("keydown", onKey); window.removeEventListener("scroll", drop); window.removeEventListener("blur", drop); window.removeEventListener("focusin", drop); window.removeEventListener("pointerdown", down, true); cursor(false); mesh.remove(halo, screen); },
  };
}
