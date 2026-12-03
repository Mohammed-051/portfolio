/* Board addresses: pure helpers, no DOM and no imports, so scripts/check-route.mjs can run them under plain node.
 * `ids` is the featured id list (Work.tsx passes it), so the helpers never reach into content.ts. */

/** `/work/<slug>` with or without a trailing slash, for a featured slug only; anything else (case, extra segments, archive id) is null. */
export function slugOf<T extends string>(pathname: string, ids: readonly T[]): T | null {
  const m = /^\/work\/([^/]+)\/?$/.exec(pathname);
  return ids.find((id) => id === m?.[1]) ?? null;
}

export const pathOf = (slug: string): string => `/work/${slug}`;

export const isFeatured = (slug: string, ids: readonly string[]): boolean => ids.includes(slug);

/** The tab title of a board: the same text the static /work/<slug> pages carry (vite.config.ts workPages). */
export const titleOf = (title: string, name: string): string => `${title} · ${name}`;
