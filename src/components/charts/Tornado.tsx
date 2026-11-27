"use client";
import { motion } from "motion/react";
import type { Sensitivity } from "@/lib/engine/forecast";
import { deltaInr } from "@/lib/format";

/** Sensitivity of the forecast to each assumption, centred on the base forecast. */
export function Tornado({ items }: { items: Sensitivity[] }) {
  const max = Math.max(1, ...items.map((s) => Math.abs(s.deltaInr)));
  return (
    <div className="space-y-2">
      {items.map((s, i) => {
        const w = (Math.abs(s.deltaInr) / max) * 50;
        const neg = s.deltaInr < 0;
        return (
          <div key={s.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_64px] items-center gap-3">
            <div className="truncate text-[12px] text-ink-2" title={s.label}>{s.label}</div>
            <div className="relative h-4">
              <div className="absolute inset-y-0 left-1/2 w-px bg-line-2" />
              <motion.div
                className={neg ? "absolute inset-y-0.5 rounded-sm bg-bad/70" : "absolute inset-y-0.5 rounded-sm bg-good/70"}
                style={neg ? { right: "50%" } : { left: "50%" }}
                initial={{ width: 0 }}
                whileInView={{ width: `${w}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, delay: i * 0.04, ease: [0.2, 0.8, 0.2, 1] }}
              />
            </div>
            <div className={`num text-right text-[12px] ${neg ? "text-bad" : "text-good"}`}>{deltaInr(s.deltaInr)}</div>
          </div>
        );
      })}
    </div>
  );
}
