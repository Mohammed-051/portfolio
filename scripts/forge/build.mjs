// Offline model build for the desk props: node scripts/forge/build.mjs  (Node 24, three from node_modules, no DOM).
// Writes public/world/desk-kit-v3.glb and public/world/lab-tray-v3.glb, prints the size report, runs the self-check,
// and exits non-zero when a file is over 140 KB gzip or a check fails. Deterministic: no Math.random anywhere.
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { writeGlb } from "./glb-write.mjs";
import { bulldog, copyV2, eraser, labTray, loupe, rule, tape } from "./props.mjs";
import { report } from "./report.mjs";
import { selfCheck } from "./check.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url)), world = join(root, "public", "world");
const t0 = Date.now(), v2 = join(world, "desk-kit-v2.glb");

const kit = [bulldog(), eraser(), loupe(), copyV2(v2, "paperclip"), copyV2(v2, "pencil"), rule(), tape()];
const tray = [labTray()];
const out = [
  { name: "desk-kit-v3.glb", path: join(world, "desk-kit-v3.glb"), nodes: kit },
  { name: "lab-tray-v3.glb", path: join(world, "lab-tray-v3.glb"), nodes: tray },
];
const written = out.map((o) => ({ ...o, buf: writeGlb(o.path, o.nodes) }));
console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const ok = report(written);
const authored = (nodes) => Object.fromEntries(nodes.map((n) => [n.name, n.box]));
const log = selfCheck([
  { path: written[0].path, nodes: kit.map((n) => n.name), authored: authored(kit), v2, within: 0.05 },
  { path: written[1].path, nodes: ["lab-tray"], slots: ["tray", "felt"], authored: authored(tray), within: 0.02, size: [2.26, 0.855, 0.07] },
], join(root, "src", "world", "desk.ts"));
console.log(log.join("\n"));
if (!ok) { console.error("forge: a file is over the 140 KB gzip cap"); process.exit(1); }
