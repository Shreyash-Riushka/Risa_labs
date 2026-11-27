"use client";
import { create } from "zustand";
import { STEPS } from "./steps";

/** Set once the tour has been finished or dismissed, so it only opens by itself on a first visit. */
export const TOUR_SEEN_KEY = "gc:tour-seen:v1";

function markSeen() {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, "1");
  } catch {
    /* storage unavailable */
  }
}

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

interface TourState {
  open: boolean;
  index: number;
  start: (index?: number) => void;
  go: (index: number) => void;
  next: () => void;
  prev: () => void;
  close: () => void;
}

export const useTour = create<TourState>()((set, get) => ({
  open: false,
  index: 0,
  start: (index = 0) => set({ open: true, index: Math.min(Math.max(0, index), STEPS.length - 1) }),
  go: (index) => set({ index: Math.min(Math.max(0, index), STEPS.length - 1) }),
  next: () => {
    const i = get().index;
    if (i >= STEPS.length - 1) get().close();
    else set({ index: i + 1 });
  },
  prev: () => set({ index: Math.max(0, get().index - 1) }),
  close: () => {
    markSeen();
    set({ open: false });
  },
}));
