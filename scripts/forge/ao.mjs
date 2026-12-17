// Vertex AO bake: fixed Fibonacci hemisphere ray set (no Math.random), brute-force ray-triangle, the table plane z = 0 as an
// extra occluder (not exported). final = clamp(longAO * (0.55 + 0.45 * cavity), 0.35, 1), written as attribute "color".
// shortcut: O(rays x vertices x triangles), fine up to about 4000 triangles per prop, upgrade to a BVH beyond that.
import { BufferAttribute } from "three";

const GOLD = Math.PI * (3 - Math.sqrt(5));
/** n cosine-weighted directions in a z-up local frame. */
const fib = (n) => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n, r = Math.sqrt(u), a = i * GOLD; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });

export function bakeAO(geos, { rays = 32, cavRays = 16, max = 0.25, cavMax = 0.03, off = 0.002 } = {}) {
  const nt = geos.reduce((s, g) => s + g.index.count / 3, 0);
  const T = new Float32Array(nt * 9), lo = new Float32Array(nt * 3), hi = new Float32Array(nt * 3);
  let t = 0;
  for (const g of geos) {
    const p = g.attributes.position, ix = g.index.array;
    for (let f = 0; f < ix.length; f += 3, t++) {
      const v = [0, 1, 2].map((k) => [p.getX(ix[f + k]), p.getY(ix[f + k]), p.getZ(ix[f + k])]);
      for (let k = 0; k < 3; k++) {
        T[t * 9 + k] = v[0][k]; T[t * 9 + 3 + k] = v[1][k] - v[0][k]; T[t * 9 + 6 + k] = v[2][k] - v[0][k];
        lo[t * 3 + k] = Math.min(v[0][k], v[1][k], v[2][k]); hi[t * 3 + k] = Math.max(v[0][k], v[1][k], v[2][k]);
      }
    }
  }
  const hit = (ox, oy, oz, dx, dy, dz, m) => {
    if (dz < 0 && Math.max(oz, 0) / -dz <= m) return true; // the table
    const sx0 = Math.min(ox, ox + dx * m), sx1 = Math.max(ox, ox + dx * m), sy0 = Math.min(oy, oy + dy * m), sy1 = Math.max(oy, oy + dy * m), sz0 = Math.min(oz, oz + dz * m), sz1 = Math.max(oz, oz + dz * m);
    for (let i = 0; i < nt; i++) {
      if (hi[i * 3] < sx0 || lo[i * 3] > sx1 || hi[i * 3 + 1] < sy0 || lo[i * 3 + 1] > sy1 || hi[i * 3 + 2] < sz0 || lo[i * 3 + 2] > sz1) continue;
      const b = i * 9, e1x = T[b + 3], e1y = T[b + 4], e1z = T[b + 5], e2x = T[b + 6], e2y = T[b + 7], e2z = T[b + 8];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-14) continue;
      const inv = 1 / det, sx = ox - T[b], sy = oy - T[b + 1], sz = oz - T[b + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (tt > 1e-5 && tt < m) return true;
    }
    return false;
  };
  const DL = fib(rays), DC = fib(cavRays);
  for (const g of geos) {
    const p = g.attributes.position, nr = g.attributes.normal, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const n = [nr.getX(i), nr.getY(i), nr.getZ(i)];
      const a = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      let tg = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
      const tl = Math.hypot(...tg); tg = tg.map((c) => c / tl);
      const bt = [n[1] * tg[2] - n[2] * tg[1], n[2] * tg[0] - n[0] * tg[2], n[0] * tg[1] - n[1] * tg[0]];
      const o = [p.getX(i) + n[0] * off, p.getY(i) + n[1] * off, p.getZ(i) + n[2] * off];
      const open = (D, m) => {
        let h = 0;
        for (const [x, y, z] of D) if (hit(o[0], o[1], o[2], tg[0] * x + bt[0] * y + n[0] * z, tg[1] * x + bt[1] * y + n[1] * z, tg[2] * x + bt[2] * y + n[2] * z, m)) h++;
        return 1 - h / D.length;
      };
      const v = Math.min(1, Math.max(0.35, open(DL, max) * (0.55 + 0.45 * open(DC, cavMax))));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
    }
    g.setAttribute("color", new BufferAttribute(col, 3));
  }
}
