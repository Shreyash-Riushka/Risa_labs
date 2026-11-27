"use client";
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Theme = "light" | "dark";
export const THEME_KEY = "gc-theme";

/** Inline <head> script: applies the saved (or system) theme before first paint. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}})()`;

const listeners = new Set<() => void>();

function read(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "dark");
}

function apply(next: Theme) {
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

/** Re-apply after React's dev remount resets <html> attributes (no-op in production). */
export function reapplyStoredTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

/** Switch theme with a circular reveal from the click point (falls back to an instant switch). */
export function switchTheme(next: Theme, origin?: { x: number; y: number }) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduce) {
    apply(next);
    return;
  }
  const x = origin?.x ?? window.innerWidth - 80;
  const y = origin?.y ?? 28;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const t = doc.startViewTransition(() => {
    flushSync(() => apply(next));
  });
  t.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
    );
  });
}

/** Resolved token colours for SVG chart props (CSS variables can't be used as SVG attributes). */
export function useChartColors() {
  const theme = useTheme();
  const dark = theme === "dark";
  return {
    theme,
    grid: dark ? "#1f1f25" : "#ececf1",
    axis: dark ? "#6f6f7b" : "#85858f",
    ink2: dark ? "#a5a5b0" : "#4c4c58",
    cursor: dark ? "#3b3b45" : "#c2c2cc",
    target: dark ? "#3b3b45" : "#cfcfd8",
    targetStrong: dark ? "#a5a5b0" : "#4c4c58",
    good: dark ? "#3ecf8e" : "#11a06a",
    info: dark ? "#4ea8f7" : "#2a7de1",
    accent: dark ? "#7c6cf6" : "#6d5ce8",
    warn: dark ? "#f5a524" : "#b7791f",
    bad: dark ? "#f0616d" : "#df434b",
  };
}
