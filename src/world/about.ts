// About desk: loose paper sheets and a dark notebook under window light. The window is an invisible occluder between
// the key and the desk; only its shadow (the light bars) is ever seen. Nothing here is content: the About card is.
import { BoxGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, type Object3D, PlaneGeometry, Raycaster, Vector2, Vector3 } from "three";
import { SHEETS as INFO } from "../lib/content";
import { SECTIONS, SITE } from "../lib/site";
import type { Mode } from "../rr/store.ts";
import type { Ctx, Frame, Rest, Station } from "./core.ts";
import { withDesk, type Place } from "./desk.ts";
import { scribble, sketch, warm } from "./doodles.ts";
import { drawCard } from "./faces.ts";
import { glb, planar } from "./glb.ts";
import { kit } from "./kit.ts";

const DEG = Math.PI / 180;
const LOOK = new Vector3(5, -10, 0.15);
const LIGHT = new Vector3(0.6, 0.55, 0.6).normalize();
// Sheets: x, y (from LOOK), turn in degrees. Fanned like a working pile, the top one carries the section mark.
const SHEETS: [number, number, number][] = [[-1.4, 0.5, 14], [-0.9, -0.2, -9], [0.3, 0.6, 6], [1.2, -0.3, -16], [0.6, 0.1, 22], [-0.1, -0.15, -4]];
const LEVEL = 0.03, TOP = 0.006 + (SHEETS.length - 1) * LEVEL; // pile level spacing and the top sheet's centre height
// Fan-in: sheets 0, 1, 2 and 4 start as a squared pile on the name card and slide out as About arrives (f.w 0..1), each
// window `span` of f.w long, `gap` later than the one before. pull: share of the offset kept in the pile; turn: the pile's
// per-sheet degrees; settle: overshoot of the ease; steps: Raster's quantisation. Sheet 3 (the clip) and the name card never move.
const FAN = { movers: [0, 1, 2, 4], pull: 0.12, turn: [1.5, -1, 1, 0, -1.5, 0], from: 0.25, gap: 0.08, span: 0.45, settle: 0.8, steps: 6 };
// Hover: the sheet under the pointer rises `lift` wu and turns `turn` degrees, every sheet and the notebook above it rise
// with it; rate: 1/s (about 180 ms); soft: share of its contact shadow that fades.
const HOVER = { lift: 0.02, turn: 1.2, rate: 16, soft: 0.25 };

// Notes in the hand on the notebook's unprinted ruled pages, word for word from the About sheets (lib/content).
// Big lines about two ruled rows tall, small ones 1.25 rows; u underlines the line. Drawn once Caveat has loaded.
const HAND = '"Caveat", cursive';
const B = 1.9, S = 1.2;
const NOTES: { t: string; x: number; row: number; z: number; turn: number; u?: boolean }[] = [
  { t: "Dhaka,", x: 0.13, row: 3, z: B, turn: -2 },
  { t: "Bangladesh", x: 0.13, row: 5, z: B, turn: -2, u: true },
  { t: "Creator & Developer", x: 0.13, row: 8, z: S, turn: -1 },
  { t: "Final-semester", x: 0.13, row: 10, z: S, turn: 0.5 },
  { t: "Daffodil International", x: 0.13, row: 11, z: S, turn: 0.5 },
  { t: "University", x: 0.13, row: 12, z: S, turn: 0 },
  { t: "AR/VR & Game", x: 0.13, row: 14, z: S, turn: -0.5 },
  { t: "Development Lab", x: 0.13, row: 15, z: S, turn: -0.5 },
  { t: "President", x: 0.13, row: 16, z: S, turn: 0 },
  { t: "since Sep 2023", x: 0.13, row: 17, z: S, turn: 0 },
  { t: "Champion Team,", x: 0.62, row: 3, z: B, turn: 1 },
  { t: "IC-04, UIHP", x: 0.62, row: 5, z: B, turn: 1 },
  { t: "ICPC, CTF, UTA", x: 0.62, row: 7, z: S, turn: 0 },
  { t: "22nd, TAKE-OFF finals", x: 0.62, row: 8, z: S, turn: 0 },
  { t: "300 solved, Beecrowd", x: 0.62, row: 9, z: S, turn: 0.5 },
  { t: "NASA Space Apps", x: 0.62, row: 11, z: B, turn: 1.5 },
  { t: "Global Nominee", x: 0.62, row: 13, z: B, turn: 1.5, u: true },
  { t: "Team ShadowAstra", x: 0.62, row: 15, z: S, turn: -0.5 },
  { t: "Oct 2026", x: 0.62, row: 16, z: S, turn: -0.5 },
  { t: "Now: SMART-LIFE INCLUSION", x: 0.62, row: 17, z: S, turn: 0 },
];
let hand = false;
const inked = new WeakSet<HTMLCanvasElement>();

/** Writes the notes on a Render page canvas, once per canvas. Baselines sit on the ruled lines. Raster gets none:
 *  at station distance neither the hand nor the mono face reads at one cell, so the pages stay plain. */
function ink(c: HTMLCanvasElement, m: Mode): boolean {
  if (!hand || m === "raster" || inked.has(c)) return false;
  inked.add(c);
  const g = c.getContext("2d")!, w = c.width, h = c.height, row = h / 21;
  g.save();
  g.fillStyle = g.strokeStyle = INK.render;
  g.lineWidth = row * 0.09;
  g.lineCap = "round";
  for (const n of NOTES) {
    g.save();
    g.translate(w * n.x, h * 0.14 + row * n.row);
    g.rotate(n.turn * DEG);
    g.font = `500 ${row * n.z}px ${HAND}`;
    const max = w * 0.34; // inside the margin rule and short of the gutter
    g.fillText(n.t, 0, 0, max);
    if (n.u) { // a quick pen underline under the word
      const l = Math.min(max, g.measureText(n.t).width);
      g.beginPath(); g.moveTo(0, row * 0.4); g.quadraticCurveTo(l * 0.5, row * 0.7, l * 1.02, row * 0.3); g.stroke();
    }
    g.restore();
  }
  g.restore();
  return true;
}

// Loose sheets 0..4 carry the About sheets' ink drawings (viewBox 160 x 100), drawn large with pencil construction
// marks; Render adds the heading and hand line in Caveat. Canvas top is the sheet's +y end.
const ART = [
  // Drawn loose on purpose: unequal gaps, overshoots, open corners and hatching, so the gel pen reads as a hand, not a ruler.
  "M28 38h104a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-30l-10-12h-24l-10 12H28a10 10 0 0 1-10-10V48a10 10 0 0 1 10-10ZM18 54c-6 0-10-3-13-8m137 8c6 0 10 2 13 7M40 38l8-14h64l8 14M44 58a8 8 0 1 0 16 0a8 8 0 1 0-16 0m56 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M28 72l6-7m2 9l7-8m2 8l6-7M112 74l6-7m2 7l6-7m2 6l5-6M66 30l3-3m24 3l3-3",
  "M4 92c28-30 70-38 110-24M96 66c26 6 44 16 56 26M8 97c30-26 88-32 142-5M28 76l6-3 5 3m40-10 8-2 6 3m30 6 6-2 4 3M64 81c2-4 12-4 13 0s-10 4-12 1M124 26c-6-8 8-16 14-8s-2 16-10 12-4-10 3-9M118 18l-5-4M114 26l-6 1M40 30l2 2m30-14 1 3M24 20l3 1m78 30l2 2M58 86c10-4 30-4 40 0",
  "M62 8l12 34m24-34L86 42M56 8h48M80 44a24 24 0 1 0 0 48a24 24 0 1 0 0-48m0 9l7 12 12 3-8 8 1 14-12-7-11 5 2-12-10-8 14-3M66 10l4 10m6-10l3 8m8-8l-3 8",
  "M22 14L24 90M14 88L146 84M26 30L68 29M76 29L132 26M25 52L58 51M66 50L104 50M112 49L141 48M24 72L50 71M58 71L120 69M52 16L53 44M53 52L54 86M90 12L90 38M91 46L91 88M122 20L121 54M121 62L121 82M60 84V64l15 1v19M63 80l10-11M63 72l9-8M93 82V42l16 1-1 38M96 78l11-12M96 66l11-12M96 54l10-10M28 82c14-10 26-18 40-22s28-10 42-24 24-14 34-18M137 16l8 2-3 7",
  "M34 14h92a6 6 0 0 1 6 6v60a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6ZM40 22h80v56H40ZM66 40l14-8 14 8v16l-14 8-14-8ZM66 40l14 8 14-8M80 48v16M84 52l7-4M84 58l7-4M84 64l6-4M128 92h28v-28m-28 8h8v-8",
];
const INK = { render: "#3D3A34", raster: "#2C2A26" }, PENCIL = "#A8A296";
// Per sheet: drawing width (of the sheet), centre x, y (of the canvas), turn in degrees. Each sits in the part of its
// sheet the sheets above and the notebook leave in view at the About rest.
const LAY: [number, number, number, number][] = [[0.64, 0.36, 0.66, -4], [0.72, 0.44, 0.64, 3], [0.6, 0.38, 0.22, -2], [0.62, 0.62, 0.68, 4], [0.5, 0.56, 0.52, -3]];
// A tiny ink doodle on sheets 0, 1 and 3: kind, x and y (of the sheet width), in the margin clear of ticks, drawing and heading.
const DOODLE: ([Parameters<typeof scribble>[1], number, number] | undefined)[] = [["star", 0.83, 0.62], ["spiral", 0.82, 0.32], undefined, ["check", 0.18, 0.6]];

// Margin doodles, one set per sheet and about that sheet's work (viewBox 40 x 40, centred).
const PEN: Record<string, string> = {
  pad: "M8 14h24a6 6 0 0 1 6 6v5a5 5 0 0 1-9 3l-3-3H14l-3 3a5 5 0 0 1-9-3v-5a6 6 0 0 1 6-6ZM9 20h6M12 17v6M27 19h1M30 22h1",
  cube: "M20 5l13 7v15l-13 7-13-7V12ZM7 12l13 7 13-7M20 19v15",
  team: "M6 20a4 4 0 1 0 8 0a4 4 0 1 0-8 0M26 20a4 4 0 1 0 8 0a4 4 0 1 0-8 0M16 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 34c0-6 3-9 7-9s7 3 7 9M23 34c0-6 3-9 7-9s7 3 7 9M13 28c0-6 3-9 7-9s7 3 7 9",
  rocket: "M20 3c6 6 7 16 4 24h-8c-3-8-2-18 4-24ZM16 27l-5 6 5-1M24 27l5 6-5-1M18 32l2 5 2-5M17 13a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  moon: "M24 5c-12 2-18 14-12 24s20 10 24 2c-8 2-18-4-18-14s4-10 6-12M14 20l4 2M16 26l5 1M17 14l3 1M32 8l1 2",
  film: "M3 12L36 9l1 20L4 31 2 14M3 16l33-3M4 27l33-2M7 10l1 3M12 9l1 5M20 9v3M26 8l1 4M32 9l-1 4M8 28l1 3M16 27v4M23 27l1 2M30 26l1 3M15 17l9 3-8 4z",
  mic: "M16 4h8v17h-8ZM16 4a4 4 0 0 1 8 0M11 17a9 9 0 0 0 18 0M20 26v8M14 34h12",
  star: "M20 6l3.5 8.5 9 .8-6.8 6 2 8.8L20 25.5l-7.7 4.6 2-8.8-6.8-6 9-.8Z",
  orbit: "M4 24c4-10 28-16 32-8s-24 18-32 8ZM15 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0",
  cup: "M12 5h16v8a8 8 0 0 1-16 0ZM12 8H6a6 6 0 0 0 6 7M28 8h6a6 6 0 0 1-6 7M20 21v7M13 35h14l-2-7h-10Z",
  bulb: "M20 3a10 10 0 0 0-6 18v5h12v-5a10 10 0 0 0-6-18ZM15 30h10M17 34h6M20 21v-6l-3-3M20 15l3-3",
  laurel: "M9 35C6 23 10 13 19 6M10 29l-5-1M9 23l-5-3M11 17l-4-4M14 12l-2-5M31 35c3-12-1-22-10-29M30 29l5-1M31 23l5-3M29 17l4-4M26 12l2-5",
  flag: "M10 37V3M10 5h21l-5 6 5 6H10",
  code: "M14 6c-4 0-4 2-4 6s0 6-4 8c4 2 4 4 4 8s0 6 4 6M26 6c4 0 4 2 4 6s0 6 4 8c-4 2-4 4-4 8s0 6-4 6M18 26l4-12",
  term: "M3 8h34v24H3ZM3 12h34M9 18l5 4-5 4M17 27h9",
  tally: "M8 10v21M13 8l1 22M20 11v19M25 9l1 22M3 25l29-10",
  marker: "M5 6c10-1 20 0 30-1l1 29c-10 1-20 0-31 1L4 9M10 11c3 0 6-1 8 0l1 8-8 1-1-7M22 10l8 1-1 4-7-1M10 22l4 1v7h-4M19 23l11-1 1 8H20l-1-6M26 15v3",
  wave: "M2 22h3l4-4 3 11 4-21 3 27 5-14 2 6 3-8 2 4h8",
  bars: "M5 35c9-1 20 0 31-1M9 35l1-9M16 34V11M23 35l1-13M31 34l-1-27",
  talk: "M5 7h30v19H19l-8 7v-7H5Z M11 14h18M11 19h11",
};
// Per sheet: doodle, x, y (of the sheet width and height), size (of the width), turn in degrees. Kept clear of the drawing
// and heading (LAY) so the sheet reads as a working page.
const MARKS: [string, number, number, number, number][][] = [
  [["team", 0.83, 0.47, 0.17, -3], ["pad", 0.84, 0.64, 0.21, -8], ["cube", 0.84, 0.84, 0.16, 6]],
  [["film", 0.3, 0.44, 0.22, -4], ["moon", 0.64, 0.44, 0.13, -10], ["rocket", 0.88, 0.5, 0.18, 18], ["mic", 0.9, 0.7, 0.14, 5],["star", 0.9, 0.05, 0.07, 0]],
  [["cup", 0.84, 0.13, 0.2, 4], ["laurel", 0.84, 0.33, 0.16, 0], ["bulb", 0.82, 0.62, 0.15, -8], ["star", 0.72, 0.85, 0.07, 0], ["star", 0.85, 0.82, 0.05, 12]],
  [["flag", 0.84, 0.13, 0.16, 4], ["code", 0.62, 0.43, 0.14, 0], ["term", 0.86, 0.42, 0.16, -5], ["tally", 0.17, 0.6, 0.16, 3], ["star", 0.16, 0.78, 0.08, 0]],
  [["marker", 0.86, 0.15, 0.16, -6], ["talk", 0.88, 0.36, 0.15, 5], ["wave", 0.2, 0.48, 0.17, 0], ["bars", 0.88, 0.62, 0.14, 3], ["cube", 0.88, 0.86, 0.12, -8]],
];
// Per sheet: margin notes in the hand, facts from the Work and About entries (lib/content): text, x, y, size (of the
// width), turn, underline. Render only, like the heading.
const JOT: [string, number, number, number, number, boolean?][][] = [
  [["President", 0.1, 0.13, 0.11, -2, true], ["projects, people, kit", 0.1, 0.22, 0.075, -1], ["AR & VR: Unity, Blender", 0.1, 0.3, 0.07, 0], ["lab site, 47 pages", 0.1, 0.38, 0.07, 1]],
  [["Moon + Mars on Earth", 0.08, 0.12, 0.085, -1.5, true], ["80,206 land areas", 0.08, 0.2, 0.075, -1], ["NASA POWER, MODIS, SRTM", 0.08, 0.27, 0.062, 0], ["my part: film + voice", 0.08, 0.35, 0.075, 1]],
  [["Champion!", 0.1, 0.56, 0.11, -2, true], ["University Innovation", 0.1, 0.65, 0.07, -1], ["Hub Program", 0.1, 0.72, 0.07, -1], ["team IC-04", 0.1, 0.8, 0.075, 1]],
  [["ICPC, CTF, UTA", 0.08, 0.12, 0.095, -1, true], ["22nd, TAKE-OFF finals", 0.08, 0.21, 0.072, 0], ["~300 solved, Beecrowd", 0.08, 0.28, 0.072, 0.5], ["C / C++", 0.08, 0.36, 0.08, -1]],
  [["SMART-LIFE", 0.08, 0.13, 0.1, -1.5, true], ["marker-based AR", 0.08, 0.22, 0.072, -1], ["Unity tablet app", 0.08, 0.29, 0.072, 0], ["supervisor dashboard", 0.36, 0.8, 0.065, -1], ["Firebase + voice, v1", 0.36, 0.88, 0.065, 0.5]],
];

let walked = false; // the doodle paths are walked (warm), so the sheets draw them
function drawSheet(i: number) {
  return (m: Mode, w: number): HTMLCanvasElement => {
    const c = document.createElement("canvas"), raster = m === "raster";
    c.width = w;
    const h = (c.height = Math.round((w * 1.7) / 1.2));
    const g = c.getContext("2d")!, [dw, cx, cy, turn] = LAY[i]!;
    g.fillStyle = raster ? "#D9D4C8" : "#E9E5DC";
    g.fillRect(0, 0, w, h);
    g.lineCap = g.lineJoin = "round";
    // Crop ticks at the corners; in Render also a faint dot grid and a dimension line under the drawing.
    g.strokeStyle = raster ? INK.raster : PENCIL;
    g.lineWidth = raster ? 3 : w * 0.003;
    const k = w * 0.05, e = w * 0.06;
    g.beginPath();
    for (const [x, y, sx, sy] of [[e, e, 1, 1], [w - e, e, -1, 1], [e, h - e, 1, -1], [w - e, h - e, -1, -1]] as const) {
      g.moveTo(x, y + sy * k); g.lineTo(x, y); g.lineTo(x + sx * k, y);
    }
    g.stroke();
    // Everything drawn on the sheet goes through the gel pen (doodles.ts sketch): wobbly, never ruled. The pen drawings
    // wait for warm() (createAboutStation), which walks their paths in idle time and redraws.
    if (walked) sketch(g, ART[i]!, 160, 100, w * cx, h * cy, w * dw, turn * DEG, raster, INK[m], raster ? 4.6 : w * 0.0062, 7 + i * 131);
    const tiny = DOODLE[i];
    if (tiny) scribble(g, tiny[0], w * tiny[1], w * tiny[2], w * 0.00125, raster, INK[m]);
    if (walked) MARKS[i]!.forEach(([k, x, y, z, t], n) => sketch(g, PEN[k]!, 40, 40, w * x, h * y, w * z, t * DEG, raster, INK[m], raster ? 4.4 : w * 0.0066, 101 + i * 37 + n * 13));
    inkSheet(c, m, i);
    return c;
  };
}

/** The sheet's heading and hand line in Caveat, once per Render canvas, after the font has loaded. */
function inkSheet(c: HTMLCanvasElement, m: Mode, i: number): boolean {
  if (!hand || m === "raster" || inked.has(c)) return false;
  inked.add(c);
  const g = c.getContext("2d")!, w = c.width, h = c.height, info = INFO[i + 1]!, [dw, cx, cy] = LAY[i]!;
  g.save();
  g.fillStyle = INK.render;
  const x0 = w * Math.max(0.1, cx - dw / 2), max = Math.min(w * 0.76, w * 0.9 - x0); // long headings stay on the page
  g.translate(x0, Math.min(h * 0.9, h * cy + w * dw * 0.48)); // under the dimension line
  g.rotate(-1.5 * DEG);
  g.font = `500 ${w * 0.075}px ${HAND}`;
  g.fillText(info.h, 0, 0, max);
  g.font = `500 ${w * 0.06}px ${HAND}`;
  g.fillText(info.hand[0]!, 0, w * 0.07, max);
  g.restore();
  g.fillStyle = g.strokeStyle = INK.render;
  g.lineWidth = w * 0.006;
  g.lineCap = "round";
  for (const [t, x, y, z, turn, u] of JOT[i]!) {
    g.save();
    g.translate(w * x, h * y);
    g.rotate(turn * DEG);
    g.font = `500 ${w * z}px ${HAND}`;
    const room = w * (0.92 - x);
    g.fillText(t, 0, 0, room);
    if (u) { const l = Math.min(room, g.measureText(t).width); g.beginPath(); g.moveTo(0, w * z * 0.22); g.quadraticCurveTo(l * 0.5, w * z * 0.38, l * 1.02, w * z * 0.16); g.stroke(); }
    g.restore();
  }
  return true;
}

/** Two ruled pages, a grey margin rule on each, the gutter shaded (Render) or a hard band (Raster). Ratio 2.2 : 1.52. */
function drawPages(m: Mode, w: number): HTMLCanvasElement {
  const c = document.createElement("canvas"), raster = m === "raster";
  c.width = w;
  c.height = Math.round((w * 1.52) / 2.2);
  const g = c.getContext("2d")!, h = c.height, lw = Math.max(1, w * (raster ? 0.006 : 0.0028)); // thinner lines alias into dots at this distance
  g.fillStyle = raster ? "#D9D4C8" : "#EDE9E0";
  g.fillRect(0, 0, w, h);
  g.fillStyle = raster ? "#8C877C" : "#C2BCAF";
  for (let y = h * 0.14; y < h * 0.95; y += h / 21) for (const x0 of [0.04, 0.53]) g.fillRect(w * x0, Math.round(y), w * 0.43, lw);
  for (const x of [0.1, 0.59]) g.fillRect(w * x, 0, lw, h);
  if (raster) { g.fillStyle = "#B8B3A7"; g.fillRect(w * 0.47, 0, w * 0.06, h); }
  else {
    const gr = g.createLinearGradient(w * 0.44, 0, w * 0.56, 0);
    gr.addColorStop(0, "rgba(17,17,15,0)"); gr.addColorStop(0.5, "rgba(17,17,15,0.16)"); gr.addColorStop(1, "rgba(17,17,15,0)");
    g.fillStyle = gr;
    g.fillRect(w * 0.44, 0, w * 0.12, h);
  }
  ink(c, m);
  return c;
}

export function createAboutStation(ctx: Ctx, section: HTMLElement): Station {
  const { scene } = ctx;
  const K = kit(ctx);
  // The loose sheets curl 0.016 at the short ends; the printed top one stays flat. Levels 0.03 apart clear the curl.
  const sheetG = K.card(1.2, 1.7, 0.012, 0.02), curledG = K.card(1.2, 1.7, 0.012, 0.02, 0.016);
  // Raster: a sheet's rim is under one cell, so its ramp step and its shadow sliver on the sheet below dithered into a
  // dashed line (the seam between two sheets of one tone). There the rims take the face tone at one step (below) and
  // the curled sheets cast no shadow (setMode); the printed top sheet, the notebook and the window still do.
  const paper = K.paper(0xe9e5dc, 0xd9d4c8), edge = K.edge(0xe9e5dc, 0xd9d4c8, true);
  const sec = SECTIONS[1];
  const top = K.face((m, w) => drawCard({ kind: sec.title, title: SITE.name }, m, w, 1.2 / 1.7), 768, 384);
  // The loose sheets' faces lose the printed flag: only the name card keeps props off it (the clip sits on sheet 3).
  const faces = ART.map((_, i) => {
    const f = K.face(drawSheet(i), 512, 224);
    delete f.render.userData["printed"];
    delete f.raster.userData["printed"];
    return f;
  });
  if (!walked) warm([...ART.map((d) => [d, 160, 100] as [string, number, number]), ...Object.values(PEN).map((d) => [d, 40, 40] as [string, number, number])], () => {
    walked = true;
    if (!gone) { faces.forEach((f) => f.redraw()); ctx.request(); }
  });
  const sheets = SHEETS.map(([x, y, r], i) => {
    const s = new Mesh(i === SHEETS.length - 1 ? sheetG : curledG);
    s.position.set(LOOK.x + x, LOOK.y + y, 0.006 + i * LEVEL);
    s.rotation.z = r * DEG;
    s.castShadow = s.receiveShadow = true;
    return s;
  });
  // A contact shadow under each sheet, on the one below: the levels read apart.
  const levels = sheets.slice(1).map((s) => {
    const b = K.contact(1.4, 1.9, s.position.x, s.position.y, s.rotation.z);
    b.position.z = s.position.z - 0.0065;
    return b;
  });
  // An open notebook on top of the pile: dark cover, a ruled page block, a cloth spine down the gutter. No writing.
  const book = new Group();
  const cover = new Mesh(K.card(2.3, 1.62, 0.02, 0.04));
  const block = new Mesh(K.card(2.2, 1.52, 0.04, 0.02));
  const spine = new Mesh(K.keep(new BoxGeometry(0.06, 1.62, 0.046)));
  cover.position.z = 0.01;
  block.position.z = 0.04;
  spine.position.z = 0.043;
  for (const p of [cover, block, spine]) { p.castShadow = p.receiveShadow = true; book.add(p); }
  book.position.set(LOOK.x + 1.5, LOOK.y + 1.0, TOP + 0.019);
  book.rotation.z = -8 * DEG;
  const bookM = K.pair(0x1f1e1b, 0x121210), pageEdge = K.pair(0xdcd6ca, 0x8c877c);
  const ruled = K.face(drawPages, 1024, 384);

  // Window: a 6.4 x 8.4 sash, 2 x 3 panes behind 0.15 mullions (0.04 read as pen strokes; at 0.15 they blur into soft shade),
  // 3.2 units up the light ray, facing the light. It is slid so the name card's projection sits mid-pane: the bars cross the
  // pile and the notebook, never the name. The occluder is a plane whose hashed alpha holds only the mullions, feathered to
  // 0 well inside its edge: a finite sash frame cast a hard rectangle that swept the Zzz decal, and shadow depth is binary
  // per texel, so the hashed coverage is what PCF averages into a soft falloff.
  const FW = 6.4, FH = 8.4, bar = 0.15, pw = (FW - 3 * bar) / 2, ph = (FH - 4 * bar) / 3;
  const PW = 9, PH = 11.8, CW = 256, CH = 336, px = CW / PW; // plane in wu, alpha canvas in px
  const gc = document.createElement("canvas");
  gc.width = CW; gc.height = CH;
  const gg = gc.getContext("2d", { willReadFrequently: true })!;
  gg.fillStyle = "#000"; gg.fillRect(0, 0, CW, CH);
  gg.fillStyle = "#fff";
  /** A bar from (x0, y0) to (x1, y1) in wu from the plane centre, its ends tapered to a point over 0.7 wu. */
  const mull = (x0: number, y0: number, x1: number, y1: number) => {
    const L = Math.hypot(x1 - x0, y1 - y0), t = 0.7 / L, nx = ((-(y1 - y0) / L) * bar) / 2, ny = (((x1 - x0) / L) * bar) / 2;
    const at = (f: number, k: number) => [CW / 2 + (x0 + (x1 - x0) * f + nx * k) * px, CH / 2 + (y0 + (y1 - y0) * f + ny * k) * px] as const;
    gg.beginPath();
    for (const [f, k] of [[0, 0], [t, 1], [1 - t, 1], [1, 0], [1 - t, -1], [t, -1]] as const) gg.lineTo(...at(f, k));
    gg.fill();
  };
  mull(0, -FH / 2, 0, FH / 2);
  for (const y of [-(ph + bar) / 2, (ph + bar) / 2]) mull(-FW / 2, y, FW / 2, y);
  const gd = gg.getImageData(0, 0, CW, CH); // full strength inside r 0.58 of the plane's half-size, 0 from r 0.9
  for (let i = 0; i < CW * CH; i++) {
    const r = Math.hypot((((i % CW) + 0.5) / CW) * 2 - 1, ((Math.floor(i / CW) + 0.5) / CH) * 2 - 1), q = Math.min(1, Math.max(0, (r - 0.58) / 0.32)), f = 1 - q * q * (3 - 2 * q);
    for (let k = 0; k < 3; k++) gd.data[i * 4 + k] = gd.data[i * 4 + k]! * f;
  }
  if (import.meta.env.DEV) console.assert(gd.data[1] === 0 && gd.data[((CH / 2) * CW + CW / 2) * 4 + 1]! > 250, "about gobo: corner must be clear, centre cross solid");
  gg.putImageData(gd, 0, 0);
  const alphaMap = K.keep(new CanvasTexture(gc)); // linear: a data map, not a colour
  const occluder = new Mesh(K.keep(new PlaneGeometry(PW, PH)), K.keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide, alphaMap })));
  // WebGLShadowMap copies the visible material's alphaMap onto the custom depth material, hence the alphaMap above too.
  occluder.customDepthMaterial = K.keep(new MeshDepthMaterial({ alphaMap, alphaHash: true, side: DoubleSide }));
  const name = sheets.at(-1)!.position;
  occluder.position.copy(name).addScaledVector(LIGHT, 3.2);
  occluder.lookAt(occluder.position.clone().add(LIGHT));
  occluder.rotateZ(12 * DEG);
  occluder.updateMatrixWorld();
  occluder.position.sub(occluder.localToWorld(new Vector3(-(pw + bar) / 2, 0, 0)).sub(occluder.position)); // left pane, middle row
  occluder.castShadow = true;
  // Contact shadows: one under the pile on the table, one under the notebook on the pile.
  const pileShadow = K.contact(3.6, 2.8, LOOK.x - 0.1, LOOK.y + 0.15);
  const bookShadow = K.contact(2.8, 2.1, book.position.x, book.position.y, book.rotation.z);
  bookShadow.position.z = TOP + 0.011;
  scene.add(pileShadow, bookShadow, ...levels, ...sheets, book, occluder);

  // The Blender notebook (curved pages, overhanging cover, band) replaces cover, block and spine once it lands.
  let nb: Mesh | null = null, asked = false, gone = false, handAsked = false;
  const nbMats = (m: Mode) => [pageEdge[m], ruled[m], bookM[m], bookM[m]];

  const rest: Rest = { look: LOOK, dir: new Vector3(-0.5, -0.8, 0.55).normalize(), dist: 7.5, half: 1.6, wide: 2.0, light: LIGHT, pool: 2.6 };
  // A loupe on the table left of the pile; a paper clip on sheet 3 (moved +0.4 x off the printed top sheet).
  const clip: Place = { prop: "paperclip", x: LOOK.x + 0.8, y: LOOK.y - 0.9, z: 0.006 + 3 * LEVEL + 0.008, turn: 40 };

  // Fan and hover. Each sheet's rest pose is SHEETS; hover adds a lift that every sheet above it shares (so a curled end
  // never meets the sheet over it) and a turn on the hovered sheet alone. The clip rides sheet 3 by mutating its Place,
  // which desk.ts reads after this frame.
  const hv = SHEETS.map(() => 0), ray = new Raycaster(), ndc = new Vector2();
  const bookZ = book.position.z, shadowZ = bookShadow.position.z, clipZ = clip.z!;
  const [s3x, s3y, s3r] = SHEETS[3]!, clipAt = { x: clip.x - LOOK.x - s3x, y: clip.y - LOOK.y - s3y };
  let hit = -1, lpx = NaN, lpy = NaN;
  /** Eased fan progress of mover j at station presence w: 0 the pile, 1 the rest pose, a little past 1 on the way. */
  const fan = (j: number, w: number) => {
    let t = Math.min(1, Math.max(0, (w - FAN.from - j * FAN.gap) / FAN.span));
    if (ctx.reduced) t = w > 0.5 ? 1 : 0;
    else if (ctx.stepped) t = Math.round(t * FAN.steps) / FAN.steps;
    const u = t - 1;
    return t >= 1 ? 1 : t <= 0 ? 0 : 1 + (FAN.settle + 1) * u * u * u + FAN.settle * u * u;
  };
  function pose(dt: number, f: Frame): boolean {
    const live = f.focus && f.over && f.px >= 0 && !ctx.reduced;
    if (!live) { hit = -1; lpx = NaN; }
    else if (f.px !== lpx || f.py !== lpy) { // only when the pointer moved
      lpx = f.px; lpy = f.py;
      ndc.set((f.px / f.vw) * 2 - 1, 1 - (f.py / f.vh) * 2);
      ray.setFromCamera(ndc, ctx.camera);
      const h = ray.intersectObjects([...sheets, book], true)[0];
      hit = h ? (sheets as Object3D[]).indexOf(h.object) : -1; // the notebook hides what is under it
      if (hit === sheets.length - 1) hit = -1; // the name card stays still
    }
    const k = 1 - Math.exp(-dt * HOVER.rate);
    let busy = false, up = 0, up3 = 0;
    const [px0, py0] = SHEETS.at(-1)!;
    sheets.forEach((s, i) => {
      const g = i === hit ? 1 : 0;
      if (ctx.stepped || ctx.reduced) hv[i] = g;
      else if (Math.abs(g - hv[i]!) > 0.002) { hv[i] = hv[i]! + (g - hv[i]!) * k; busy = true; } else hv[i] = g;
      up = Math.max(up, hv[i]!);
      if (i === 3) up3 = up;
      let [x, y, r] = SHEETS[i]!;
      const j = FAN.movers.indexOf(i);
      if (j >= 0) {
        const e = fan(j, f.w);
        x = x * e + (px0 + (x - px0) * FAN.pull) * (1 - e);
        y = y * e + (py0 + (y - py0) * FAN.pull) * (1 - e);
        r = r * e + FAN.turn[i]! * (1 - e);
      }
      s.position.set(LOOK.x + x, LOOK.y + y, 0.006 + i * LEVEL + HOVER.lift * up);
      s.rotation.z = (r + (i % 2 ? -1 : 1) * HOVER.turn * hv[i]!) * DEG;
      const b = levels[i - 1];
      if (b) {
        b.position.set(s.position.x, s.position.y, s.position.z - 0.0065);
        b.rotation.z = s.rotation.z;
        b.material.opacity = 1 - HOVER.soft * hv[i]!;
      }
    });
    book.position.z = bookZ + HOVER.lift * up;
    bookShadow.position.z = shadowZ + HOVER.lift * up;
    const t3 = sheets[3]!.rotation.z - s3r * DEG, co = Math.cos(t3), si = Math.sin(t3);
    clip.x = sheets[3]!.position.x + clipAt.x * co - clipAt.y * si;
    clip.y = sheets[3]!.position.y + clipAt.x * si + clipAt.y * co;
    clip.z = clipZ + HOVER.lift * up3;
    clip.turn = 40 + (t3 / DEG);
    return busy;
  }

  return withDesk(ctx, [{ prop: "loupe", x: LOOK.x - 2.1, y: LOOK.y - 1.0, turn: 0 }, clip], {
    rest,
    mark: (vh) => 0.25 * vh + 1.8 * (section.getBoundingClientRect().top - 0.5 * vh), // as sign.ts: lands as the top reaches mid-screen, half the transit
    slot: () => section.querySelector(".world-slot"),
    frame(dt, _now, f) { // the camera orbit, the light parallax, the sheets' fan-in and their hover are its only motion
      const busy = pose(dt, f);
      // The hand is fetched only once the camera heads for About; then both pages' textures get the notes.
      if (!handAsked && f.w > 0) {
        handAsked = true;
        void document.fonts.load(`500 1em ${HAND}`).then(() => {
          hand = true;
          if (gone) return;
          for (const [mat, m] of [[ruled.render, "render"], [ruled.raster, "raster"]] as const) {
            const map = mat.map;
            if (map && ink(map.image as HTMLCanvasElement, m)) map.needsUpdate = true;
          }
          faces.forEach((f, i) => { const map = f.render.map; if (map && inkSheet(map.image as HTMLCanvasElement, "render", i)) map.needsUpdate = true; });
          ctx.request();
        }, () => {});
      }
      if (asked) return busy;
      asked = true;
      void glb(ctx, "notebook", ["edge", "face", "cover", "band"]).then((g) => {
        if (gone) return;
        nb = new Mesh(K.keep(planar(g["notebook"]!, 2.2, 1.52)), nbMats(ctx.mode)); // uvs over the page block, like drawPages
        nb.castShadow = nb.receiveShadow = true;
        book.remove(cover, block, spine);
        book.add(nb);
        ctx.request();
      }, () => {});
      return busy;
    },
    setMode(m: Mode) {
      sheets.forEach((s, i) => {
        const printed = i === sheets.length - 1;
        s.material = [edge[m], printed ? top[m] : faces[i]![m], paper[m]];
        s.castShadow = printed || m === "render";
      });
      top.ensure(m);
      faces.forEach((f) => f.ensure(m));
      cover.material = spine.material = bookM[m];
      block.material = [pageEdge[m], ruled[m], pageEdge[m]];
      if (nb) nb.material = nbMats(m);
      ruled.ensure(m);
      ctx.request();
    },
    dispose() { gone = true; scene.remove(pileShadow, bookShadow, ...levels, ...sheets, book, occluder); K.dispose(); },
  });
}
