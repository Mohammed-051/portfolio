// The dark walnut desk (desktop Render). Its own lazy chunk: one 2048x1024 canvas holds four planks, 16 x 8 world units,
// built once at idle in slices. Matte and quiet: low-contrast grain streaks and faint seams, darker than every card.
import { AdditiveBlending, CanvasTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Material, type Object3D } from "three";
import { landed } from "./glb.ts";

const W = 2048, H = 1024, PLANK = 256, UW = 16, UH = 8; // canvas px, plank height, world units one canvas covers
const DARK = [0x1a, 0x12, 0x0c], LIGHT = [0x24, 0x1a, 0x12]; // near espresso

function mulberry32(a: number) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Value noise on a cx x cy lattice that wraps both ways, sampled at canvas pixels: the canvas tiles without a seam. */
function lattice(seed: number, cx: number, cy: number) {
  const r = mulberry32(seed), v = new Float32Array(cx * cy);
  for (let i = 0; i < v.length; i++) v[i] = r();
  return (x: number, y: number) => {
    const fx = (x * cx) / W, fy = (y * cy) / H, ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const x0 = ix % cx, x1 = (ix + 1) % cx, y0 = iy % cy, y1 = (iy + 1) % cy;
    const a = v[y0 * cx + x0]! + (v[y0 * cx + x1]! - v[y0 * cx + x0]!) * tx;
    const b = v[y1 * cx + x0]! + (v[y1 * cx + x1]! - v[y1 * cx + x0]!) * tx;
    return a + (b - a) * ty;
  };
}

/** The walnut material for a w x h wu plane, or null if `dead()` turned true while it was being built. */
export async function walnut(aniso: number, w: number, h: number, dead: () => boolean): Promise<MeshStandardMaterial | null> {
  const long = lattice(1, 6, 96), mid = lattice(2, 16, 200), fine = lattice(3, 48, 512); // grain runs along x: cells are long in x
  const pore = lattice(4, 80, 768); // thin short flecks along the grain: ~1.3 px tall, ~26 px long
  const r = mulberry32(7), tint = Array.from({ length: H / PLANK }, () => 0.94 + r() * 0.12);
  const fleck = Array.from({ length: H / PLANK }, () => 0.14 + r() * 0.14); // each plank's own fleck depth
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H), d = img.data;
  const rc = document.createElement("canvas"); // roughness, from the same grain: green channel 0.88 in the dark lines to 0.98 elsewhere
  rc.width = W; rc.height = H;
  const rg = rc.getContext("2d")!, rimg = rg.createImageData(W, H), rd = rimg.data;
  let t0 = performance.now();
  for (let y = 0; y < H; y++) {
    const p = Math.floor(y / PLANK), dy = y % PLANK, k = tint[p]! * (dy < 2 ? 0.7 : dy < 3 ? 0.85 : 1); // a seam at each plank's top edge
    const fd = fleck[p]!;
    for (let x = 0; x < W; x++) {
      const sx = (x + p * 613) % W; // each plank reads the noise from its own offset
      const n = long(sx, y) * 0.55 + mid(sx, y) * 0.3 + fine(sx, y) * 0.15;
      const s = Math.max(0, Math.min(1, 0.5 + (n - 0.5) * 2.6)), i = (y * W + x) * 4;
      const f = pore(sx, y), kf = k * (1 - fd * Math.max(0, (f - 0.6) * 2.5)); // dark pore flecks only above a threshold, low amplitude
      d[i] = (DARK[0]! + (LIGHT[0]! - DARK[0]!) * s) * kf;
      d[i + 1] = (DARK[1]! + (LIGHT[1]! - DARK[1]!) * s) * kf;
      d[i + 2] = (DARK[2]! + (LIGHT[2]! - DARK[2]!) * s) * kf;
      d[i + 3] = 255;
      rd[i + 1] = Math.round(255 * (0.88 + 0.1 * Math.min(1, s * 1.6))); // never below 0.88
      rd[i + 3] = 255;
    }
    if (y % 16 === 15 && performance.now() - t0 > 24) { // never hold the main thread past one slice
      await new Promise((res) => setTimeout(res));
      if (dead()) return null;
      t0 = performance.now();
    }
  }
  g.putImageData(img, 0, 0);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(w / UW, h / UH);
  map.anisotropy = aniso;
  rg.putImageData(rimg, 0, 0);
  const roughnessMap = new CanvasTexture(rc); // linear data, not sRGB
  roughnessMap.wrapS = roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.repeat.copy(map.repeat);
  roughnessMap.anisotropy = aniso;
  return new MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0 }); // the map drives it: 0.88..0.98 (a flat 0.85 sheened grey at About's grazing view)
}

/** The lamp glow: a flat additive warm radial decal, 1 x 1 wu, alpha ~0.12 at the centre falling to 0 at the edge. Desktop Render only. */
export function glow(): Mesh {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!, grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,201,138,0.075)"); // 0.13 lifted the whole desk back to the live brightness
  grad.addColorStop(0.35, "rgba(255,201,138,0.035)");
  grad.addColorStop(0.6, "rgba(255,201,138,0.01)");
  grad.addColorStop(1, "rgba(255,201,138,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tex, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  m.renderOrder = -1; m.castShadow = m.receiveShadow = false; m.visible = false; m.name = "lamp-glow";
  return m;
}

// Prop surfaces (desktop Render, matte): one small tile per slot, built once on first use. A tone map (faint, multiplies
// the vertex-colour AO) plus a relief map packing bump height in red and roughness in green (the kit's paper does the same).
// Only the scatter props carry uvs (the desk-kit GLB has none), and only their Render clones are touched.
const T = 128; // tile px
type Fx = (x: number, y: number, n: () => number) => [tone: number, rough: number, height: number]; // each 0..1
const slotFx: Record<number, [Fx, number]> = {}; // SLOTS index -> [pixel function, uv repeat]; 0 graphite, 1 steel, 6 cover, 10 ceramic
{
  const row = new Float32Array(T), cell = new Float32Array(T * T), r0 = mulberry32(11);
  for (let i = 0; i < T; i++) row[i] = r0();
  for (let i = 0; i < T * T; i++) cell[i] = r0();
  const at = (x: number, y: number) => cell[(y & (T - 1)) * T + (x & (T - 1))]!;
  slotFx[0] = [(x, y) => { const n = at(x, y) * 0.5 + at(x >> 2, y >> 2) * 0.5; return [0.95 + 0.05 * n, 0.6 + 0.1 * n, 0.5 + 0.1 * n]; }, 4]; // satin graphite: fine isotropic grain
  slotFx[1] = [(x, y) => { // brushed steel: streaks along u, a slow drift so they are not ruled lines
    const s = (row[y]! * 0.6 + row[(y + 1) & (T - 1)]! * 0.4) * (0.82 + 0.18 * Math.sin((x / T) * 4 * Math.PI + row[y]! * 6));
    return [0.93 + 0.07 * s, 0.58 + 0.12 * s, 0.5 + 0.2 * (s - 0.5)];
  }, 3];
  slotFx[6] = [(x, y, n) => { // plain cloth weave, 8 px threads, over and under checked; a little thread jitter
    const over = ((x >> 3) + (y >> 3)) & 1, p = Math.sin((Math.PI * (((over ? y : x) & 7) + 0.5)) / 8), h = p * 0.85 + n() * 0.15;
    return [0.88 + 0.12 * h, 0.82 + 0.1 * (1 - h), 0.35 + 0.5 * h];
  }, 3];
  slotFx[10] = [(x, y, n) => { // glazed stoneware: a slow blotch and sparse dark specks (the speckle sits in the bump too)
    const b = 0.5 + 0.5 * Math.sin((x / T) * 2 * Math.PI + 2 * Math.sin((y / T) * 2 * Math.PI)), sp = at(x * 7, y * 5) > 0.985 ? 1 : 0;
    return [0.98 - 0.2 * sp - 0.02 * b + (n() - 0.5) * 0.01, 0.6 + 0.14 * b + 0.1 * sp, 0.55 - 0.25 * sp];
  }, 4];
}
const tiles = new Map<number, { map: CanvasTexture; rel: CanvasTexture }>();
function tile(slot: number) {
  let t = tiles.get(slot);
  if (t) return t;
  const [fx, rep] = slotFx[slot]!, n = mulberry32(slot + 5), cv = [0, 1].map(() => { const c = document.createElement("canvas"); c.width = c.height = T; return c; });
  const imgs = cv.map((c) => c.getContext("2d")!.createImageData(T, T));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const [tone, rough, h] = fx(x, y, n), i = (y * T + x) * 4, a = imgs[0]!.data, b = imgs[1]!.data;
    a[i] = a[i + 1] = a[i + 2] = Math.round(255 * Math.min(1, tone)); a[i + 3] = 255;
    b[i] = Math.round(255 * Math.max(0, Math.min(1, h))); b[i + 1] = Math.round(255 * rough); b[i + 2] = 0; b[i + 3] = 255;
  }
  const mk = (k: number, srgb: boolean) => {
    cv[k]!.getContext("2d")!.putImageData(imgs[k]!, 0, 0);
    const x = new CanvasTexture(cv[k]!);
    x.wrapS = x.wrapT = RepeatWrapping; x.repeat.set(rep, rep);
    if (srgb) x.colorSpace = SRGBColorSpace;
    return x;
  };
  tiles.set(slot, (t = { map: mk(0, true), rel: mk(1, false) }));
  return t;
}

let seen = -1;
/** Dresses the scatter props' Render materials with the slot tiles. Cheap and idempotent: a scene walk only when `force`
 *  or a GLB landed since the last one. Roughness goes to 1 under the map's green, which holds it between 0.58 and 0.92. */
export function props(scene: Object3D, force = false) {
  if (!force && seen === landed) return;
  seen = landed;
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.name.startsWith("scatter-") || m.name === "scatter-tablet-ipad" || !Array.isArray(m.material)) return; // the iPad is procedural: no uv contract
    (m.material as Material[]).forEach((x, i) => {
      const s = x as MeshStandardMaterial;
      if (!s.isMeshStandardMaterial || s.map || !slotFx[i]) return;
      const t = tile(i);
      s.map = t.map; s.roughnessMap = s.bumpMap = t.rel; s.bumpScale = 0.5; s.roughness = 1;
      s.needsUpdate = true;
    });
  });
}
