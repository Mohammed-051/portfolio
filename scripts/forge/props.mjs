// The props, authored Z-up in wu: base on z = 0, long side along x, same size and origin as the v2 nodes and desk.ts standIn().
// Each builder returns an assemble() spec; bevels are sized for pixels (0.008 to 0.02 wu), not millimetres.
import { BufferAttribute, BufferGeometry, Path, Shape, Vector2 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { alongX, assemble, cap, clean, cyl, lathe, planarUv, plate, roundedBox, solid, tube } from "./geo.mjs";
import { readGlb } from "./glb-read.mjs";

const DEG = Math.PI / 180;
const P = (slot, geo, closed = true) => ({ slot, geo: closed ? solid(clean(geo)) : geo });
const polyShape = (pts) => new Shape(pts.map(([x, y]) => new Vector2(x, y)));
const close = (pts) => [...pts, pts[0]];

/** B5 tape: filleted lathe wall and a card core, no tail. Same size as the stand-in: radius 0.25, height 0.19. */
export function tape() {
  const body = [[0.135, 0.004], [0.135, 0.186], [0.24, 0.186], [0.2485, 0.1815], [0.25, 0.17], [0.25, 0.02], [0.2485, 0.0085], [0.24, 0.004]];
  return assemble({ name: "tape", parts: [P("tape", lathe(close(body), 56)), P("paper", lathe(close([[0.12, 0], [0.136, 0], [0.136, 0.19], [0.12, 0.19]]), 56))] });
}

/** B10 eraser: rounded rubber block with a worn angled end, graphite sleeve, a printed band. 0.5 x 0.208 x 0.126. */
export function eraser() {
  const block = roundedBox(0.17, 0.2, 0.12, 0.03, 0.01).translate(0.165, 0, 0.063), p = block.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.19) p.setZ(i, Math.min(p.getZ(i), 0.123 - (p.getX(i) - 0.19) * Math.tan(40 * DEG))); // worn end: a 40 degree cut over 0.06 wu
  return assemble({
    name: "eraser",
    parts: [
      P("rubber", block),
      P("graphite", roundedBox(0.34, 0.204, 0.122, 0.03, 0.008).translate(-0.08, 0, 0.063)),
      P("paper", roundedBox(0.012, 0.208, 0.126, 0.03, 0.003, 2).translate(0.044, 0, 0.063)),
    ],
  });
}

/** B6 bulldog clip: stamped plate, lifted jaw, hinge roll, two wire levers (radius 0.010). Footprint x +-0.175, y -0.12 to 0.243. */
export function bulldog() {
  const trap = (fw, bw, yf, yb) => polyShape([[-fw, yf], [fw, yf], [bw, yb], [-bw, yb]]);
  const lower = plate(trap(0.126, 0.171, -0.116, 0.076), 0.004, 0.004, 2);
  const jaw = plate(trap(0.116, 0.157, -0.108, 0.076), 0.004, 0.004, 2).translate(0, -0.082, 0).rotateX(-9 * DEG).translate(0, 0.082, 0.022);
  const lever = (x) => tube([[0.08, 0.034], [0.13, 0.07], [0.195, 0.11], [0.238, 0.14], [0.205, 0.157], [0.15, 0.135], [0.095, 0.08]].map(([y, z]) => [x, y, z]), 0.01, 32, 6);
  return assemble({
    name: "bulldog",
    parts: [P("graphite", lower), P("graphite", jaw), P("graphite", cyl(0.016, 0.3, 12).translate(0, 0.086, 0.022)), P("steel", lever(-0.12), false), P("steel", lever(0.12), false)],
  });
}

/** B7 loupe: machined bezel, domed lens, ferrule and tapered handle along +x. Ring centred on the origin, 0.6 x 0.4 x 0.05. */
export function loupe() {
  const bezel = close([[0.165, 0.004], [0.165, 0.044], [0.172, 0.05], [0.194, 0.05], [0.2, 0.044], [0.2, 0.012], [0.194, 0.004]]);
  const R = 1.57, a = 0.168, skin = (apex, dir) => Array.from({ length: 9 }, (_, i) => { const r = (a * i) / 8; return [r, apex - dir * (R - Math.sqrt(R * R - r * r))]; });
  const lens = [...skin(0.04, 1), ...skin(0.01, -1).reverse()]; // double convex: top skin axis to edge, bottom skin edge to axis
  const handle = (pts) => lathe(pts, 24).rotateY(Math.PI / 2).translate(0, 0, 0.025);
  return assemble({
    name: "loupe",
    parts: [
      P("graphite", lathe(bezel, 40)),
      P("lens", lathe([...lens, lens[0]], 40)),
      P("steel", handle([[0, 0.18], [0.025, 0.18], [0.025, 0.215], [0, 0.215]])),
      P("graphite", handle([[0, 0.215], [0.021, 0.215], [0.0155, 0.36], [0.015, 0.38], [0.0125, 0.392], [0.007, 0.399], [0, 0.4]])),
    ],
  });
}

/** B9 rule: 3.0 x 0.26 x 0.012, chamfered scale edge (+y, where the tick map's long ticks fall), hang hole. All uv = ruleUv. */
export function rule() {
  const r = 0.015, s = new Shape();
  s.moveTo(-1.5 + r, -0.13); s.lineTo(1.5 - r, -0.13); s.absarc(1.5 - r, -0.13 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(1.5, 0.112); s.lineTo(-1.5, 0.112); s.lineTo(-1.5, -0.13 + r); s.absarc(-1.5 + r, -0.13 + r, r, Math.PI, 1.5 * Math.PI, false);
  s.holes.push(new Path().absarc(1.35, 0, 0.045, 0, 2 * Math.PI, true)); // the +x end, where v2 hangs it (the end the Work camera sees)
  const body = plate(s, 0.012, 0, 1, 12);
  const edge = alongX(plate(polyShape([[0.112, 0], [0.13, 0], [0.13, 0.004], [0.112, 0.012]]), 3.0, 0, 1, 1), 3.0); // the chamfer, 0.018 wide
  return assemble({ name: "rule", parts: [P("steel", body), P("steel", edge)], crease: 0.3, uv: planarUv(3, 0.26) });
}

/** Sweeps a rounded-rect ring through profile points [d, z] (d = inward offset from the outer edge) into position triples. */
function rings(W, H, R, ppc, profile) {
  const ring = ([d, z]) => {
    const r = Math.max(R - d, 0), cx = W / 2 - d - r, cy = H / 2 - d - r, out = [];
    const corners = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].map(([sx, sy, q]) => Array.from({ length: ppc + 1 }, (_, k) => { const a = (q + k / ppc) * Math.PI / 2; return [sx * cx + r * Math.cos(a), sy * cy + r * Math.sin(a), z]; }));
    corners.forEach((c, q) => {
      out.push(...c);
      const a = c.at(-1), b = corners[(q + 1) % 4][0], e = q % 2 ? 4 : 14; // vertex AO needs vertices along the straight edges: about 0.15 wu apart
      for (let i = 1; i <= e; i++) out.push(a.map((v, k) => v + ((b[k] - v) * i) / (e + 1)));
    });
    return out;
  };
  return profile.map(ring);
}
function stitch(rs) {
  const out = [];
  for (let j = 0; j + 1 < rs.length; j++) {
    const a = rs[j], b = rs[j + 1];
    for (let i = 0; i < a.length; i++) {
      const i2 = (i + 1) % a.length; // CCW along the ring, outward-facing while the profile runs outer to inner and up
      out.push(...a[i], ...a[i2], ...b[i2], ...a[i], ...b[i2], ...b[i]);
    }
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(out), 3));
}

/** B2 lab tray at the live 2.26 x 0.855 wu, 0.07 high: chamfered wide lip, inner step, floor fillet, recessed felt, no notch. */
export function labTray(W = 2.26, H = 0.855) {
  const body = [[0.012, 0], [0, 0.012], [0, 0.05], [0.006, 0.0635], [0.014, 0.07], [0.056, 0.07], [0.066, 0.063], [0.066, 0.022], [0.073, 0.012], [0.082, 0.01]];
  const felt = [[0.078, 0.0125], [0.0835, 0.0133], [0.087, 0.0135], [0.095, 0.0135], [0.11, 0.0135], [0.16, 0.0135], [0.24, 0.0135], [0.34, 0.0135], [H / 2 - 0.02, 0.0135]];
  const R = 0.11, ppc = 10, tr = rings(W, H, R, ppc, body), fr = rings(W, H, R, ppc, felt);
  const xy = (r) => r.map(([x, y]) => [x, y]);
  const feltCap = cap(xy(fr.at(-1)).filter(([x, y], i, a) => Math.hypot(x - a[(i + 1) % a.length][0], y - a[(i + 1) % a.length][1]) > 1e-6), 0.0135, true); // the last ring is a rectangle, its corner arcs collapsed
  // One geometry per slot so the crease pass sees the walls and caps together. Winding comes from the sweep direction and cap(), not solid().
  const trayG = mergeGeometries([stitch(tr), cap(xy(tr[0]), 0, false), cap(xy(tr.at(-1)), 0.01, true)]);
  return assemble({ name: "lab-tray", parts: [P("tray", trayG, false), P("felt", mergeGeometries([stitch(fr), feltCap]), false)], uv: planarUv(W, H) });
}

/** A v2 node carried over unchanged in shape: its normals and baked AO are kept, positions go Y-up to Z-up as the loader would. */
export function copyV2(path, name) {
  const node = readGlb(path).nodes.find((n) => n.name === name);
  if (!node) throw new Error(`forge: ${name} is not in ${path}`);
  const parts = node.prims.map((p) => {
    const pos = p.attrs.POSITION.array, nor = p.attrs.NORMAL.array, col = p.attrs.COLOR_0, n = pos.length / 3;
    const P3 = new Float32Array(n * 3), N3 = new Float32Array(n * 3), C3 = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      P3.set([pos[3 * i], -pos[3 * i + 2], pos[3 * i + 1]], 3 * i);
      const l = Math.hypot(nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]) || 1;
      N3.set([nor[3 * i] / l, -nor[3 * i + 2] / l, nor[3 * i + 1] / l], 3 * i);
      C3.fill(col.array[i * col.itemSize], 3 * i, 3 * i + 3);
    }
    const geo = new BufferGeometry().setIndex(Array.from(p.indices));
    geo.setAttribute("position", new BufferAttribute(P3, 3)).setAttribute("normal", new BufferAttribute(N3, 3)).setAttribute("color", new BufferAttribute(C3, 3));
    return { slot: p.material, geo, keep: true };
  });
  return assemble({ name, parts, bake: false });
}
