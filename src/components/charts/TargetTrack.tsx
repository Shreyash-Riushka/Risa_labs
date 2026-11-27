"use client";
import { motion } from "motion/react";
import { inrc } from "@/lib/format";
import type { TargetCase } from "@/lib/types";
import { cn } from "@/components/ui/primitives";

interface Props {
  cleared: number;
  committed: number;
  forecast: number;
  best: number;
  targets: { id: TargetCase; label: string; value: number }[];
  focus: TargetCase;
  supported: TargetCase;
}

/** One horizontal track: cleared → committed → forecast, with the four planning targets as ticks. */
export function TargetTrack({ cleared, committed, forecast, best, targets, focus, supported }: Props) {
  const max = Math.max(best, ...targets.map((t) => t.value)) * 1.06;
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const ease = [0.2, 0.8, 0.2, 1] as const;
  return (
    <div className="pb-11 pt-9">
      <div className="relative h-3.5 w-full rounded-full bg-track">
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-accent/20" initial={{ width: 0 }} animate={{ width: pct(best) }} transition={{ duration: 1, ease }} title={`Best case ${inrc(best)}`} />
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-info/45" initial={{ width: 0 }} animate={{ width: pct(committed) }} transition={{ duration: 1, delay: 0.06, ease }} />
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-good shadow-[0_0_0_1px_rgb(0_0_0/0.04)]" initial={{ width: 0 }} animate={{ width: pct(cleared) }} transition={{ duration: 1, delay: 0.12, ease }} />
        <motion.div className="absolute -top-2.5 -bottom-2.5 w-0.5 rounded-full bg-accent" initial={{ left: 0, opacity: 0 }} animate={{ left: pct(forecast), opacity: 1 }} transition={{ duration: 1, delay: 0.18, ease }}>
          <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">Forecast {inrc(forecast)}</span>
        </motion.div>
        {targets.map((t) => {
          const isFocus = t.id === focus;
          const isSupported = t.id === supported;
          return (
            <div key={t.id} className="absolute -top-1 -bottom-1" style={{ left: pct(t.value) }}>
              <div className={cn("h-full w-px", isFocus ? "bg-ink" : "bg-ink-3/60")} />
              <div className={cn("absolute top-7 -translate-x-1/2 whitespace-nowrap text-center text-[11px] leading-tight", isFocus ? "text-ink" : "text-ink-3")}>
                <div className="flex items-center justify-center gap-1 font-medium">
                  {t.label}
                  {isSupported && <span className="rounded bg-good/15 px-1 text-[9.5px] font-semibold uppercase tracking-wide text-good">evidence</span>}
                </div>
                <div className="num">{inrc(t.value)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
