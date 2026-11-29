// Type moments: heading lines that rise with scroll. Only Work's heading uses it (phase 3: the Work desk is the one
// signature moment; About, Lab and the Bench headings are still, see Rise in parts.tsx).
import { clamp, out3, pick, raster, scrub, snap, type Ctx, type Win } from "./cells.ts";

type Pair = [desk: Win, mobile: Win];
const BASE: Pair = [["top 90%", "top 60%"], ["top 90%", "top 60%"]];
const LINE: Record<string, Pair> = {
  work: [["top 88%", "top 52%"], ["top 92%", "top 60%"]],
};
const sec = (el: Element) => el.closest("section")?.id ?? "";

/** Lines of one heading rise inside their own clip, staggered along the heading's scroll window. */
export function bindLines(c: Ctx, h: Element, lines: HTMLElement[]) {
  const n = lines.length, s = c.desk ? 0.12 : 0, amp = c.desk ? 105 : 60;
  const inner = lines.map((l) => l.firstElementChild as HTMLElement);
  const f = pick(out3, sec(h) === "work" ? 6 : 5);
  scrub(c, h, (LINE[sec(h)] ?? BASE)[c.desk ? 0 : 1], (p) =>
    inner.forEach((el, i) => {
      const e = f(clamp((p - i * s) / (1 - (n - 1) * s)));
      el.style.transform = e >= 1 ? "" : raster() ? `translateY(${snap((1 - e) * (amp / 100) * el.offsetHeight)}px)` : `translateY(${(1 - e) * amp}%)`;
    }),
  );
  c.offs.push(() => inner.forEach((el) => (el.style.transform = "")));
}

