// Route helper asserts. Plain node (type stripping reads the .ts module, no build): node scripts/check-route.mjs
import assert from "node:assert/strict";
import { isFeatured, pathOf, slugOf, titleOf } from "../src/rr/route.ts";

const ids = ["glitched-server", "smart-life", "krishinexus", "climate-controller"];
const s = (p) => slugOf(p, ids);

assert.equal(s("/work/smart-life"), "smart-life");
assert.equal(s("/work/smart-life/"), "smart-life");
for (const id of ids) assert.equal(s(pathOf(id)), id);
assert.equal(s("/work/nope"), null);          // unknown
assert.equal(s("/work/ik-arm"), null);        // archive slug
assert.equal(s("/"), null);
assert.equal(s(""), null);
assert.equal(s("/work"), null);
assert.equal(s("/work/"), null);
assert.equal(s("/work/Smart-Life"), null);    // odd casing
assert.equal(s("/WORK/smart-life"), null);
assert.equal(s("/work/smart-life//"), null);
assert.equal(s("/work/smart-life/x"), null);
assert.equal(s("/x/work/smart-life"), null);
assert.equal(s("/work/smart-life?a=1"), null); // a pathname carries no query
assert.equal(pathOf("krishinexus"), "/work/krishinexus");
assert.equal(isFeatured("smart-life", ids), true);
assert.equal(isFeatured("ik-arm", ids), false);
assert.equal(isFeatured("Smart-Life", ids), false);
assert.equal(titleOf("SMART-LIFE INCLUSION", "Mohammed Parvez"), "SMART-LIFE INCLUSION · Mohammed Parvez");
console.log("check-route: ok");
