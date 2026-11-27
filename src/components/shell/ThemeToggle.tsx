"use client";
import { useLayoutEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { reapplyStoredTheme, switchTheme, useTheme } from "@/lib/theme";
import { Tip } from "@/components/ui/primitives";

export function ThemeToggle() {
  const theme = useTheme();
  useLayoutEffect(() => reapplyStoredTheme(), []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <Tip content={`Switch to ${next} mode`} side="bottom">
      <button
        type="button"
        aria-label={`Switch to ${next} mode`}
        onClick={(e) => switchTheme(next, { x: e.clientX, y: e.clientY })}
        className="focus-ring relative flex size-8 items-center justify-center overflow-hidden rounded-lg border border-line-2 bg-panel text-ink-2 transition-colors hover:border-line-3 hover:text-ink"
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={theme}
            initial={{ y: 14, rotate: -90, opacity: 0, scale: 0.6 }}
            animate={{ y: 0, rotate: 0, opacity: 1, scale: 1 }}
            exit={{ y: -14, rotate: 90, opacity: 0, scale: 0.6 }}
            transition={{ type: "spring", stiffness: 420, damping: 26 }}
            className="flex"
          >
            {theme === "dark" ? <Moon className="size-[15px]" strokeWidth={1.75} /> : <Sun className="size-[15px]" strokeWidth={1.75} />}
          </motion.span>
        </AnimatePresence>
      </button>
    </Tip>
  );
}
