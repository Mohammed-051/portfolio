import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import * as content from "./src/lib/content.ts";
import * as site from "./src/lib/site.ts";
import { renderFallback } from "./src/fallback/renderFallback.ts";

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

/** Vercel runs only `npm run build`, so fail it when an inline script/style hash drifts from the CSP; the last good deploy stays live. */
const cspHashGuard = (): Plugin => {
  let outDir = "";
  return {
    name: "csp-hash-guard",
    apply: "build",
    configResolved: (c) => { outDir = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const html = readFileSync(resolve(outDir, "index.html"), "utf8");
      const csp = siteHeaders.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
      for (const m of html.matchAll(/<(script|style)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
        if (m[1].toLowerCase() === "script" && /\ssrc\s*=/i.test(m[2] ?? "")) continue;
        if (/\stype\s*=\s*["']application\/ld\+json["']/i.test(m[2] ?? "")) continue; // a data block, never executed
        const hash = `sha256-${createHash("sha256").update(m[3].replace(/\r\n?/g, "\n")).digest("base64")}`;
        if (!csp.includes(`'${hash}'`)) throw new Error(`CSP hash guard: inline <${m[1]}> in dist/index.html has hash '${hash}' missing from vercel.json Content-Security-Policy. Update vercel.json.`);
      }
    },
  };
};

export default defineConfig({
  define: { __PROJECT_IMAGES__: JSON.stringify(projectImages) },
  plugins: [react(), tailwindcss(), preloadDisplayFont, rrFallback(), rrJsonLd(), rrContentRoute, cspHashGuard()],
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
