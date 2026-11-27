"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Activity, CalendarRange, FlaskConical, MessageSquareText, RotateCcw, SlidersHorizontal, Tags, TriangleAlert } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useAccountName } from "@/lib/hooks";
import { inr, inrc, deltaInr } from "@/lib/format";
import { parseLocalInput, toDateInput } from "@/lib/time";
import { runScenario, isOpenStage, type ScenarioChange } from "@/lib/engine/forecast";
import { STAGES, STAGE_LABEL } from "@/lib/engine/funnel";
import { CASE_SHORT } from "@/lib/labels";
import type { AlertCategory } from "@/lib/engine/alerts";
import { Badge, Button, Card, CardHeader, Input, Segmented, Select, cn } from "@/components/ui/primitives";
import { AlertRow } from "@/components/domain/AlertRow";
import { SlotDecisionCard } from "@/components/domain/SlotDecision";
import { Tornado } from "@/components/charts/Tornado";

type Cat = "all" | AlertCategory;

export default function InsightsPage() {
  const m = useModel();
  const [cat, setCat] = useState<Cat>("all");
  const alerts = m.alerts.filter((a) => cat === "all" || a.category === cat);
  const cats: Cat[] = ["all", "collections", "pipeline", "bets", "inventory", "capacity", "data"];
  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card data-tour="diagnosis" className="flex flex-col overflow-hidden">
          <CardHeader icon={<TriangleAlert />} tone="bad" title="Diagnosis" description="Every alert is computed from records, carries its evidence IDs and a recommended next action." />
          <div className="border-t border-line px-4 py-2.5">
            <Segmented<Cat> value={cat} onChange={setCat} size="xs" options={cats.map((c) => ({ value: c, label: <span className="capitalize">{c} <span className="num text-ink-3">{c === "all" ? m.alerts.length : m.alerts.filter((a) => a.category === c).length}</span></span> }))} />
          </div>
          {/* The list fills the card's height (set by the column beside it) and scrolls inside,
              so the page stays compact with no empty space. Inline styles keep it independent of
              newly compiled utility classes. */}
          <div className="border-t border-line" style={{ position: "relative", flex: "1 1 auto", minHeight: 440 }}>
            <div style={{ position: "absolute", inset: 0, overflowY: "auto", overscrollBehavior: "contain" }}>
              {alerts.map((a, i) => <AlertRow key={a.id} alert={a} index={i} />)}
              {alerts.length === 0 && <div className="px-4 py-10 text-center text-[12.5px] text-ink-3">Nothing flagged in this category.</div>}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-line bg-panel-2/60 px-4 py-2 text-[11.5px] text-ink-3">
            <span>
              {alerts.length} {alerts.length === 1 ? "item" : "items"} · ranked by severity and cash at stake
            </span>
            {alerts.length > 4 && <span>Scroll for more</span>}
          </div>
        </Card>
        <div className="space-y-5">
          <SlotDecisionCard slot="founder" />
          <Card data-tour="sensitivity">
            <CardHeader icon={<SlidersHorizontal />} title="Sensitivity of the forecast" description="How far the cutoff forecast moves when one assumption changes." />
            <div className="px-4 pb-4"><Tornado items={m.sensitivities} /></div>
          </Card>
          {m.conflicts.length > 0 && (
            <Card>
              <CardHeader icon={<Tags />} tone="warn" title="Category conflicts" description="Exclusivity requests that block other deals in the same category." />
              <div className="space-y-2 px-4 pb-4 text-[12.5px] text-ink-2">
                {m.conflicts.map((c) => (
                  <div key={c.exclusiveDeal.id} className="rounded-lg border border-line bg-inset px-3 py-2">
                    <span className="font-medium text-ink">{c.category}</span>: {c.exclusiveDeal.id} wants exclusivity; {c.others.map((o) => o.id).join(", ")} affected.
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      <ScenarioLab />
      <WhatChanged />
    </div>
  );
}

function ScenarioLab() {
  const db = useStore((s) => s.db);
  const openCopilot = useStore((s) => s.openCopilot);
  const names = useAccountName();
  const [close, setClose] = useState(1);
  const [size, setSize] = useState(1);
  const [delay, setDelay] = useState(0);
  const [collect, setCollect] = useState(1);
  const [changes, setChanges] = useState<ScenarioChange[]>([]);
  const [kind, setKind] = useState<"move_due" | "drop_deal" | "award_slot">("move_due");
  const [deal, setDeal] = useState("D09");
  const [label, setLabel] = useState<"deposit" | "balance" | "full">("balance");
  const [date, setDate] = useState("2027-04-08");

  const res = useMemo(() => runScenario(db, { changes, closeRateMultiplier: close, dealSizeMultiplier: size, delayedShare: delay, collectMultiplier: collect }), [db, changes, close, size, delay, collect]);
  const liveDeals = db.deals.filter((d) => d.stage !== "lost");
  const dealObj = db.deals.find((d) => d.id === deal);

  const add = () => {
    if (!dealObj) return;
    if (kind === "move_due") {
      const v = parseLocalInput(`${date}T17:00`);
      if (v) setChanges((c) => [...c, { type: "move_due", dealId: deal, label, newDueAt: v }]);
    } else if (kind === "drop_deal") setChanges((c) => [...c, { type: "drop_deal", dealId: deal }]);
    else if (dealObj.slotId) setChanges((c) => [...c, { type: "award_slot", slotId: dealObj.slotId!, dealId: deal }]);
  };
  const reset = () => {
    setClose(1);
    setSize(1);
    setDelay(0);
    setCollect(1);
    setChanges([]);
  };
  const describe = (c: ScenarioChange) => (c.type === "move_due" ? `Move ${names.deal(c.dealId)} ${c.label} to ${c.newDueAt.slice(0, 10)}` : c.type === "drop_deal" ? `Drop ${names.deal(c.dealId)}` : c.type === "award_slot" ? `Award ${c.slotId} slot to ${names.deal(c.dealId)}` : c.type);

  return (
    <Card data-tour="scenario">
      <CardHeader
        icon={<FlaskConical />}
        tone="accent"
        title="Scenario lab"
        description="What-if on a copy of the data — nothing is saved. Uses the same forecast engine as the dashboard and the copilot."
        actions={
          <>
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={reset}>Reset</Button>
            <Button size="sm" variant="secondary" icon={<MessageSquareText className="size-3.5" />} onClick={() => openCopilot(`Run and explain this scenario: close-rate ×${close}, open deal size ×${size}, ${Math.round(delay * 100)}% of unwritten balances slip, collection ×${collect}${changes.length ? `, plus: ${changes.map(describe).join("; ")}` : ""}. What should we do about it?`)}>
              Explain with Copilot
            </Button>
          </>
        }
      />
      <div className="grid gap-px border-t border-line bg-line lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-4 bg-panel px-4 py-4">
          <Slider label="Close-rate multiplier" value={close} min={0.5} max={1.5} step={0.05} onChange={setClose} fmt={(v) => `×${v.toFixed(2)}`} />
          <Slider label="Open deal size" value={size} min={0.7} max={1.3} step={0.05} onChange={setSize} fmt={(v) => `×${v.toFixed(2)}`} />
          <Slider label="Unwritten balances slipping past cutoff" value={delay} min={0} max={0.6} step={0.05} onChange={setDelay} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Collection probability" value={collect} min={0.6} max={1.1} step={0.05} onChange={setCollect} fmt={(v) => `×${v.toFixed(2)}`} />
          <div className="rounded-lg border border-line bg-inset p-3">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Deal-level change</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-[130px_minmax(0,1fr)]">
              <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-7 text-[12px]">
                <option value="move_due">Move a date</option>
                <option value="drop_deal">Drop a deal</option>
                <option value="award_slot">Award a slot</option>
              </Select>
              <Select value={deal} onChange={(e) => setDeal(e.target.value)} className="h-7 text-[12px]">
                {liveDeals.filter((d) => (kind === "award_slot" ? d.slotId && isOpenStage(d.stage) : true)).map((d) => <option key={d.id} value={d.id}>{names.deal(d.id)} · {d.id}</option>)}
              </Select>
              {kind === "move_due" && (
                <>
                  <Select value={label} onChange={(e) => setLabel(e.target.value as typeof label)} className="h-7 text-[12px]">
                    {(dealObj?.schedule ?? []).map((s) => <option key={s.label} value={s.label}>{s.label}</option>)}
                  </Select>
                  <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-7 text-[12px]" />
                </>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11.5px] text-ink-3">{dealObj && kind === "move_due" ? `Currently due ${toDateInput(dealObj.schedule.find((s) => s.label === label)?.dueAt)}` : ""}</span>
              <Button size="xs" variant="secondary" onClick={add}>Add change</Button>
            </div>
            {changes.length > 0 && (
              <div className="mt-2 space-y-1">
                {changes.map((c, i) => (
                  <div key={i} className="flex items-center justify-between rounded-md bg-panel px-2 py-1 text-[12px] text-ink-2">
                    <span>{describe(c)}</span>
                    <button className="text-ink-3 hover:text-bad" onClick={() => setChanges((all) => all.filter((_, j) => j !== i))} aria-label="Remove change">×</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="bg-panel px-4 py-4">
          <div className="grid grid-cols-3 gap-3">
            <Result label="Forecast now" value={inr(res.base.forecastInr)} />
            <Result label="Scenario" value={inr(res.after.forecastInr)} strong />
            <Result label="Change" value={deltaInr(res.deltaInr)} tone={res.deltaInr > 0 ? "good" : res.deltaInr < 0 ? "bad" : undefined} />
          </div>
          <div className="mt-4 space-y-1.5">
            {res.after.targets.map((t) => (
              <div key={t.id} className="flex items-center justify-between text-[12.5px]">
                <span className="text-ink-2">{CASE_SHORT[t.id]} <span className="text-ink-3">{inrc(t.preOpeningInr)}</span></span>
                <span className={cn("num font-medium", t.gapInr > 0 ? "text-warn" : "text-good")}>{t.gapInr > 0 ? `${inrc(t.gapInr)} short` : `${inrc(-t.gapInr)} ahead`}</span>
              </div>
            ))}
          </div>
          {res.changedDeals.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Biggest movers</div>
              {res.changedDeals.slice(0, 6).map((d) => (
                <motion.div key={d.dealId} layout className="mt-1.5 flex items-center justify-between text-[12.5px]">
                  <span className="text-ink-2">{d.accountName} <span className="text-ink-3">{d.dealId}</span></span>
                  <span className={cn("num", d.deltaInr > 0 ? "text-good" : "text-bad")}>{deltaInr(d.deltaInr)}</span>
                </motion.div>
              ))}
            </div>
          )}
          {res.problems.length > 0 && <div className="mt-3 text-[12px] text-bad">{res.problems.join(" · ")}</div>}
        </div>
      </div>
    </Card>
  );
}

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <label className="block">
      <div className="flex items-center justify-between text-[12.5px]">
        <span className="text-ink-2">{label}</span>
        <span className="num font-medium text-ink">{fmt(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full cursor-pointer accent-[var(--accent)]" />
    </label>
  );
}

function Result({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "good" | "bad" }) {
  return (
    <div className={cn("rounded-xl border px-3 py-2.5", strong ? "border-accent/30 bg-accent-soft" : "border-line bg-inset")}>
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className={cn("num mt-0.5 text-[16px] font-semibold", tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "text-ink")}>{value}</div>
    </div>
  );
}

function WhatChanged() {
  const m = useModel();
  const weeks = m.trend;
  const maxCash = Math.max(1, ...weeks.map((w) => w.cashInr));
  return (
    <Card data-tour="what-changed" className="overflow-hidden">
      <CardHeader icon={<CalendarRange />} title="What changed, week by week" description="Cumulative funnel and cleared cash at each week's end, with the week's change. The last row is the current partial week." />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-[12.5px]">
          <thead>
            <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
              <th className="px-4 py-2 font-medium">Week</th>
              {STAGES.map((s) => <th key={s} className="px-3 py-2 text-right font-medium">{STAGE_LABEL[s]}</th>)}
              <th className="px-4 py-2 font-medium">Cleared cash</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => {
              const prev = weeks[i - 1];
              return (
                <tr key={w.weekStart} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5 text-ink-2">{w.label}</td>
                  {STAGES.map((s) => {
                    const dlt = prev ? w.counts[s] - prev.counts[s] : w.counts[s];
                    return (
                      <td key={s} className="px-3 py-2.5 text-right">
                        <span className="num text-ink">{w.counts[s]}</span>
                        {dlt > 0 && <span className="num ml-1.5 text-[11px] text-good">+{dlt}</span>}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-track">
                        <motion.div className="h-full rounded-full bg-good" initial={{ width: 0 }} whileInView={{ width: `${(w.cashInr / maxCash) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.05 }} />
                      </div>
                      <span className="num text-ink">{inrc(w.cashInr)}</span>
                      {prev && w.cashInr - prev.cashInr > 0 && <Badge tone="good">+{inrc(w.cashInr - prev.cashInr)}</Badge>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
        <Activity className="size-3.5" />
        Ask the Copilot “what drove the change in cleared cash last week?” — it reads the same snapshots plus the activity log.
      </div>
    </Card>
  );
}
