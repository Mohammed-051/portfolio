// Plain GLB 2.0 writer (JSON + BIN, 4-byte aligned, no extensions). Input is authored Z-up; the file is Y-up because
// glb.ts rotates by +90 deg about x on load, so (x, y, z) is written as (x, z, -y) (a proper rotation: winding holds).
import { writeFileSync } from "node:fs";

const FLOAT = 5126, UBYTE = 5121, U16 = 5123, U32 = 5125, ARRAY = 34962, ELEMENT = 34963;

/** nodes: [{ name, prims: [{ slot, geo }] }]; geo is an indexed BufferGeometry with position, normal, uv and color (grey AO, 0..1). */
export function glbBytes(nodes) {
  const chunks = [], views = [], accessors = [], materials = [], meshes = [];
  let len = 0;
  const push = (data, target, extra) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, target });
    chunks.push(bytes, new Uint8Array(pad));
    len += bytes.length + pad;
    accessors.push({ bufferView: views.length - 1, ...extra });
    return accessors.length - 1;
  };
  for (const node of nodes) {
    const primitives = node.prims.map(({ slot, geo }) => {
      let mi = materials.findIndex((m) => m.name === slot);
      if (mi < 0) mi = materials.push({ name: slot }) - 1;
      const { position: a, normal: b, color: c, uv } = geo.attributes, n = a.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(uv.array), C = new Uint8Array(n * 4);
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) {
        P.set([a.getX(i), a.getZ(i), -a.getY(i)], i * 3);
        N.set([b.getX(i), b.getZ(i), -b.getY(i)], i * 3);
        for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i * 3 + k]); mx[k] = Math.max(mx[k], P[i * 3 + k]); }
        const g = Math.round(Math.min(1, Math.max(0, c.getX(i))) * 255);
        C.set([g, g, g, 255], i * 4);
      }
      const big = n > 65535, I = big ? new Uint32Array(geo.index.array) : new Uint16Array(geo.index.array);
      return {
        attributes: {
          POSITION: push(P, ARRAY, { componentType: FLOAT, count: n, type: "VEC3", min: mn, max: mx }),
          NORMAL: push(N, ARRAY, { componentType: FLOAT, count: n, type: "VEC3" }),
          TEXCOORD_0: push(UV, ARRAY, { componentType: FLOAT, count: n, type: "VEC2" }),
          COLOR_0: push(C, ARRAY, { componentType: UBYTE, normalized: true, count: n, type: "VEC4" }),
        },
        indices: push(I, ELEMENT, { componentType: big ? U32 : U16, count: I.length, type: "SCALAR" }),
        material: mi,
      };
    });
    meshes.push({ name: node.name, primitives });
  }
  const json = {
    asset: { version: "2.0", generator: "portfolio scripts/forge" },
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes: nodes.map((n, i) => ({ name: n.name, mesh: i })),
    meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: len }],
  };
  let js = Buffer.from(JSON.stringify(json), "utf8");
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  const head = Buffer.alloc(20), tail = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + 8 + bin.length, 8);
  head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  tail.writeUInt32LE(bin.length, 0); tail.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, js, tail, bin]);
}
export const writeGlb = (path, nodes) => { const b = glbBytes(nodes); writeFileSync(path, b); return b; };
