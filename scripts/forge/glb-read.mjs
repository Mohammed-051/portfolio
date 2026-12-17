// Minimal GLB reader for the forge: dequantises normalized int accessors to float, returns nodes -> primitives.
import { readFileSync } from "node:fs";

const ARR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const GET = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" };

export function parseGlb(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("glb: bad magic");
  const jl = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error("glb: first chunk is not JSON");
  const json = JSON.parse(buf.subarray(20, 20 + jl).toString("utf8"));
  const bo = 20 + jl + 8; // BIN chunk data
  const accessor = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const n = N[a.type], T = ARR[a.componentType], size = T.BYTES_PER_ELEMENT;
    const stride = v.byteStride || size * n, base = bo + (v.byteOffset || 0) + (a.byteOffset || 0);
    const array = new (a.componentType === 5125 || n === 1 && a.componentType !== 5126 ? Uint32Array : Float32Array)(a.count * n);
    const norm = a.normalized ? NORM[a.componentType] : 0;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
      let x = dv[GET[a.componentType]](base + k * stride + c * size, true);
      if (norm) x = Math.max(x / norm, -1);
      array[k * n + c] = x;
    }
    return { array, itemSize: n, componentType: a.componentType, normalized: !!a.normalized, min: a.min, max: a.max };
  };
  const nodes = (json.scenes[json.scene ?? 0].nodes).map((ni) => {
    const nd = json.nodes[ni];
    if (nd.matrix || nd.scale || nd.rotation || nd.translation) throw new Error(`glb: node ${nd.name} has a transform; the loader ignores it`);
    const prims = json.meshes[nd.mesh].primitives.map((p) => ({
      material: json.materials[p.material].name,
      attrs: Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, accessor(i)])),
      indices: accessor(p.indices).array,
    }));
    return { name: nd.name, prims };
  });
  return { json, nodes };
}
export const readGlb = (path) => parseGlb(readFileSync(path));
