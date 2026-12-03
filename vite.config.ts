import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import * as content from "./src/lib/content.ts";
import * as site from "./src/lib/site.ts";
import { escapeHtml, renderFallback } from "./src/fallback/renderFallback.ts";

/** Inject the generated no-JS page, in dev and build. */
const rrFallback = (): Plugin => ({
  name: "rr-fallback",
  transformIndexHtml: (html) => html.replace("<!--rr-fallback-->", renderFallback()),
});

/** Structured data for search engines: a Person and the WebSite, built from site.ts so it never drifts from the page.
 *  A data block, not a script: browsers never run it, so the CSP hash guard and the bundle check skip it. */
const ORIGIN = "https://mohammedparvez.work/";
const rrJsonLd = (): Plugin => ({
  name: "rr-json-ld",
  transformIndexHtml(html) {
    const { SITE, LINKS } = site;
    const [locality, country] = SITE.place.split(", ");
    const person = {
      "@type": "Person",
      "@id": `${ORIGIN}#person`,
      name: SITE.name,
      url: ORIGIN,
      jobTitle: "Creator and Developer",
      description: SITE.support,
      address: { "@type": "PostalAddress", addressLocality: locality, addressCountry: country },
      affiliation: { "@type": "CollegeOrUniversity", name: "Daffodil International University" },
      knowsAbout: ["C", "C++", "Computer graphics", "Embedded systems", "Arduino", "ESP32", "STM32", "Augmented reality", "Virtual reality", "Unity", "Blender"],
      sameAs: LINKS.map((l) => l.href),
    };
    const website = { "@type": "WebSite", "@id": `${ORIGIN}#website`, url: ORIGIN, name: SITE.brand, inLanguage: "en", author: { "@id": person["@id"] } };
    const json = JSON.stringify({ "@context": "https://schema.org", "@graph": [person, website] }).replace(/</g, "\\u003c"); // so no "</script>" in the data can end the block early
    return html.replace("<!--rr-ld-->", `<script type="application/ld+json" id="rr-ld">${json}</script>`);
  },
});

/** Dev-only JSON dump of the site content for content checks. Never part of the production build. */
const rrContentRoute: Plugin = {
  name: "rr-content-route",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/__rr/content.json", (_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ...content, ...site }));
    });
  },
};

/** Preload the name face of each look, so the hero and intro name fetch it early. The colour scheme picks the default look,
 *  so each preload is scoped to its scheme: one font per visit. A saved rr-mode can override the scheme, so a visitor who
 *  picked the other look gets the "wrong" face preloaded; theirs then loads as usual from the CSS. Hashed names only exist in
 *  the build bundle, so dev skips it. A missing face fails the build instead of silently dropping the preload: until
 *  2026-11-29 this looked for a retired face (Archivo) and preloaded nothing. */
const NAME_FACES = [
  { file: "bodoni-moda-latin-opsz-normal", media: "(prefers-color-scheme: light)" }, // Render
  { file: "jersey-25-latin-400-normal", media: "(prefers-color-scheme: dark)" }, // Raster
];
const preloadDisplayFont: Plugin = {
  name: "preload-display-font",
  apply: "build",
  transformIndexHtml(_html, ctx) {
    const files = Object.keys(ctx.bundle ?? {});
    return NAME_FACES.map(({ file, media }) => {
      const href = files.find((f) => f.includes(file) && f.endsWith(".woff2"));
      if (!href) throw new Error(`preload-display-font: no ${file}*.woff2 in the bundle. Update NAME_FACES in vite.config.ts.`);
      return {
        tag: "link",
        attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${href}`, media, crossorigin: "" },
        injectTo: "head-prepend" as const,
      };
    });
  },
};

/** WebP images present under public/images/projects/<slug>/ now, so the board requests only files that exist (no 404s). */
const projectImages = (() => {
  const root = fileURLToPath(new URL("./public/images/projects", import.meta.url));
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(`${root}/${d.name}`).filter((f) => f.endsWith(".webp")).map((f) => `images/projects/${d.name}/${f}`));
})();

/** Production headers, shared by Vercel and `vite preview` so CSP violations show up locally. */
const vercel = JSON.parse(readFileSync(fileURLToPath(new URL("./vercel.json", import.meta.url)), "utf8"));
const siteHeaders: { key: string; value: string }[] = vercel.headers.find((h: { source: string }) => h.source === "/(.*)").headers;

/** Vercel runs only `npm run build`, so fail it when an inline script/style hash drifts from the CSP; the last good deploy stays live.
 *  Also checks the generated /work/<slug> pages (written by workPages, which runs first). */
const WORK_PAGES = content.WORK.filter((w) => w.featured);
const cspHashGuard = (): Plugin => {
  let outDir = "";
  return {
    name: "csp-hash-guard",
    apply: "build",
    configResolved: (c) => { outDir = resolve(c.root, c.build.outDir); },
    closeBundle: { order: "post", handler() {
      const csp = siteHeaders.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
      for (const rel of ["index.html", ...WORK_PAGES.map((w) => `work/${w.id}/index.html`)]) {
        if (rel !== "index.html" && !existsSync(resolve(outDir, rel))) continue; // skipped in the sourcemap check build
        const html = readFileSync(resolve(outDir, rel), "utf8");
        for (const m of html.matchAll(/<(script|style)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
          if (m[1].toLowerCase() === "script" && /\ssrc\s*=/i.test(m[2] ?? "")) continue;
          if (/\stype\s*=\s*["']application\/ld\+json["']/i.test(m[2] ?? "")) continue; // a data block, never executed
          const hash = `sha256-${createHash("sha256").update(m[3].replace(/\r\n?/g, "\n")).digest("base64")}`;
          if (!csp.includes(`'${hash}'`)) throw new Error(`CSP hash guard: inline <${m[1]}> in dist/${rel} has hash '${hash}' missing from vercel.json Content-Security-Policy. Update vercel.json.`);
        }
      }
    } },
  };
};

/** One static page per featured project: dist/work/<slug>/index.html, the built home page with its own head tags, its own
 *  no-script body and a shorter prepaint (no intro, Render unless a mode is stored). No server code; Vercel serves the file.
 *  Every replacement must match exactly once or the build throws. Skipped in the sourcemap check build. */
const WORK_ORIGIN = "https://mohammedparvez.work";
const once = (html: string, re: RegExp, to: string, what: string) => {
  const n = html.match(new RegExp(re.source, "g"))?.length ?? 0;
  if (n !== 1) throw new Error(`work-pages: ${what} matched ${n} times, expected 1.`);
  return html.replace(re, () => to);
};
const esc = escapeHtml;
const metaTag = (attr: "name" | "property", key: string) => new RegExp(`<meta ${attr}="${key}" content="[^"]*" />`);
/** Width and height from a WebP header (VP8, VP8L or VP8X), for the fallback image's width/height. */
function webpSize(b: Buffer): [number, number] {
  const k = b.toString("latin1", 12, 16);
  if (b.toString("latin1", 8, 12) !== "WEBP") throw new Error("work-pages: hero is not a WebP file.");
  if (k === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (k === "VP8L") return [1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0xf) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))];
  if (k === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  throw new Error(`work-pages: unknown WebP chunk "${k}".`);
}
const workPages = (): Plugin => {
  let outDir = "", root = "", skip = false;
  return {
    name: "work-pages",
    apply: "build",
    configResolved: (c) => { outDir = resolve(c.root, c.build.outDir); root = c.root; skip = !!c.build.sourcemap; },
    closeBundle: { order: "post", handler() {
      if (skip) return;
      const home = readFileSync(resolve(outDir, "index.html"), "utf8");
      for (const w of WORK_PAGES) {
        const url = `${WORK_ORIGIN}/work/${w.id}`, img = `${WORK_ORIGIN}/images/projects/${w.id}/og.jpg`;
        const title = `${w.title} · Mohammed Parvez`;
        const [iw, ih] = webpSize(readFileSync(resolve(root, "public", w.images.hero.slice(1))));
        let h = home;
        h = once(h, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, "title");
        h = once(h, metaTag("name", "description"), `<meta name="description" content="${esc(w.line)}" />`, "description");
        h = once(h, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, "canonical");
        for (const [a, k, v] of [["property", "og:title", title], ["property", "og:description", w.line], ["property", "og:type", "article"], ["property", "og:url", url],
          ["name", "twitter:title", title], ["name", "twitter:description", w.line], ["name", "twitter:image", img]] as const)
          h = once(h, metaTag(a, k), `<meta ${a}="${k}" content="${esc(v)}" />`, k);
        h = once(h, metaTag("property", "og:image"),
          `<meta property="og:image" content="${img}" />\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />\n` +
          `    <meta property="og:image:alt" content="${esc(`${w.title}, cover`)}" />`, "og:image");
        // Deep link: counts as already entered (no intro, no picker); no stored mode means Render, not the system scheme.
        h = once(h, /sessionStorage\.getItem\("rr-entered"\)/, "1", "prepaint rr-entered");
        h = once(h, /k\?m:sys/, 'k?m:"render"', "prepaint mode");
        h = once(h, /<main class="fallback">[\s\S]*<\/main>/,
          `<main class="fallback"><h1>${esc(w.title)}</h1><p>${esc(w.line)}</p>` +
          `<img src="${w.images.hero}" width="${iw}" height="${ih}" alt="${esc(`${w.title}, cover`)}"><p><a href="/#work">${esc(site.UI.work.index)}</a></p></main>`, "fallback body");
        const dir = resolve(outDir, "work", w.id);
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, "index.html"), h);
      }
    } },
  };
};

export default defineConfig({
  define: { __PROJECT_IMAGES__: JSON.stringify(projectImages) },
  plugins: [react(), tailwindcss(), preloadDisplayFont, rrFallback(), rrJsonLd(), rrContentRoute, workPages(), cspHashGuard()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes("node_modules/three")) return "three";
        },
      },
    },
    chunkSizeWarningLimit: 350,
  },
  server: {
    host: "127.0.0.1",
    port: 5180,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4180,
    strictPort: true,
    headers: Object.fromEntries(siteHeaders.map((h) => [h.key, h.value])),
  },
});
