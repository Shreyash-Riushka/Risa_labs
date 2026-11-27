"use client";
import { useState } from "react";
import { motion } from "motion/react";
import type { Model } from "@/lib/engine/analytics";
import { STAGES, STAGE_LABEL } from "@/lib/engine/funnel";
import { inrc, num, pct } from "@/lib/format";
import { cn, Select } from "@/components/ui/primitives";

export interface FunnelStage {
  key: string;
  label: string;
  actual: number;
  /** Where the plan says this step should be by now. Omit when there is no plan (history). */
  target?: number;
  /** The full plan for the step. */
  plan?: number;
  /** Money stage (cleared cash): drawn as the spout of the funnel. */
  money?: boolean;
  /** Replaces the conversion line, e.g. "46% of signed value". */
  note?: string;
}

const ROW_H = 46;
const MIN_W = 11;

/**
 * A true funnel: each step is a slice whose width follows the number of accounts (square-root
 * scale so the narrow end stays readable), the plan-to-date funnel is the dashed outline behind
 * it, and the step that converts worst against plan is marked as the bottleneck.
 */
export function FunnelChart({ stages, targetLabel = "by now", className }: { stages: FunnelStage[]; targetLabel?: string; className?: string }) {
  const counts = stages.filter((s) => !s.money);
  const maxV = Math.max(1, ...counts.flatMap((s) => [s.actual, s.target ?? 0]));
  const w = (v: number) => Math.max(MIN_W, Math.sqrt(Math.max(0, v) / maxV) * 100);
  const hasTargets = counts.some((s) => s.target !== undefined);

  // Bottleneck: the step whose conversion from the previous step is furthest below plan.
  let bottleneck: { key: string; actual: number; plan: number } | null = null;
  counts.forEach((s, i) => {
    const prev = counts[i - 1];
    if (!prev || prev.actual < 5 || !s.plan || !prev.plan) return;
    const actual = s.actual / prev.actual;
    const plan = s.plan / prev.plan;
    const ratio = actual / plan;
    if (ratio < 0.85 && (!bottleneck || ratio < bottleneck.actual / bottleneck.plan)) bottleneck = { key: s.key, actual, plan };
  });
  const bn = bottleneck as { key: string; actual: number; plan: number } | null;

  const lastCount = counts[counts.length - 1];
  const spout = lastCount ? Math.max(24, w(lastCount.actual) * 0.85) : 24;

  return (
    <div className={cn("space-y-1", className)}>
      {stages.map((s, i) => {
        const ci = counts.indexOf(s);
        const prev = i > 0 ? stages[i - 1] : null;
        const next = ci >= 0 ? counts[ci + 1] : undefined;
        const top = s.money ? spout : w(s.actual);
        const bottom = s.money ? spout : next ? w(next.actual) : Math.max(MIN_W, top * 0.85);
        const tTop = s.target !== undefined && !s.money ? w(s.target) : null;
        const tBottom = tTop !== null ? (next?.target !== undefined ? w(next.target) : Math.max(MIN_W, tTop * 0.85)) : null;
        const isBn = bn?.key === s.key;
        const fmt = (v: number) => (s.money ? inrc(v) : num(v));
        const conv = prev && !prev.money && !s.money && prev.actual > 0 ? s.actual / prev.actual : null;
        const planConv = prev?.plan && s.plan && !s.money ? s.plan / prev.plan : null;
        const share = s.target ? s.actual / s.target : null;
        const tone = share === null ? "text-ink-3" : share >= 1 ? "text-good" : share >= 0.85 ? "text-ink-2" : share >= 0.7 ? "text-warn" : "text-bad";
        const fill = s.money ? "var(--good)" : "var(--accent)";
        const opacity = s.money ? 0.9 : 0.42 + 0.5 * (ci / Math.max(1, counts.length - 1));

        return (
          <div key={s.key} className="grid grid-cols-[minmax(0,132px)_minmax(0,1fr)_minmax(0,104px)] items-center gap-3">
            <div className="min-w-0">
              <div className={cn("flex items-center gap-1.5 text-[12.5px] leading-tight", isBn ? "font-medium text-ink" : "text-ink-2")}>
                <span className="truncate">{s.label}</span>
              </div>
              <div className="num mt-0.5 text-[10.5px] leading-tight text-ink-3">
                {s.note ?? (conv !== null ? <>{pct(conv)} of previous{planConv !== null && <> · plan {pct(planConv)}</>}</> : i === 0 ? "Top of funnel" : "")}
              </div>
              {isBn && <div className="mt-1 inline-flex rounded bg-warn/12 px-1.5 py-px text-[10px] font-semibold uppercase tracking-[0.06em] text-warn ring-1 ring-warn/25">Bottleneck</div>}
            </div>

            <motion.div
              className="relative"
              style={{ height: ROW_H, originX: 0.5 }}
              initial={{ opacity: 0, scaleX: 0.72 }}
              whileInView={{ opacity: 1, scaleX: 1 }}
              viewport={{ once: true, margin: "-20px" }}
              transition={{ duration: 0.55, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] }}
            >
              <svg viewBox={`0 0 100 ${ROW_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
                {tTop !== null && tBottom !== null && (
                  <polygon
                    points={`${50 - tTop / 2},0 ${50 + tTop / 2},0 ${50 + tBottom / 2},${ROW_H} ${50 - tBottom / 2},${ROW_H}`}
                    vectorEffect="non-scaling-stroke"
                    style={{ fill: "none", stroke: "var(--ink-3)", strokeOpacity: 0.55, strokeWidth: 1, strokeDasharray: "4 3" }}
                  />
                )}
                <polygon
                  points={`${50 - top / 2},0 ${50 + top / 2},0 ${50 + bottom / 2},${ROW_H} ${50 - bottom / 2},${ROW_H}`}
                  vectorEffect="non-scaling-stroke"
                  style={{ fill, fillOpacity: opacity, stroke: isBn ? "var(--warn)" : "none", strokeWidth: isBn ? 2 : 0 }}
                />
              </svg>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="num text-[13px] font-semibold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">{fmt(s.actual)}</span>
              </div>
            </motion.div>

            <div className="min-w-0 text-right">
              {s.target !== undefined ? (
                <>
                  <div className="num text-[12px] leading-tight text-ink-2">
                    <span className={cn("font-semibold", tone)}>{pct(share ?? 0)}</span> of {fmt(s.target)} {targetLabel}
                  </div>
                  {s.plan !== undefined && <div className="num mt-0.5 text-[10.5px] text-ink-3">full plan {fmt(s.plan)}</div>}
                </>
              ) : (
                <div className="num text-[11.5px] text-ink-3">{counts[0] && !s.money ? `${pct(s.actual / Math.max(1, counts[0].actual))} of top` : ""}</div>
              )}
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-3.5 rounded-sm bg-accent/70" />
          Actual
        </span>
        {hasTargets && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-sm border border-dashed border-ink-3/70" />
            Where the plan expects you {targetLabel}
          </span>
        )}
        {bn && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-sm ring-2 ring-warn" />
            Bottleneck: converts {pct(bn.actual)} vs {pct(bn.plan)} planned
          </span>
        )}
      </div>
    </div>
  );
}

/** The live 2027 funnel with a lane picker (all lanes include the cleared-cash spout). */
export function LiveFunnel({ m, className }: { m: Model; className?: string }) {
  const [lane, setLane] = useState("all");
  const current = lane === "all" ? null : m.lanes.find((l) => l.lane.id === lane);
  const src = current ?? m.funnel;
  const stages: FunnelStage[] = STAGES.map((k) => ({ key: k, label: STAGE_LABEL[k], actual: src.actual[k], target: src.planToDate[k], plan: src.plan[k] }));
  if (!current) {
    stages.push({
      key: "cash",
      label: "Cleared cash",
      actual: m.funnel.actual.cash,
      target: m.funnel.planToDate.cash,
      plan: m.funnel.plan.cash,
      money: true,
      note: m.kpis.signedValueInr > 0 ? `${pct(m.funnel.actual.cash / m.kpis.signedValueInr)} of signed value` : undefined,
    });
  }
  return (
    <div className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="text-[11.5px] text-ink-3">{current ? `${current.lane.label} · cash is tracked portfolio-wide` : "All lanes · prospects → conversations → proposals → signed → cash"}</div>
        <Select value={lane} onChange={(e) => setLane(e.target.value)} className="h-7 w-[200px] text-[12px]" aria-label="Funnel lane">
          <option value="all">All lanes</option>
          {m.lanes.map((l) => (
            <option key={l.lane.id} value={l.lane.id}>
              {l.lane.label}
            </option>
          ))}
        </Select>
      </div>
      <FunnelChart key={lane} stages={stages} />
    </div>
  );
}
