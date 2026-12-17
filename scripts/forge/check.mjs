// Self-check: reads each written file back like glb.ts does (merge per node, rotateX(PI/2)) and asserts the contract.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { readGlb } from "./glb-read.mjs";

/** Node as the loader sees it: one geometry, groups per primitive, rotated Y-up to Z-up. */
function loaded(node) {
  const gs = node.prims.map((p) => {
    const g = new BufferGeometry().setIndex(new BufferAttribute(p.indices, 1));
    for (const [k, a] of Object.entries(p.attrs)) g.setAttribute({ POSITION: "position", NORMAL: "normal", TEXCOORD_0: "uv", COLOR_0: "color" }[k], new BufferAttribute(a.array, a.itemSize));
    return g;
  });
  const g = mergeGeometries(gs, true);
  assert(g, `${node.name}: would not merge`);
  return g.rotateX(Math.PI / 2);
}
const boxOf = (g) => { g.computeBoundingBox(); return g.boundingBox; };

/**
 * files: [{ path, nodes: [names], slots?: [allowed, default desk.ts SLOTS], authored: { name: { min, max } }, v2?: path, within: fraction, size?: [x, y, z] }]
 * Throws on the first failure; returns the log lines.
 */
export function selfCheck(files, deskTs) {
  const SLOTS = /SLOTS = \[([^\]]+)\]/.exec(readFileSync(deskTs, "utf8"))[1].match(/"(\w+)"/g).map((s) => s.slice(1, -1));
  const log = [];
  for (const f of files) {
    const glb = readGlb(f.path), tag = f.path.split(/[\\/]/).pop();
    assert.deepEqual(glb.nodes.map((n) => n.name).sort(), [...f.nodes].sort(), `${tag}: node names`);
    const sig = (p) => Object.entries(p.attrs).map(([k, a]) => `${k}:${a.componentType}:${a.itemSize}:${a.normalized}`).sort().join(",");
    const want = "COLOR_0:5121:4:true,NORMAL:5126:3:false,POSITION:5126:3:false,TEXCOORD_0:5126:2:false";
    for (const n of glb.nodes) for (const p of n.prims) {
      assert((f.slots ?? SLOTS).includes(p.material), `${tag}/${n.name}: slot ${p.material} is not an allowed slot`);
      assert.equal(sig(p), want, `${tag}/${n.name}/${p.material}: attribute set`);
      for (const a of Object.values(p.attrs)) for (const v of a.array) assert(Number.isFinite(v), `${tag}/${n.name}: NaN or Infinity`);
      const c = p.attrs.COLOR_0.array;
      for (let i = 3; i < c.length; i += 4) assert.equal(c[i], 1, `${tag}/${n.name}: alpha`);
      assert(Math.max(...p.indices) < p.attrs.POSITION.array.length / 3, `${tag}/${n.name}: index range`);
    }
    for (const n of glb.nodes) {
      const g = loaded(n), b = boxOf(g), a = f.authored[n.name];
      for (let k = 0; k < 3; k++) {
        assert(Math.abs(b.min.getComponent(k) - a.min[k]) < 1e-5 && Math.abs(b.max.getComponent(k) - a.max[k]) < 1e-5, `${tag}/${n.name}: round trip axis ${k}: ${b.min.getComponent(k)}..${b.max.getComponent(k)} vs ${a.min[k]}..${a.max[k]}`);
      }
      // winding agrees with the stored normals on at least 98 percent of triangles (a flipped sweep fails here)
      const p = g.attributes.position, nr = g.attributes.normal, ix = g.index.array, e1 = new Vector3(), e2 = new Vector3(), fn = new Vector3(), vn = new Vector3();
      let good = 0, all = 0;
      for (let t = 0; t < ix.length; t += 3) {
        const [A, B, C] = [ix[t], ix[t + 1], ix[t + 2]];
        e1.set(p.getX(B) - p.getX(A), p.getY(B) - p.getY(A), p.getZ(B) - p.getZ(A)); e2.set(p.getX(C) - p.getX(A), p.getY(C) - p.getY(A), p.getZ(C) - p.getZ(A));
        fn.crossVectors(e1, e2);
        if (fn.length() < 1e-9) continue;
        vn.set(nr.getX(A) + nr.getX(B) + nr.getX(C), nr.getY(A) + nr.getY(B) + nr.getY(C), nr.getZ(A) + nr.getZ(B) + nr.getZ(C));
        all++; if (fn.dot(vn) > 0) good++;
      }
      assert(good / all > 0.98, `${tag}/${n.name}: winding agrees with normals on ${((100 * good) / all).toFixed(1)} percent`);
      let line = `${tag}/${n.name}: ok, size ${[0, 1, 2].map((k) => (b.max.getComponent(k) - b.min.getComponent(k)).toFixed(4)).join(" x ")}`;
      if (f.v2) {
        const v = boxOf(loaded(readGlb(f.v2).nodes.find((m) => m.name === n.name)));
        for (let k = 0; k < 3; k++) {
          const ext = v.max.getComponent(k) - v.min.getComponent(k), got = b.max.getComponent(k) - b.min.getComponent(k);
          assert(Math.abs(got - ext) <= f.within * ext, `${tag}/${n.name}: axis ${k} extent ${got.toFixed(4)} vs v2 ${ext.toFixed(4)} (over ${f.within * 100} percent)`);
          assert(Math.abs(b.min.getComponent(k) - v.min.getComponent(k)) <= f.within * ext + 0.003 && Math.abs(b.max.getComponent(k) - v.max.getComponent(k)) <= f.within * ext + 0.003, `${tag}/${n.name}: axis ${k} placement`);
        }
        line += `, v2 ${[0, 1, 2].map((k) => (v.max.getComponent(k) - v.min.getComponent(k)).toFixed(4)).join(" x ")}`;
      }
      if (f.size) {
        for (let k = 0; k < 3; k++) assert(Math.abs(b.max.getComponent(k) - b.min.getComponent(k) - f.size[k]) <= f.within * f.size[k], `${tag}/${n.name}: axis ${k} vs ${f.size[k]}`);
        line += `, target ${f.size.join(" x ")}`;
      }
      if (n.name === "rule") {
        const p2 = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p2.count; i++) assert(Math.abs(uv.getX(i) - (p2.getX(i) / 3 + 0.5)) < 1e-5 && Math.abs(uv.getY(i) - (p2.getY(i) / 0.26 + 0.5)) < 1e-5, "rule: uv is not ruleUv");
        line += ", uv = ruleUv";
      }
      log.push(line);
    }
  }
  return log;
}
