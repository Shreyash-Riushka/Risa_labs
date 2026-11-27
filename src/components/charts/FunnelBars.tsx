"use client";
import { motion } from "motion/react";
import { inrc, num, pct } from "@/lib/format";
import { cn } from "@/components/ui/primitives";

export interface FunnelRow {
  key: string;
  label: string;
  actual: number;
  planToDate: number;
  plan: number;
  isMoney?: boolean;
}

/** Funnel as horizontal bars: actual vs plan-to-date tick vs full plan, with stage-to-stage conversion. */
export function FunnelBars({ rows }: { rows: FunnelRow[] }) {
  const countRows = rows.filter((r) => !r.isMoney);
  const maxCount = Math.max(...countRows.map((r) => Math.max(r.plan, r.actual)), 1);
  return (
    <div className="space-y-2.5">
      {rows.map((r, i) => {
        const prev = rows[i - 1];
        const max = r.isMoney ? Math.max(r.plan, r.actual, 1) : maxCount;
        const width = Math.max(1.5, (r.actual / max) * 100);
        const tick = (r.planToDate / max) * 100;
        const full = (r.plan / max) * 100;
        const ahead = r.actual >= r.planToDate;
        const fmt = (v: number) => (r.isMoney ? inrc(v) : num(v, v < 10 && v % 1 ? 1 : 0));
        const conv = prev && !prev.isMoney && !r.isMoney && prev.actual > 0 ? r.actual / prev.actual : null;
        return (
          <div key={r.key} className="grid grid-cols-[112px_1fr_92px] items-center gap-3">
            <div className="text-[12px] leading-tight text-ink-2">
              {r.label}
              {conv !== null && <div className="num text-[10.5px] text-ink-3">{pct(conv)} of prior</div>}
            </div>
            <div className="relative h-6 rounded-md bg-track/60">
              <div className="absolute inset-y-0 left-0 rounded-md border border-dashed border-line-2" style={{ width: `${full}%` }} />
              <motion.div
                className={cn("absolute inset-y-[3px] left-[3px] rounded-[4px]", r.isMoney ? "bg-good/80" : ahead ? "bg-accent/85" : "bg-accent/55")}
                initial={{ width: 0 }}
                whileInView={{ width: `calc(${width}% - 6px)` }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay: i * 0.05, ease: [0.2, 0.8, 0.2, 1] }}
              />
              <div className="absolute -top-0.5 -bottom-0.5 w-[2px] rounded bg-warn" style={{ left: `${Math.min(99.5, tick)}%` }} title={`Plan to date: ${fmt(r.planToDate)}`} />
            </div>
            <div className="text-right">
              <div className="num text-[12.5px] text-ink">{fmt(r.actual)}</div>
              <div className="num text-[10.5px] text-ink-3">of {fmt(r.plan)}</div>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-accent/85" />Actual</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-[2px] rounded bg-warn" />Plan to date</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm border border-dashed border-line-2" />Full plan</span>
      </div>
    </div>
  );
}
