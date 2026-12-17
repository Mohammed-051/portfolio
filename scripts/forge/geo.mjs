// Profile and sweep helpers, creased normals, UVs and the part -> per-slot primitive assembly. Z-up wu, base on z = 0.
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Matrix4, Shape, ShapeUtils,
  TubeGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries, mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakeAO } from "./ao.mjs";

export const CREASE = Math.PI / 3.2; // about 56 degrees: bevel chords smooth into one highlight, 90 degree corners stay split

/** Position-only, non-indexed copy with zero-area triangles dropped. */
export function clean(g) {
  const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, out = [];
  for (let f = 0; f < p.count; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3(p.getX(f + k), p.getY(f + k), p.getZ(f + k)));
    if (b.clone().sub(a).cross(c.clone().sub(a)).length() < 1e-9) continue;
    out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(out), 3));
}

/** Flips the winding of a closed solid whose signed volume is negative. */
export function solid(g) {
  const a = g.attributes.position.array;
  let vol = 0;
  for (let i = 0; i < a.length; i += 9) vol += a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6]);
  if (vol < 0) for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
  return g;
}

/**
 * toCreasedNormals hashes positions on a 0.01 wu grid, which would smooth across bevels of 0.008 to 0.02 wu, so the
 * normals come from a 1000 x copy (hash cell 0.00001 wu); normals are scale invariant.
 */
export function creased(g, angle = CREASE) {
  const big = g.clone().scale(1000, 1000, 1000);
  g.setAttribute("normal", toCreasedNormals(big, angle).attributes.normal);
  return g;
}

const P2 = (pts) => pts.map(([x, y]) => new Vector2(x, y));
/** Lathe about z (profile [r, z]), seams welded later by position. */
export const lathe = (pts, seg) => new LatheGeometry(P2(pts), seg).rotateX(Math.PI / 2);
/** Rounded rectangle Shape centred on the origin. */
export function rrShape(w, h, r) {
  const x = w / 2, y = h / 2, s = new Shape();
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}
/** Extrusion of a Shape in XY from z = 0 to z = d, bevelled outward by b (so inset the shape by b to hit a size). */
export const plate = (shape, d, b, seg = 3, curve = 4) => {
  const g = new ExtrudeGeometry(shape, { depth: d, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: curve });
  return g.translate(0, 0, b);
};
/** A shape extruded along x, centred on the origin: its local x -> world y, local y -> world z, extrusion -> world x. */
export const alongX = (g, len) => g.translate(0, 0, -len / 2).applyMatrix4(new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
/** Rounded box lx (x) by ly (y) by lz (z), corner radius r on the long edges, bevel b, centred on the origin. */
export const roundedBox = (lx, ly, lz, r, b, seg = 3) => alongX(plate(rrShape(ly - 2 * b, lz - 2 * b, Math.max(r - b, 0.002)), lx - 2 * b, b, seg, 3), lx);
export const tube = (pts, radius, tubular, radial) => new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z)), false, "centripetal"), tubular, radius, radial, false);
export const cyl = (r, l, seg) => new CylinderGeometry(r, r, l, seg).rotateZ(Math.PI / 2); // axis along x

/** Top-down-ish tiling UVs: box projection by dominant normal axis, 1.0 uv = 0.8 wu. */
export function boxUv(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ax >= ay ? [p.getY(i), p.getZ(i)] : [p.getX(i), p.getZ(i)];
    uv[2 * i] = u / 0.8; uv[2 * i + 1] = v / 0.8;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
}
/** uv = (x / w + 0.5, y / h + 0.5), the planar uv glb.ts planar() and ruleUv() use. */
export const planarUv = (w, h) => (g) => {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = p.getX(i) / w + 0.5; uv[2 * i + 1] = p.getY(i) / h + 0.5; }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
};

/** Triangulated flat polygon (ring = [[x, y], ...]) at height z, facing up or down. */
export function cap(ring, z, up) {
  const pts = ring.map(([x, y]) => new Vector2(x, y)), out = [];
  for (const [a, b, c] of ShapeUtils.triangulateShape(pts, [])) {
    const cr = (pts[b].x - pts[a].x) * (pts[c].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[c].x - pts[a].x);
    const t = (cr > 0) === up ? [a, b, c] : [a, c, b];
    for (const k of t) out.push(pts[k].x, pts[k].y, z);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(out), 3));
}

/**
 * spec: { name, parts: [{ slot, geo, keep? }], crease, uv, bake }. A part is a position-only geometry (creased here) or, with
 * keep, one that already carries normal and color (a copy). Returns { name, prims: [{ slot, geo }], box } with indexed geos
 * holding position, normal, uv, color.
 */
export function assemble({ name, parts, crease = CREASE, uv = boxUv, bake = true }) {
  const by = new Map();
  for (const p of parts) {
    const g = p.keep ? (p.geo.index ? p.geo.toNonIndexed() : p.geo) : creased(clean(p.geo), crease);
    by.set(p.slot, [...(by.get(p.slot) ?? []), g]);
  }
  const prims = [...by].map(([slot, gs]) => {
    const m = gs.length > 1 ? mergeGeometries(gs) : gs[0];
    if (!m) throw new Error(`forge: ${name}/${slot} would not merge`);
    const geo = mergeVertices(m, 1e-5);
    uv(geo);
    return { slot, geo };
  });
  if (bake) bakeAO(prims.map((p) => p.geo));
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const { geo } of prims) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) { const v = p.getComponent(i, k); box.min[k] = Math.min(box.min[k], v); box.max[k] = Math.max(box.max[k], v); }
  }
  return { name, prims, box };
}
