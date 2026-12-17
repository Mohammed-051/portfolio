// Size report and gzip gate: per file triangles, vertices, raw and gzip bytes (zlib level 9); a file over the cap fails the build.
import { gzipSync } from "node:zlib";
import { parseGlb } from "./glb-read.mjs";

export const CAP = 140 * 1024; // gzip bytes per file

/** files: [{ name, buf }]. Prints the table and returns true when every file is within the cap. */
export function report(files) {
  let ok = true;
  console.log("file".padEnd(22) + "tris".padStart(7) + "verts".padStart(7) + "raw B".padStart(10) + "gzip B".padStart(10) + "  gzip KB");
  for (const { name, buf } of files) {
    const { json } = parseGlb(buf);
    let tris = 0, verts = 0;
    for (const m of json.meshes) for (const p of m.primitives) { tris += json.accessors[p.indices].count / 3; verts += json.accessors[p.attributes.POSITION].count; }
    const gz = gzipSync(buf, { level: 9 }).length, over = gz > CAP;
    ok &&= !over;
    console.log(name.padEnd(22) + String(tris).padStart(7) + String(verts).padStart(7) + String(buf.length).padStart(10) + String(gz).padStart(10) + `  ${(gz / 1024).toFixed(1)}${over ? "  OVER 140 KB" : ""}`);
  }
  return ok;
}
