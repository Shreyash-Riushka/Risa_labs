"use client";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { RunwayPoint } from "@/lib/engine/forecast";
import { inrc } from "@/lib/format";
import { fmtDay } from "@/lib/time";
import { useChartColors } from "@/lib/theme";

/** `fill` lets the chart grow to the height of its container (minimum `height`). */
export function CashRunway({ data, targets, nowLabel, deadlineLabel, height = 290, fill = false }: { data: RunwayPoint[]; targets: { label: string; value: number; emphasis?: boolean }[]; nowLabel?: string; deadlineLabel?: string; height?: number; fill?: boolean }) {
  const c = useChartColors();
  // Recharts passes the tick's own index to tickFormatter, not the data index: resolve by value.
  const dateOf = new Map(data.map((d) => [d.label, d.date]));
  const max = Math.max(...targets.map((t) => t.value), ...data.map((d) => Math.max(d.cleared ?? 0, d.committed ?? 0, d.forecast ?? 0))) * 1.08;
  return (
    <div style={fill ? { flex: "1 1 auto", minHeight: height } : { height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 14, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`clearedFill-${c.theme}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.good} stopOpacity={0.3} />
              <stop offset="100%" stopColor={c.good} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`forecastFill-${c.theme}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.accent} stopOpacity={0.2} />
              <stop offset="100%" stopColor={c.accent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.grid }} tick={{ fill: c.axis, fontSize: 11 }} interval={6} tickFormatter={(v: string) => { const d = dateOf.get(v); return d ? fmtDay(d) : v; }} />
          <YAxis domain={[0, Math.ceil(max / 100_000) * 100_000]} tickLine={false} axisLine={false} width={48} tick={{ fill: c.axis, fontSize: 11 }} tickFormatter={(v: number) => (v === 0 ? "0" : `${(v / 100_000).toFixed(v % 100_000 === 0 ? 0 : 1)}L`)} />
          <Tooltip content={<RunwayTooltip />} cursor={{ stroke: c.cursor, strokeDasharray: "3 3" }} />
          {targets.map((t) => (
            <ReferenceLine key={t.label} y={t.value} stroke={t.emphasis ? c.targetStrong : c.target} strokeDasharray={t.emphasis ? "4 4" : "2 5"} label={{ value: `${t.label} ${inrc(t.value)}`, position: "insideTopLeft", fill: t.emphasis ? c.targetStrong : c.axis, fontSize: 10.5 }} />
          ))}
          {nowLabel && <ReferenceLine x={nowLabel} stroke={c.info} strokeOpacity={0.55} label={{ value: "Now", position: "top", fill: c.info, fontSize: 10.5 }} />}
          {deadlineLabel && <ReferenceLine x={deadlineLabel} stroke={c.warn} strokeOpacity={0.5} strokeDasharray="3 3" label={{ value: "9 Apr", position: "top", fill: c.warn, fontSize: 10.5 }} />}
          <Area type="stepAfter" dataKey="cleared" name="Cleared" stroke={c.good} strokeWidth={2} fill={`url(#clearedFill-${c.theme})`} isAnimationActive animationDuration={1000} dot={false} />
          <Area type="monotone" dataKey="forecast" name="Forecast" stroke={c.accent} strokeWidth={2} fill={`url(#forecastFill-${c.theme})`} isAnimationActive animationDuration={1000} dot={false} />
          <Line type="stepAfter" dataKey="committed" name="Committed" stroke={c.info} strokeWidth={1.5} strokeDasharray="5 4" isAnimationActive animationDuration={1000} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

type TP = { active?: boolean; payload?: { name: string; value: number; color: string; payload: RunwayPoint }[] };

function RunwayTooltip({ active, payload }: TP) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-line-2 bg-tooltip px-3 py-2 shadow-[var(--shadow-pop)]">
      <div className="mb-1 text-[11.5px] font-medium text-ink-3">{fmtDay(p.date)}{p.isNow ? " · now" : ""}</div>
      {payload
        .filter((x) => x.value !== undefined && x.value !== null)
        .map((x) => (
          <div key={x.name} className="flex items-center justify-between gap-6 text-[12px]">
            <span className="flex items-center gap-1.5 text-ink-2">
              <span className="size-2 rounded-full" style={{ background: x.color }} />
              {x.name}
            </span>
            <span className="num font-medium text-ink">{inrc(x.value)}</span>
          </div>
        ))}
    </div>
  );
}
