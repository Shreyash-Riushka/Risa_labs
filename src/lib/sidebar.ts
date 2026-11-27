"use client";
import { useSyncExternalStore } from "react";

/**
 * Sidebar collapse. The state lives on <html data-sidebar="collapsed|expanded"> so CSS can lay
 * the page out before React hydrates (no flash of the wide sidebar); localStorage remembers it.
 */
import { SIDEBAR_KEY } from "./boot";

const EVENT = "gc:sidebar";

function read(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.sidebar === "collapsed";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setSidebarCollapsed(collapsed: boolean) {
  document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function toggleSidebar() {
  setSidebarCollapsed(!read());
}
