import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { m } from "motion/react";
import { HEAD, WORK, type WorkItem } from "../../lib/content";
import { SITE, UI } from "../../lib/site";
import { guardCreateAsync } from "../../rr/guard.ts";
import { registry, type HandleOf } from "../../rr/registry.ts";
import { mod } from "../../rr/ringMath.ts";
import { pathOf, slugOf, titleOf } from "../../rr/route.ts";
import { goTo } from "../../rr/scroll.ts";
import { store, useRRStore } from "../../rr/store.ts";
import { mountWorld } from "../../world/index.ts";
import { Lede, Rise, SectionHead } from "./parts";
import { fade, useReveal } from "./reveal";
import "../../styles/work.css";

const ProjectBoard = lazy(() => import("./ProjectBoard"));

/* Work: one cream sheet, the head and the project index together, scrolling with the page like About and Lab.
 * The four featured projects lead (they are the 3D drum and the only ones with a board); the rest are a text-only archive list below.
 * Stack layout: each featured project is a cover card linking to its address (a plain click opens the board). Pin layout (wide, fine pointer)
 * is the index: a click on a row, Prev, Next or a key only SELECTS a featured project and turns the 3D stack (the "ring" below); it never opens anything.
 * The project board (ProjectBoard.tsx, lazy) opens from the 3D cards (the world dispatches "rr:project" with the index) or
 * from the case-study button or card link, which needs no 3D. Archive rows only fold their details inline. */
const FEAT = WORK.filter((w) => w.featured), ARCH = WORK.filter((w) => !w.featured);
const N = FEAT.length; // featured lead WORK, so a ring index is also the WORK index
const IDS = FEAT.map((w) => w.id);
interface Board { k: number; i: number; opener: HTMLElement | null; pushed: boolean } // k: a new board remounts; pushed: the URL entry is ours, so a close goes Back
let seq = 0;
const F = UI.work.fields;
const Sep = () => <span className="sr-only">, </span>;

const subWide = (cb: () => void) => { const q = matchMedia("(min-width: 900px)"); q.addEventListener("change", cb); return () => q.removeEventListener("change", cb); };
const isWide = () => matchMedia("(min-width: 900px)").matches;

const Label = ({ w }: { w: WorkItem }) => (
  <>
    <span className="wk__n meta">{w.n}</span>
    <Sep />
    <span className="wk__title">{w.pre ? `${w.pre} ${w.title}` : w.title}</span>
    <Sep />
    <span className="wk__kind meta">{w.featured ? w.kind : [w.kind, w.year].filter(Boolean).join(", ")}</span>
  </>
);

/** Facts and the repository link (a featured pin panel and an opened archive row). */
function Facts({ w, id }: { w: WorkItem; id: string }) {
  const facts = ([[F.kind, w.kind], [F.role, w.role], [F.year, w.year], [F.status, w.status], [F.stack, w.stack.join(", ")], [F.credit, w.credit]] as const).filter(([, v]) => v);
  return (
    <>
      <dl id={id} className="wk__facts meta">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {w.repo && (
        <p className="wk__repo meta">
          <a className="link tap" href={w.repo} rel="noopener">
            {UI.work.repo}: {w.repo.replace("https://", "").split("/").map((s, i) => <Fragment key={i}>{i > 0 && <>/<wbr /></>}{s}</Fragment>)}
          </a>
        </p>
      )}
    </>
  );
}

/** A featured project: the pin panel (case-study button, facts) or, in the stack, the cover card. The link is a real address;
 *  a plain click opens the board here, a modified or middle click follows the static page. */
function Detail({ w, id, hidden, pin, onOpen }: { w: WorkItem; id: string; hidden: boolean; pin: boolean; onOpen: (el: HTMLElement) => void }) {
  const booted = useRRStore((s) => s.booted); // the cover waits for the veil to lift: its 8 to 30 KB would compete with the intro's own files
  return (
    <div id={`${id}-detail`} className="wk__detail" hidden={hidden}>
      {w.pre && <p className="wk__pre meta">{w.pre}</p>}
      <p className="wk__full heading">{w.title}</p>
      <p className="wk__line">{w.line}</p>
      {pin ? (
        <>
          <button type="button" className="wk__open link tap meta" onClick={(e) => onOpen(e.currentTarget)}>
            {UI.work.caseStudy}<span className="sr-only">: {w.title}</span>
          </button>
          <Facts w={w} id={`${id}-facts`} />
        </>
      ) : (
        <a
          className="wk__card" href={`/work/${w.id}`}
          onClick={(e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onOpen(e.currentTarget); }}
        >
          <img src={booted ? w.images.hero : undefined} width={1600} height={900} loading="lazy" decoding="async" alt={booted ? `${w.title}, cover image` : ""} />
          <span className="wk__cta meta">{UI.work.caseStudy}<span className="sr-only">: {w.title}</span></span>
        </a>
      )}
    </div>
  );
}

/** An archive row: title, kind and year; the fold shows the overview, facts and repository. No board. goTo (scroll.ts) opens it for #plate-<id>. */
function Archive({ w, i }: { w: WorkItem; i: number }) {
  const id = `plate-${w.id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === id) setOpen(true); };
    window.addEventListener("rr:archive", on);
    return () => window.removeEventListener("rr:archive", on);
  }, [id]);
  return (
    <m.li variants={fade} custom={i} className="wk__item" data-archive="">
      <article id={id} aria-labelledby={`${id}-title`}>
        <h3 id={`${id}-title`} className="wk__row heading"><Label w={w} /></h3>
        <div id={`${id}-detail`} className="wk__detail">
          <button type="button" className="wk__tog link tap meta" aria-expanded={open} aria-controls={`${id}-fold`} onClick={() => setOpen(!open)}>
            {open ? UI.work.less : UI.work.more}<span className="sr-only">: {w.title}</span>
          </button>
          <div id={`${id}-fold`} className="wk__fold" hidden={!open}>
            <p className="wk__line">{w.overview ?? w.line}</p>
            <Facts w={w} id={`${id}-facts`} />
          </div>
        </div>
      </article>
    </m.li>
  );
}

/** The selection ring (pin layout). It holds the
 *  continuous drum offset o in rows, which the world reads, tweens it to a picked row, and writes workFront. */
function createRing(host: HTMLElement, signal: AbortSignal): HandleOf<"ring"> {
  let o = store.get().workFront;
  let tw: { from: number; to: number; t0: number; dur: number } | null = null;
  let raf = 0;
  const posed = new Set<(o: number) => void>();
  const raster = () => store.get().mode === "raster";
  const emit = () => posed.forEach((f) => f(o));
  const front = () => mod(Math.round(tw ? tw.to : o), N);

  function tick(now: number) {
    raf = 0;
    if (!tw) return;
    const t = Math.min(1, (now - tw.t0) / tw.dur);
    const e = raster() ? (t >= 1 ? 1 : Math.floor(t * 4) / 4) : t >= 1 ? 1 : 1 - 2 ** (-10 * t);
    o = tw.from + (tw.to - tw.from) * e;
    if (t >= 1) { o = mod(o, N); tw = null; } // whole laps leave the drum pose unchanged
    emit();
    if (tw) raf = requestAnimationFrame(tick);
  }
  function move(to: number, immediate: boolean) {
    if (immediate || store.get().motion === "reduced") { tw = null; o = mod(to, N); emit(); return; }
    tw = { from: o, to, t0: performance.now(), dur: raster() ? 160 : 480 };
    raf ||= requestAnimationFrame(tick);
  }
  /** A project picked while the sheet is off screen (the nav, a deep link) brings the sheet into view first. */
  function reveal(immediate: boolean) {
    const sheet = host.querySelector<HTMLElement>(".wk__sheet"), nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 56;
    const r = sheet?.getBoundingClientRect();
    if (r && (r.bottom < nav + 80 || r.top > innerHeight - 80)) void registry.get("scroll")?.scrollTo(Math.max(0, Math.round(r.top + scrollY - nav - 24)), immediate ? { immediate: true } : { duration: 0.6 });
  }
  function goTo(i: number, opt?: { immediate?: boolean }) {
    const k = mod(i, N), cur = Math.round(tw ? tw.to : o);
    store.set({ workFront: k });
    move(cur + mod(k - cur + N / 2, N) - N / 2, opt?.immediate === true);
    reveal(opt?.immediate === true);
  }
  function bindDrag(el: HTMLElement, px: number) {
    let y0 = 0, o0 = 0, id = -1;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      id = e.pointerId; el.setPointerCapture(id); tw = null; y0 = e.clientY; o0 = o;
      store.set({ pinDragging: true });
    }, { signal });
    el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      o = o0 - (e.clientY - y0) / px;
      const k = mod(Math.round(o), N);
      if (k !== store.get().workFront) store.set({ workFront: k });
      emit();
    }, { signal });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      store.set({ pinDragging: false });
      move(Math.round(o), false);
    };
    el.addEventListener("pointerup", end, { signal });
    el.addEventListener("pointercancel", end, { signal });
  }

  return {
    goTo,
    step: (dir) => goTo(front() + dir),
    active: front,
    offset: () => o,
    onPose(fn) { posed.add(fn); return () => { posed.delete(fn); }; },
    bindDrag,
    destroy() { cancelAnimationFrame(raf); raf = 0; tw = null; posed.clear(); },
  };
}

/** Pin layout only: registers the selection ring. Without it the index cannot turn the drum, so fall back to stack. */
function useRing(stage: RefObject<HTMLDivElement | null>, pin: boolean) {
  useEffect(() => {
    const host = stage.current;
    if (!host || !pin) return;
    const ac = new AbortController();
    const { signal } = ac;
    void (async () => {
      await null; // child effects run before App's orchestrator effect, so read the generation after it has begun
      if (signal.aborted) return;
      const gen = registry.gen;
      const ring = await guardCreateAsync("ring", signal, gen, async () => createRing(host, signal));
      if (!ring && !signal.aborted) store.set({ layout: "stack" });
    })();
    return () => ac.abort();
  }, [stage, pin]);
}

/** The paper world (src/world): a drum of the four featured plates drawn behind the stage. The DOM list stays the content. */
function useWorld(stage: RefObject<HTMLDivElement | null>) {
  useEffect(() => (stage.current ? mountWorld(stage.current) : undefined), [stage]);
}

/** Pin layout: announces the front project and its place after the selection settles (no visible counter). */
function useAnnounce(pin: boolean, front: number): string {
  const [text, setText] = useState("");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!pin) return;
    const w = FEAT[front]!;
    const t = window.setTimeout(() => setText(`${w.pre ? `${w.pre} ${w.title}` : w.title}, ${front + 1} of ${N}`), 250);
    return () => clearTimeout(t);
  }, [pin, front]);
  return pin ? text : "";
}

/** Selects a project: the ring turns the drum; before the ring exists the front row just changes. */
const select = (i: number) => { const r = registry.get("ring"); if (r) r.goTo(i); else store.set({ workFront: mod(i, N) }); };

export function Work() {
  const pin = useRRStore((s) => s.layout) === "pin";
  const front = useRRStore((s) => s.workFront);
  const wide = useSyncExternalStore(subWide, isWide, () => true);
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const cur = useRef<Board | null>(null); // the board now (open or closing) until it unmounts; the one gate for every open
  const toWork = useRef(false);
  const booted = useRRStore((s) => s.booted);
  const cold = useRef(true);
  const reveal = useReveal();
  useRing(stage, pin);
  useWorld(stage);
  const live = useAnnounce(pin, front);

  /** Opens a board. "push": from the page, one history entry. "pop": the URL already names it (Forward, reconcile). "cold": a static page load. */
  const open = useCallback((i: number, opener: HTMLElement | null, how: "push" | "pop" | "cold") => {
    const w = FEAT[i];
    if (!w || cur.current) return; // one board at a time; an open during the close animation waits for close()
    if (how === "push") history.pushState(null, "", pathOf(w.id));
    document.title = titleOf(w.title, SITE.name);
    setBoard(cur.current = { k: ++seq, i, opener, pushed: how !== "cold" });
  }, []);
  const close = useCallback(() => {
    const was = cur.current;
    cur.current = null;
    toWork.current = was?.pushed === false; // a cold board has no entry to go back to: land on Work
    setBoard(null);
    const s = slugOf(location.pathname, IDS); // reconcile: Forward during the exit
    if (s) open(IDS.indexOf(s), null, "pop");
  }, [open]);
  const step = useCallback((d: 1 | -1) => {
    const c = cur.current;
    if (!c) return;
    const i = mod(c.i + d, N), w = FEAT[i]!;
    history.replaceState(null, "", pathOf(w.id));
    document.title = titleOf(w.title, SITE.name);
    setBoard(cur.current = { ...c, i });
  }, []);
  useEffect(() => { if (!board && toWork.current) { toWork.current = false;
    // goTo ends on the section itself, which would ring the whole panel after Escape: hand focus to the active row.
    void goTo("work").then(() => document.querySelector<HTMLElement>(".wk__row button[aria-expanded='true']")?.focus({ preventScroll: true }));
  } }, [board]);

  // A click or tap on a 3D card (world/work.ts, after its camera glide) asks for that project's board. Featured only.
  useEffect(() => {
    const on = (e: Event) => {
      const a = document.activeElement;
      open((e as CustomEvent<number>).detail, a instanceof HTMLElement && a !== document.body ? a : null, "push");
    };
    window.addEventListener("rr:project", on);
    return () => window.removeEventListener("rr:project", on);
  }, [open]);

  // Back and Forward (and a bfcache restore) make the board match the URL. A close goes through ProjectBoard's one exit path.
  useEffect(() => {
    const sync = () => {
      const s = slugOf(location.pathname, IDS), i = s ? IDS.indexOf(s) : -1, c = cur.current;
      if (!c) { if (i >= 0) open(i, null, "pop"); }
      else if (i < 0) window.dispatchEvent(new CustomEvent("rr:board-close"));
    };
    const show = (e: PageTransitionEvent) => { if (e.persisted) sync(); };
    window.addEventListener("popstate", sync);
    window.addEventListener("pageshow", show);
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener("pageshow", show); };
  }, [open]);

  // A static /work/<slug> page: once the site has booted (the veil is off), open that board without a click.
  useEffect(() => {
    if (!booted || !cold.current) return;
    cold.current = false;
    const s = slugOf(location.pathname, IDS);
    if (s) open(IDS.indexOf(s), null, "cold");
  }, [booted, open]);

  const detail = (w: WorkItem, i: number) => (
    <Detail key={w.id} w={w} id={`plate-${w.id}`} hidden={pin && i !== front} pin={pin} onOpen={(el) => open(i, el, "push")} />
  );

  return (
    <>
      {/* The same element in both layouts: the world mounts on it and finds .wk__hit and .wk__world inside, so React must never remove it. */}
      <div ref={stage} className={`wk__root col-span-full grid grid-cols-subgrid ${pin ? "wk__stage" : "relative"}`}>
        {/* The stack's window onto the drum; phones (under 900 px) build no plates, so no window either. */}
        {!pin && wide && <div className="wk__world col-span-full" aria-hidden="true" data-world-hit="" />}
        <div className="wk__sheet col-span-full grid grid-cols-subgrid">
          <SectionHead label="Work" />
          <h2 id="work-title" className="display col-span-full mt-12 text-display-l lg:mt-20">
            <Rise own>Work</Rise>
          </h2>
          <Lede copy={HEAD.work} className="mt-6 lg:mt-8" />
          {pin && (
            <div className="wk__bar meta col-span-full mt-12 lg:mt-20">
              <button type="button" className="wk__prev" onClick={() => registry.get("ring")?.step(-1)}>
                {UI.work.prev}
              </button>
              <button type="button" className="wk__next" onClick={() => registry.get("ring")?.step(1)}>
                {UI.work.next}
              </button>
            </div>
          )}
          <p className="sr-only" aria-live="polite">{live}</p>
          <m.ol ref={list} className={`wk wk--feat col-span-full${pin ? "" : " mt-12 lg:mt-20"}`} aria-label={UI.work.index} {...reveal}>
            {FEAT.map((w, i) => {
              const id = `plate-${w.id}`;
              const on = pin && i === front;
              return (
                <m.li key={w.id} variants={fade} custom={i} className="wk__item" data-active={on ? "" : undefined}>
                  <article id={id} aria-labelledby={`${id}-title`}>
                    <h3 id={`${id}-title`} className="wk__row heading">
                      {pin ? (
                        <button
                          type="button"
                          aria-expanded={on}
                          aria-controls={`${id}-detail`}
                          onClick={() => select(i)}
                          onKeyDown={(e) => {
                            const dir = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                            const to = e.key === "Home" ? 0 : e.key === "End" ? N - 1 : dir ? mod(i + dir, N) : -1;
                            if (to < 0) return;
                            e.preventDefault();
                            select(to);
                            list.current?.querySelectorAll<HTMLElement>(".wk__row button")[to]?.focus({ preventScroll: true });
                          }}
                        >
                          <Label w={w} />
                        </button>
                      ) : (
                        <Label w={w} />
                      )}
                    </h3>
                    {!pin && detail(w, i)}
                  </article>
                </m.li>
              );
            })}
          </m.ol>
          {/* Pin layout: the details sit together after the index so the sheet sizes itself to the tallest (work.css). */}
          {pin && <div className="wk__details col-span-full">{FEAT.map(detail)}</div>}
          <p id="wk-archive" className="wk__group meta col-span-full">{UI.work.archive}</p>
          <m.ol className="wk wk--arch col-span-full" aria-labelledby="wk-archive" {...reveal}>
            {ARCH.map((w, j) => <Archive key={w.id} w={w} i={N + j} />)}
          </m.ol>
        </div>
        {pin && <div className="wk__hit" aria-hidden="true" data-world-hit="" />}
      </div>
      {board && (
        <Suspense fallback={null}>
          <ProjectBoard key={board.k} w={FEAT[board.i]!} i={board.i} total={N} pushed={board.pushed} opener={board.opener} onClose={close} onStep={step} />
        </Suspense>
      )}
    </>
  );
}
