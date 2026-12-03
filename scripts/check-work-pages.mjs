// Gate for the generated /work/<slug> pages. Usage: node scripts/check-work-pages.mjs [distDir]. No dependencies.
// Slugs come from the /work/<slug> entries in dist/sitemap.xml. Exits 1 with one line per failure.
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const dist = resolve(process.argv[2] ?? "dist");
const ORIGIN = "https://mohammedparvez.work";
const fails = [];
const fail = (s, m) => fails.push(`${s}: ${m}`);
const read = (p) => readFileSync(resolve(dist, p), "utf8");
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const hash = (s) => `sha256-${createHash("sha256").update(s.replace(/\r\n?/g, "\n")).digest("base64")}`;

/** Width and height of a JPEG from its header bytes: the first start-of-frame segment. */
function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const k = b[i + 1];
    if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

const tag = (html, attr, key) => [...html.matchAll(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`, "g"))].map((m) => decode(m[1]));
const scripts = (html) => [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => ({ attrs: m[1] ?? "", body: m[2] }));

if (!existsSync(resolve(dist, "index.html")) || !existsSync(resolve(dist, "sitemap.xml"))) {
  console.error(`check-work-pages: no index.html or sitemap.xml in ${dist}. Run npm run build first.`);
  process.exit(1);
}
const home = read("index.html");
const sitemap = read("sitemap.xml");
const slugs = [...sitemap.matchAll(/<loc>https:\/\/mohammedparvez\.work\/work\/([^</]+)<\/loc>/g)].map((m) => m[1]);
if (!slugs.length) fail("sitemap", "no /work/<slug> entries");

// Project titles come from content.ts so the no-script text can be checked against the other projects (ids and titles share a line).
const src = readFileSync(resolve(import.meta.dirname, "../src/lib/content.ts"), "utf8");
const titles = [...src.matchAll(/\bn: "W\.\d+", id: "([^"]+)"[^\n]*?\btitle: ("(?:[^"\\]|\\.)*")/g)].map((m) => [m[1], JSON.parse(m[2])]);
if (titles.length < 16) fail("content", `read ${titles.length} project titles, expected 16`);

const homeTitle = home.match(/<title>([^<]*)<\/title>/)?.[1];
const homePre = home.match(/<script id="rr-prepaint">([\s\S]*?)<\/script>/)?.[1] ?? "";
const expectPre = homePre.replace('sessionStorage.getItem("rr-entered")', "1").replace("k?m:sys", 'k?m:"render"');
const homeStyle = [...home.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
const csp = JSON.parse(readFileSync(resolve(import.meta.dirname, "../vercel.json"), "utf8")).headers
  .find((h) => h.source === "/(.*)").headers.find((h) => h.key === "Content-Security-Policy").value;

for (const slug of slugs) {
  const s = `/work/${slug}`;
  const file = `work/${slug}/index.html`;
  if (!existsSync(resolve(dist, file))) { fail(s, "page missing"); continue; }
  const html = read(file);
  const one = (what, v) => (v.length === 1 ? v[0] : (fail(s, `${what} found ${v.length} times, expected 1`), ""));
  const title = one("title", [...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => decode(m[1])));
  if (title === decode(homeTitle ?? "")) fail(s, "title equals the home title");
  const canonical = one("canonical", [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]));
  const m = (a, k) => one(k, tag(html, a, k));
  const f = { desc: m("name", "description"), ogT: m("property", "og:title"), ogD: m("property", "og:description"), ogU: m("property", "og:url"),
    ogI: m("property", "og:image"), twT: m("name", "twitter:title"), twD: m("name", "twitter:description"), twI: m("name", "twitter:image") };
  const loc = `${ORIGIN}${s}`;
  if (canonical !== loc || f.ogU !== loc) fail(s, `canonical/og:url must equal the sitemap loc ${loc}`);
  if (f.ogT !== title || f.twT !== title) fail(s, "og:title and twitter:title must equal the page title");
  if (!f.desc || f.ogD !== f.desc || f.twD !== f.desc) fail(s, "description, og:description, twitter:description must match and be non-empty");
  if (f.ogI !== `${ORIGIN}/images/projects/${slug}/og.jpg` || f.twI !== f.ogI) fail(s, `og:image/twitter:image must be ${ORIGIN}/images/projects/${slug}/og.jpg`);
  if (m("property", "og:image:width") !== "1200" || m("property", "og:image:height") !== "630") fail(s, "og:image:width/height must be 1200/630");
  if (tag(html, "name", "twitter:card")[0] !== "summary_large_image") fail(s, "twitter:card must be summary_large_image");

  const img = f.ogI.startsWith(ORIGIN) ? f.ogI.slice(ORIGIN.length) : "";
  if (!img || !existsSync(resolve(dist, img.slice(1)))) fail(s, `og image file missing in dist: ${img || f.ogI}`);
  else {
    const size = jpegSize(readFileSync(resolve(dist, img.slice(1))));
    if (!size) fail(s, `${img} is not a JPEG`);
    else if (size[0] !== 1200 || size[1] !== 630) fail(s, `${img} is ${size[0]}x${size[1]}, expected 1200x630`);
  }

  const sc = scripts(html);
  const exec = sc.filter((x) => !/application\/ld\+json/.test(x.attrs));
  if (exec.length !== 2) fail(s, `${exec.length} scripts, expected exactly 2`);
  const ld = sc.filter((x) => /application\/ld\+json/.test(x.attrs));
  if (ld.length > 1) fail(s, "more than one JSON-LD block");
  for (const x of ld) { try { JSON.parse(x.body); } catch { fail(s, "JSON-LD is not valid JSON"); } if (Buffer.byteLength(x.body) >= 2048) fail(s, "JSON-LD is 2048 B or more"); }
  const pre = html.match(/<script id="rr-prepaint">([\s\S]*?)<\/script>/)?.[1];
  if (pre === undefined) fail(s, "no prepaint script");
  else {
    if (Buffer.byteLength(pre) > 1024) fail(s, `prepaint is ${Buffer.byteLength(pre)} B, over 1024`);
    if (pre !== expectPre) fail(s, "prepaint differs from the home prepaint beyond the two deep-link replacements");
  }
  const style = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n");
  if (style !== homeStyle) fail(s, "inline <style> differs from the home page");
  for (const x of [...exec.filter((e) => !/\ssrc\s*=/.test(e.attrs)).map((e) => e.body), ...[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((x) => x[1])])
    if (!csp.includes(`'${hash(x)}'`)) fail(s, `inline block hash ${hash(x)} is not in the vercel.json CSP`);
  const gz = gzipSync(html, { level: 9 }).length;
  if (gz > 8192) fail(s, `gzip ${gz} B, over 8192`);

  // Visible no-script text: this project's title in, the other projects' titles out.
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<head[\s\S]*?<\/head>/i, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
  const mine = titles.find(([id]) => id === slug)?.[1];
  if (!mine) fail(s, "slug is not a project id in content.ts");
  else if (!text.includes(mine)) fail(s, `no-script text lacks the project title "${mine}"`);
  for (const [id, t] of titles) if (id !== slug && text.includes(t)) fail(s, `no-script text names another project: "${t}"`);
  if (/data-dummy/.test(html)) fail(s, "contains data-dummy");
  console.log(`${s}: gz ${gz} B, prepaint ${pre === undefined ? "?" : Buffer.byteLength(pre)} B`);
}

if (fails.length) { console.error(fails.map((x) => `FAIL ${x}`).join("\n")); process.exit(1); }
console.log(`check-work-pages: ${slugs.length} pages ok`);
