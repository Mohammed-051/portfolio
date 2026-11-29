// Scene drivers: hairline rules.
import { out2, pick, scrub, type Ctx } from "./cells.ts";

/** Hairline draws left to right. Rendered at full width until journey binds. */
export function bindRule(c: Ctx, el: HTMLElement) {
  const f = pick(out2, 12);
  scrub(c, el, ["top 92%", "top 70%"], (p) => {
    const e = f(p);
    el.style.transform = e >= 1 ? "" : `scaleX(${e})`;
  });
  c.offs.push(() => (el.style.transform = ""));
}

