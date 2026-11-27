"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { Button, cn } from "@/components/ui/primitives";
import { SECTIONS, STEPS } from "./steps";
import { tourSeen, useTour } from "./tourStore";

const PAD = 8;
const GAP = 14;
const CARD_W = 372;
/** Height of the sticky top bar; highlights and scroll positions stay below it. */
const TOPBAR = 64;
/** Above every app layer (drawers, popovers, the copilot panel). */
const Z = 9000;
const DIM = "rgb(9 9 11 / 0.56)";
/** A dialog, drawer, popover or menu the reviewer opened (not one that is animating closed). */
const OPEN_OVERLAY = '[role="dialog"]:not([data-tour-card]):not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"]), [role="menu"]:not([data-state="closed"])';

type Box = { top: number; left: number; width: number; height: number };

/**
 * What the tour is doing for the current step:
 *  centre  – a step without a target (welcome / end)
 *  seeking – waiting for the step's page and panel to appear
 *  shown   – the panel is highlighted
 *  missing – the panel can't be found (e.g. hidden at this window size)
 *  away    – the reviewer clicked through to another page
 *  paused  – a dialog, drawer or menu is open on top of the page
 */
type Phase = "centre" | "seeking" | "shown" | "missing" | "away" | "paused";

interface Tracked {
  id: string;
  phase: Phase;
  box: Box | null;
  vw: number;
  vh: number;
}

/**
 * Spotlight tour. Each step opens its page, finds the element tagged data-tour="…", scrolls it
 * below the top bar (panels taller than the screen scroll inside their own box), dims everything
 * else and places the explanation card beside it.
 *
 * Robustness: one animation-frame loop re-measures the panel every frame and keeps it aligned
 * (navigation, data loading and animations can move it); the highlight is placed directly, not
 * animated, so it never trails the panel; the tour pauses while a dialog is open and resumes
 * after; if the reviewer clicks to another page it offers to return. Styling of the overlay is
 * inline so it never depends on newly compiled utility classes.
 */
export function Tour() {
  const { open, index, next, prev, close, go, start } = useTour();
  const step = STEPS[index];
  const router = useRouter();
  const [tracked, setTracked] = useState<Tracked | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(280);
  const cardHRef = useRef(280);
  const navigatedFor = useRef(-1);

  // A first-time visitor gets the tour once, after the app has settled.
  useEffect(() => {
    if (tourSeen()) return;
    const t = window.setTimeout(() => {
      if (!useTour.getState().open) start(0);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [start]);

  // Prefetch every page the tour visits, so each step's page switch is instant.
  useEffect(() => {
    if (!open) return;
    for (const r of new Set(STEPS.map((s) => s.route).filter((r): r is string => !!r))) router.prefetch(r);
  }, [open, router]);

  // Open the step's page once per step.
  useEffect(() => {
    if (!open) {
      navigatedFor.current = -1;
      return;
    }
    if (navigatedFor.current === index) return;
    navigatedFor.current = index;
    if (step.route && window.location.pathname !== step.route.split("?")[0]) router.push(step.route);
  }, [open, index, step, router]);

  // Steps that show an in-app panel (the guided demo) open it, and close it again on the way out
  // if the tour was the one that opened it.
  useEffect(() => {
    if (!open || step.onEnter !== "openDemo") return;
    const s = useStore.getState();
    const wasOpen = s.demoOpen;
    s.setDemoOpen(true);
    return () => {
      if (!wasOpen) useStore.getState().setDemoOpen(false);
    };
  }, [open, step.onEnter]);

  // The page stays still while the tour is open: the tour scrolls it, and tall panels scroll
  // inside their own highlighted box instead. The gutter is kept so nothing shifts sideways.
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const prev = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
    html.style.scrollbarGutter = "stable";
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev.overflow;
      html.style.scrollbarGutter = prev.gutter;
    };
  }, [open]);

  // The tracking loop.
  useEffect(() => {
    if (!open) return;
    const id = step.id;
    const want = step.route?.split("?")[0] ?? null;
    const selector = step.target ? `[data-tour="${step.target}"]` : null;
    const t0 = performance.now();
    let raf = 0;
    let el: HTMLElement | null = null;
    let lastKey = "";
    let arrived = !want;
    // Same page as the previous step: glide to the panel. After a page change: jump, which can't
    // be interrupted by the navigation's own scroll reset.
    const samePage = !want || window.location.pathname === want;
    let placedAt = 0;
    let pinned = false;
    let fittedOnce = false;
    let refitted = false;
    let lastScrollAt = -Infinity;
    let lastY = window.scrollY;
    let lastMoveAt = -Infinity;
    let fitted: { el: HTMLElement; maxHeight: string; overflowY: string; overscroll: string } | null = null;

    const unfit = () => {
      if (!fitted) return;
      fitted.el.style.maxHeight = fitted.maxHeight;
      fitted.el.style.overflowY = fitted.overflowY;
      fitted.el.style.overscrollBehavior = fitted.overscroll;
      fitted = null;
    };
    const sideRoom = (r: DOMRect, vw: number) => {
      const cw = Math.min(CARD_W, vw - 32);
      return vw - r.right >= cw + GAP + 24 || r.left >= cw + GAP + 24;
    };
    /** A panel taller than the free space is capped and scrolls inside its own box. */
    const fit = (target: HTMLElement, vw: number, vh: number) => {
      const r = target.getBoundingClientRect();
      const free = vh - TOPBAR - 40 - (sideRoom(r, vw) ? 0 : cardHRef.current + GAP);
      const cap = Math.max(260, Math.floor(free));
      if (r.height <= cap + 8 || fitted) return;
      fitted = { el: target, maxHeight: target.style.maxHeight, overflowY: target.style.overflowY, overscroll: target.style.overscrollBehavior };
      target.style.maxHeight = `${cap}px`;
      target.style.overflowY = "auto";
      target.style.overscrollBehavior = "contain";
    };
    /** Where the panel should sit: centred if the card fits beside it, else just below the top bar. */
    const desiredTop = (r: DOMRect, vw: number, vh: number) => {
      const room = vh - TOPBAR - 24;
      return r.height > room * 0.9 || !sideRoom(r, vw) ? TOPBAR + 20 : TOPBAR + Math.max(20, (room - r.height) / 2);
    };
    /** Fixed or sticky panels (the demo checklist, top-bar buttons) don't move with the page. */
    const isPinned = (e: HTMLElement) => {
      for (let n: HTMLElement | null = e; n && n !== document.body; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === "fixed" || p === "sticky") return true;
      }
      return false;
    };
    const visible = (e: HTMLElement | null): e is HTMLElement => {
      if (!e || !e.isConnected) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) return false;
      const cs = getComputedStyle(e);
      return cs.display !== "none" && cs.visibility !== "hidden";
    };
    const report = (phase: Phase, box: Box | null, vw: number, vh: number) => {
      const key = box ? `${phase}:${[box.top, box.left, box.width, box.height, vw, vh].map(Math.round).join(",")}` : `${phase}:${vw}x${vh}`;
      if (key === lastKey) return;
      lastKey = key;
      setTracked({ id, phase, box, vw, vh });
    };

    const tick = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const now = performance.now();
      if (window.scrollY !== lastY) {
        lastY = window.scrollY;
        lastMoveAt = now;
      }

      // A dialog, drawer, popover or menu opened by the reviewer: step aside until it closes.
      if (document.querySelector(OPEN_OVERLAY)) return report("paused", null, vw, vh);

      if (!selector) return report("centre", null, vw, vh);

      // Off the step's page: still loading, or the reviewer clicked elsewhere.
      const path = window.location.pathname;
      if (want && path === want) arrived = true;
      if (want && path !== want) {
        if (el) {
          unfit();
          el = null;
        }
        return report(arrived || now - t0 > 8000 ? "away" : "seeking", null, vw, vh);
      }

      if (!visible(el)) {
        if (el) unfit();
        el = document.querySelector<HTMLElement>(selector);
        if (!visible(el)) {
          el = null;
          return report(now - t0 > 8000 ? "missing" : "seeking", null, vw, vh);
        }
        placedAt = now;
        pinned = isPinned(el);
        fittedOnce = false;
        refitted = false;
        lastScrollAt = -Infinity;
      }
      const target = el;

      // Pinned panels are already on screen and scrolling the page can't move them: never
      // scroll or resize for them (scrolling would only move the page behind).
      if (!pinned) {
        if (!fittedOnce) {
          fittedOnce = true;
          fit(target, vw, vh);
        } else if (!refitted && now - placedAt > 700) {
          // The page may still have been settling when it was first measured.
          refitted = true;
          unfit();
          fit(target, vw, vh);
        }
        // Bring the panel into place as soon as the step starts, then keep it there: navigation,
        // loading data and entrance animations can all move it. The page itself is locked, so any
        // drift came from the app. Corrections wait until the page has stopped moving, so an
        // in-progress glide isn't restarted. Short distances glide; long ones jump straight there.
        const first = lastScrollAt === -Infinity;
        if (first || (now - lastScrollAt > 600 && now - lastMoveAt > 250)) {
          const r1 = target.getBoundingClientRect();
          const max = document.documentElement.scrollHeight - vh;
          const goal = Math.min(Math.max(0, window.scrollY + r1.top - desiredTop(r1, vw, vh)), Math.max(0, max));
          const distance = Math.abs(goal - window.scrollY);
          if (distance > 24) {
            const glide = distance < vh * 0.9 && (samePage || !first);
            window.scrollTo({ top: goal, behavior: glide ? "smooth" : "auto" });
          }
          lastScrollAt = now;
        }
      }

      const r = target.getBoundingClientRect();
      report("shown", { top: r.top, left: r.left, width: r.width, height: r.height }, vw, vh);
    };
    // Two clocks: animation frames keep the highlight glued to the panel while things move, and a
    // timer keeps the tour working when the browser throttles frames (e.g. a partly hidden window).
    const frame = () => {
      tick();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const timer = window.setInterval(tick, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      unfit();
    };
  }, [open, step.id, step.target, step.route]);

  // Measure the card so it can be placed without covering the highlight.
  useEffect(() => {
    const el = cardRef.current;
    if (!open || !el) return;
    const ro = new ResizeObserver(() => {
      cardHRef.current = el.offsetHeight;
      setCardH(el.offsetHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, index, tracked?.phase]);

  // Keyboard: → / ← to move, Esc to close (ignored while typing or while a dialog is open).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector(OPEN_OVERLAY)) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, prev, close]);

  if (!open) return null;
  const current = tracked && tracked.id === step.id ? tracked : null;
  const phase: Phase = current?.phase ?? (step.target ? "seeking" : "centre");
  const vw = current?.vw ?? window.innerWidth;
  const vh = current?.vh ?? window.innerHeight;

  if (phase === "paused") {
    return createPortal(
      <div style={{ position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: Z + 2 }} className="flex items-center gap-3 rounded-full border border-line-2 bg-panel py-1.5 pl-4 pr-1.5 text-[12.5px] text-ink-2 shadow-[var(--shadow-pop)]">
        Tour paused while this panel is open
        <Button size="xs" variant="ghost" onClick={close}>
          End tour
        </Button>
      </div>,
      document.body,
    );
  }

  let hole: Box | null = null;
  if (phase === "shown" && current?.box) {
    const box = current.box;
    const top = Math.max(box.top - PAD, box.top < TOPBAR - 4 ? 4 : TOPBAR + 4);
    const bottom = Math.min(box.top + box.height + PAD, vh - 4);
    const left = Math.max(box.left - PAD, 4);
    const right = Math.min(box.left + box.width + PAD, vw - 4);
    if (bottom - top > 12 && right - left > 12) hole = { top, left, width: right - left, height: bottom - top };
  }

  const cw = Math.min(CARD_W, vw - 32);
  const clampTop = (t: number) => Math.min(Math.max(16, t), Math.max(16, vh - cardH - 16));
  const clampLeft = (l: number) => Math.min(Math.max(16, l), Math.max(16, vw - cw - 16));
  let pos: { top: number; left: number };
  if (!hole) {
    pos = { top: Math.max(16, (vh - cardH) / 2), left: (vw - cw) / 2 };
  } else {
    const below = vh - (hole.top + hole.height) >= cardH + GAP + 16;
    const above = hole.top >= cardH + GAP + 16;
    const right = vw - (hole.left + hole.width) >= cw + GAP + 16;
    const left = hole.left >= cw + GAP + 16;
    const centreX = clampLeft(hole.left + hole.width / 2 - cw / 2);
    const small = hole.height < 140;
    if (small && below) pos = { top: hole.top + hole.height + GAP, left: centreX };
    else if (right) pos = { top: clampTop(hole.top), left: hole.left + hole.width + GAP };
    else if (left) pos = { top: clampTop(hole.top), left: hole.left - cw - GAP };
    else if (below) pos = { top: hole.top + hole.height + GAP, left: centreX };
    else if (above) pos = { top: hole.top - cardH - GAP, left: centreX };
    else {
      // Nothing fits cleanly: use the corner that covers the least of the highlight.
      const h = hole;
      const corners = [
        { top: vh - cardH - 16, left: vw - cw - 16 },
        { top: vh - cardH - 16, left: 16 },
        { top: TOPBAR + 12, left: vw - cw - 16 },
        { top: TOPBAR + 12, left: 16 },
      ];
      const overlap = (c: { top: number; left: number }) =>
        Math.max(0, Math.min(c.left + cw, h.left + h.width) - Math.max(c.left, h.left)) * Math.max(0, Math.min(c.top + cardH, h.top + h.height) - Math.max(c.top, h.top));
      pos = corners.reduce((best, c) => (overlap(c) < overlap(best) ? c : best));
    }
  }

  const runAction = () => {
    if (step.action?.run === "openCopilot") useStore.getState().openCopilot();
    if (step.action?.run === "openDemo") useStore.getState().setDemoOpen(true);
  };
  const backToStep = () => {
    if (step.route) router.push(step.route);
  };
  const sectionIdx = SECTIONS.indexOf(step.section);
  const last = index === STEPS.length - 1;

  return createPortal(
    <>
      {hole ? (
        // Keyed by step: each step's highlight appears in place (fade), then follows the panel
        // exactly — no position animation, so it never trails behind while the page moves.
        <div
          key={step.id}
          aria-hidden="true"
          data-tour-layer=""
          className="tour-fade-in"
          style={{
            position: "fixed",
            top: hole.top,
            left: hole.left,
            width: hole.width,
            height: hole.height,
            zIndex: Z,
            borderRadius: 14,
            pointerEvents: "none",
            boxShadow: `0 0 0 2px var(--accent), 0 0 0 200vmax ${DIM}`,
          }}
        />
      ) : (
        <div aria-hidden="true" data-tour-layer="" className="tour-fade-in" style={{ position: "fixed", inset: 0, zIndex: Z, background: DIM, pointerEvents: "none" }} />
      )}

      <div
        ref={cardRef}
        role="dialog"
        data-tour-card=""
        data-tour-layer=""
        aria-labelledby="tour-title"
        style={{ position: "fixed", zIndex: Z + 1, width: cw, top: pos.top, left: pos.left, transition: "top 0.28s cubic-bezier(0.22, 1, 0.36, 1), left 0.28s cubic-bezier(0.22, 1, 0.36, 1)" }}
      >
        <div className="overflow-hidden rounded-2xl border border-line-2 bg-panel shadow-[var(--shadow-pop)]">
          <div className="flex items-center gap-2 px-4 pt-3.5">
            <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">{step.section}</span>
            <span className="num ml-auto text-[11.5px] text-ink-3">
              {index + 1} / {STEPS.length}
            </span>
            <button onClick={close} aria-label="Close tour" className="focus-ring -mr-1 rounded-md p-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink">
              <X className="size-3.5" />
            </button>
          </div>

          <div key={step.id} className="tour-fade-in px-4 pb-3.5 pt-2">
            <h2 id="tour-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
              {step.title}
            </h2>
            {step.covers && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-panel-2 px-2 py-1 text-[11.5px] text-ink-2 ring-1 ring-line">
                <span className="font-semibold uppercase tracking-[0.08em] text-ink-3">Covers</span>
                {step.covers}
              </div>
            )}
            <p className="mt-2.5 text-[13px] leading-relaxed text-ink-2">{step.body}</p>
            {phase === "seeking" && <p className="mt-2 text-[12px] text-ink-3">Opening the page…</p>}
            {phase === "missing" && <p className="mt-2 text-[12px] leading-snug text-warn">This panel isn&apos;t visible right now (the window may be too narrow). You can continue with Next.</p>}
            {phase === "away" && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-panel-2 px-3 py-2 text-[12px] text-ink-2 ring-1 ring-line">
                You&apos;ve moved to another page.
                <Button size="xs" variant="secondary" onClick={backToStep}>
                  Back to this step
                </Button>
              </div>
            )}
            {step.action && (
              <Button size="sm" variant="secondary" className="mt-3" onClick={runAction}>
                {step.action.label}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-line bg-panel-2/60 px-4 py-2.5">
            {index === 0 ? (
              <button onClick={close} className="focus-ring rounded text-[12px] text-ink-3 transition-colors hover:text-ink">
                Skip — I&apos;ll explore myself
              </button>
            ) : (
              <div className="flex items-center gap-1" aria-label="Tour sections">
                {SECTIONS.map((s, i) => (
                  <button
                    key={s}
                    title={s}
                    aria-label={`Jump to ${s}`}
                    onClick={() => go(STEPS.findIndex((x) => x.section === s))}
                    className={cn("focus-ring h-1.5 rounded-full transition-all", i === sectionIdx ? "w-5 bg-accent" : i < sectionIdx || step.section === "Done" ? "w-2.5 bg-accent/45" : "w-2.5 bg-track hover:bg-line-3")}
                  />
                ))}
              </div>
            )}
            <div className="ml-auto flex items-center gap-1.5">
              {index > 0 && (
                <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={prev}>
                  Back
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={next}>
                {last ? "Finish" : index === 0 ? "Start the tour" : "Next"}
                {!last && <ArrowRight className="ml-1 size-3.5" />}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
