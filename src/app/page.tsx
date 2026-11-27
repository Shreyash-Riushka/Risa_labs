"use client";
import Link from "next/link";
import { useMemo } from "react";
import { motion } from "motion/react";
import { ArrowRight, Banknote, CalendarClock, FileCheck2, Gauge, Handshake, History, LineChart, ListTodo, Route, TriangleAlert } from "lucide-react";
import { useModel, useTeam } from "@/lib/hooks";
import { useStore } from "@/lib/store/store";
import { inr, inrc, pct } from "@/lib/format";
import { addDays, fmtDay, fmtLong, fmtRelative, isBefore, toMs } from "@/lib/time";
import { CASE_SHORT, DECISION } from "@/lib/labels";
import { STAGE_LABEL } from "@/lib/engine/funnel";
import { useChartColors } from "@/lib/theme";
import { Avatar, Badge, Bar, Button, Card, CardHeader, Stat, cn } from "@/components/ui/primitives";
import { CashRunway } from "@/components/charts/CashRunway";
import { TargetTrack } from "@/components/charts/TargetTrack";
import { FunnelBars } from "@/components/charts/FunnelBars";
import { AlertRow } from "@/components/domain/AlertRow";
import { SlotDecisionCard } from "@/components/domain/SlotDecision";
import { RefChip } from "@/components/domain/RefChip";

const stagger = (i: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.42, delay: 0.04 * i, ease: [0.2, 0.8, 0.2, 1] as const } });

export default function CommandCenter() {
  const m = useModel();
  const db = useStore((s) => s.db);
  const openDeal = useStore((s) => s.openDeal);
  const team = useTeam();
  const c = useChartColors();
  const f = m.forecast;
  const focus = db.settings.focusTarget;
  const focusTarget = f.targets.find((t) => t.id === focus)!;
  const nowLabel = m.runway.find((p) => p.isNow)?.label;
  const deadlineLabel = m.runway.find((p) => p.date.startsWith("2027-04-09"))?.label;
  const highAlerts = m.alerts.filter((a) => a.severity === "high" || a.severity === "critical").length;

  const weeklyCash = m.trend.map((w) => w.cashInr);
  const weeklySigned = m.trend.map((w) => w.counts.signed);
  const lastWeekCash = weeklyCash.length > 1 ? weeklyCash[weeklyCash.length - 1] - weeklyCash[weeklyCash.length - 2] : 0;
  const lastWeekSigned = weeklySigned.length > 1 ? weeklySigned[weeklySigned.length - 1] - weeklySigned[weeklySigned.length - 2] : 0;
  const futureForecast = m.runway.filter((p) => p.forecast !== undefined).map((p) => p.forecast!);
  const futureCommitted = m.runway.filter((p) => p.committed !== undefined).map((p) => p.committed!);
  const openTasks = db.tasks.filter((t) => t.status === "open" || t.status === "in_progress");
  const overdueTasks = openTasks.filter((t) => isBefore(t.dueAt, db.settings.now));

  const upcoming = useMemo(
    () =>
      m.invoices
        .filter((i) => i.status !== "void" && i.outstandingInr > 0 && toMs(i.dueAt) <= toMs(addDays(db.settings.now, 14)))
        .sort((a, b) => toMs(a.dueAt) - toMs(b.dueAt))
        .slice(0, 7),
    [m.invoices, db.settings.now],
  );

  return (
    <div className="space-y-5">
      {/* Status strip */}
      <motion.div {...stagger(0)} className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-[12.5px] shadow-[var(--shadow-card)]">
        <span className="flex items-center gap-2 text-ink-2">
          <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-good/60" /><span className="relative size-2 rounded-full bg-good" /></span>
          Live as of <span className="font-medium text-ink">{fmtLong(db.settings.now)}</span>
        </span>
        <span className="text-ink-3">Evidence supports <span className="font-medium text-ink">{CASE_SHORT[m.gates.supported]}</span></span>
        <Link href="/insights" className="flex items-center gap-1.5 text-ink-3 transition-colors hover:text-ink">
          <TriangleAlert className="size-3.5 text-bad" /> <span className="font-medium text-ink">{highAlerts}</span> high-priority alerts
        </Link>
        <Link href="/tasks" className="flex items-center gap-1.5 text-ink-3 transition-colors hover:text-ink">
          <ListTodo className="size-3.5" /> <span className="font-medium text-ink">{openTasks.length}</span> open tasks{overdueTasks.length ? <span className="text-warn">· {overdueTasks.length} overdue</span> : null}
        </Link>
        <span className="ml-auto hidden text-ink-3 xl:inline">Focus target · <span className="font-medium text-ink">{CASE_SHORT[focus]} {inrc(focusTarget.preOpeningInr)}</span></span>
      </motion.div>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div {...stagger(1)}>
          <Stat
            label="Cleared before cutoff"
            icon={<Banknote />}
            tone="good"
            value={f.clearedInr}
            format={inr}
            spark={weeklyCash}
            sparkColor={c.good}
            delta={lastWeekCash ? { text: `+${inrc(lastWeekCash)} this wk`, tone: "good" } : undefined}
            hint="Bank credits with a transaction ID, deduplicated, credited strictly before 17 Apr 2027 09:30 IST. This is the KPI."
            sub={<>{pct(f.clearedInr / focusTarget.preOpeningInr)} of {CASE_SHORT[focus].toLowerCase()} · {m.kpis.receiptsCounted} credits{m.kpis.duplicates.count ? ` · ${m.kpis.duplicates.count} duplicate ignored` : ""}</>}
          />
        </motion.div>
        <motion.div {...stagger(2)}>
          <Stat
            label="Committed"
            icon={<FileCheck2 />}
            tone="info"
            value={f.committedInr}
            format={inr}
            spark={futureCommitted.length > 1 ? futureCommitted : undefined}
            sparkColor={c.info}
            hint="Cleared plus unpaid invoices on signed deals that fall due before the cutoff. Not cash until it clears."
            sub={<>Signed invoices due before cutoff · <span className="text-bad">{inrc(m.kpis.scheduledAfterCutoffInr)} due after</span></>}
          />
        </motion.div>
        <motion.div {...stagger(3)}>
          <Stat
            label="Forecast at cutoff"
            icon={<LineChart />}
            tone="accent"
            value={Math.round(f.forecastInr / 1000) * 1000}
            format={inr}
            spark={futureForecast.length > 1 ? futureForecast : undefined}
            sparkColor={c.accent}
            delta={focusTarget.gapInr > 0 ? { text: `${inrc(focusTarget.gapInr)} short`, tone: "warn" } : { text: `${inrc(-focusTarget.gapInr)} ahead`, tone: "good" }}
            hint="Cleared + signed outstanding × collection probability + open-deal schedule before cutoff × win probability × collection probability. Probabilities are editable assumptions."
            sub={<>Probability-weighted · best case {inrc(f.bestCaseInr)}</>}
          />
        </motion.div>
        <motion.div {...stagger(4)}>
          <Stat
            label="Signed value"
            icon={<Handshake />}
            tone="neutral"
            value={m.kpis.signedValueInr}
            format={inr}
            spark={weeklySigned}
            sparkColor={c.ink2}
            delta={lastWeekSigned ? { text: `+${lastWeekSigned} deal${lastWeekSigned > 1 ? "s" : ""} this wk`, tone: "neutral" } : undefined}
            hint="Contracted cash value of signed deals. Signed value is not cash until it clears."
            sub={<>{m.kpis.signedCount} deals · in-kind {inrc(m.kpis.inKindSignedInr)} tracked separately</>}
          />
        </motion.div>
      </div>

      {/* Path to target */}
      <motion.div {...stagger(5)}>
        <Card>
          <CardHeader
            icon={<Route />}
            tone="accent"
            title="Path to target"
            description="Cleared → committed → forecast, against the four planning cases from Step 4."
            actions={
              <Link href="/bets">
                <Button size="sm" variant="ghost" icon={<ArrowRight className="size-3.5" />}>Gates</Button>
              </Link>
            }
          />
          <div className="px-6">
            <TargetTrack
              cleared={f.clearedInr}
              committed={f.committedInr}
              forecast={f.forecastInr}
              best={f.bestCaseInr}
              focus={focus}
              supported={m.gates.supported}
              targets={f.targets.map((t) => ({ id: t.id, label: CASE_SHORT[t.id], value: t.preOpeningInr }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-[12px]">
            <Legend color="bg-good" label="Cleared" value={f.clearedInr} />
            <Legend color="bg-info/60" label="Committed" value={f.committedInr} />
            <Legend color="bg-accent" label="Forecast" value={f.forecastInr} />
            <Legend color="bg-accent/25" label="Best case" value={f.bestCaseInr} />
            {m.gates.nextGap.length > 0 && (
              <span className="ml-auto text-ink-3">
                Next gate needs: <span className="text-ink-2">{m.gates.nextGap.slice(0, 2).join(" · ")}</span>
                {m.gates.nextGap.length > 2 ? ` · +${m.gates.nextGap.length - 2} more` : ""}
              </span>
            )}
          </div>
        </Card>
      </motion.div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <motion.div {...stagger(6)}>
          <Card className="h-full">
            <CardHeader
              icon={<Gauge />}
              title="Cash runway to 17 Apr, 09:30"
              description="Actual credits to today, then committed and forecast collections by due date."
              actions={
                <div className="hidden items-center gap-3 text-[11.5px] text-ink-3 sm:flex">
                  <Key color={c.good} label="Cleared" />
                  <Key color={c.info} label="Committed" dashed />
                  <Key color={c.accent} label="Forecast" />
                </div>
              }
            />
            <div className="px-2 pb-3">
              <CashRunway
                data={m.runway}
                nowLabel={nowLabel}
                deadlineLabel={deadlineLabel}
                targets={[
                  { label: "Operating", value: 944_000, emphasis: focus === "operating" },
                  { label: "Intermediate", value: 1_333_000, emphasis: focus === "intermediate" },
                  { label: "Stretch", value: 2_019_000, emphasis: focus === "stretch" },
                ]}
              />
            </div>
          </Card>
        </motion.div>

        <motion.div {...stagger(7)}>
          <Card className="flex h-full flex-col">
            <CardHeader
              icon={<TriangleAlert />}
              tone="bad"
              title="Needs attention"
              description={`${highAlerts} high-severity · ranked by severity and cash at stake`}
              actions={
                <Link href="/insights">
                  <Button size="sm" variant="ghost" icon={<ArrowRight className="size-3.5" />}>All {m.alerts.length}</Button>
                </Link>
              }
            />
            <div className="flex-1">
              {m.alerts.slice(0, 5).map((a, i) => (
                <AlertRow key={a.id} alert={a} compact index={i} />
              ))}
            </div>
          </Card>
        </motion.div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <motion.div {...stagger(8)}>
          <SlotDecisionCard slot="founder" />
        </motion.div>
        <motion.div {...stagger(9)}>
          <Card className="h-full">
            <CardHeader
              icon={<Route />}
              title={`Funnel vs ${CASE_SHORT[focus].toLowerCase()} plan`}
              description="All lanes. The amber tick is plan-to-date; the dashed outline is the full plan."
              actions={
                <Link href="/pipeline">
                  <Button size="sm" variant="ghost" icon={<ArrowRight className="size-3.5" />}>Pipeline</Button>
                </Link>
              }
            />
            <div className="px-4 pb-5">
              <FunnelBars
                rows={[
                  ...(["approached", "positives", "meetings", "proposals", "signed"] as const).map((k) => ({ key: k, label: STAGE_LABEL[k], actual: m.funnel.actual[k], planToDate: m.funnel.planToDate[k], plan: m.funnel.plan[k] })),
                  { key: "cash", label: "Cleared cash", actual: m.funnel.actual.cash, planToDate: m.funnel.planToDate.cash, plan: m.funnel.plan.cash, isMoney: true },
                ]}
              />
            </div>
          </Card>
        </motion.div>
      </div>

      {/* Bets */}
      <motion.div {...stagger(10)}>
        <Card className="overflow-hidden">
          <CardHeader
            icon={<Gauge />}
            title="Five bets · live decisions"
            description="Slide 3 decision rules evaluated at each checkpoint; expected cash uses the Step 5 attribution rules."
            actions={
              <Link href="/bets">
                <Button size="sm" variant="ghost" icon={<ArrowRight className="size-3.5" />}>Details</Button>
              </Link>
            }
          />
          <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
            {m.bets.map((b) => {
              const d = DECISION[b.decision];
              return (
                <Link key={b.campaign.id} href={`/bets?focus=${b.campaign.id}`} className="group bg-panel px-4 py-3.5 transition-colors hover:bg-panel-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Bet {b.campaign.betRank}</span>
                    <Badge tone={d.tone} dot>{b.decisionLabel}</Badge>
                  </div>
                  <div className="mt-1.5 line-clamp-2 min-h-[36px] text-[13px] font-medium leading-snug text-ink">{b.campaign.shortName.replace(/^Bet \d · /, "")}</div>
                  <div className="mt-2.5 flex items-baseline justify-between text-[12px]">
                    <span className="num font-medium text-ink">{inrc(b.expectedInr)}</span>
                    <span className="text-ink-3">plan {inrc(b.planCashInr)}</span>
                  </div>
                  <Bar className="mt-1.5" value={b.expectedInr} max={Math.max(b.planCashInr, b.expectedInr, 1)} tone={b.expectedInr >= b.planCashInr ? "good" : b.decision === "stop" ? "bad" : "accent"} />
                </Link>
              );
            })}
          </div>
        </Card>
      </motion.div>

      <div className="grid gap-5 xl:grid-cols-2">
        <motion.div {...stagger(11)}>
          <Card className="h-full">
            <CardHeader icon={<CalendarClock />} title="Collections due in the next 14 days" description="Outstanding amounts on issued invoices, earliest first." actions={<Link href="/collections"><Button size="sm" variant="ghost" icon={<ArrowRight className="size-3.5" />}>Collections</Button></Link>} />
            <div className="pb-2">
              {upcoming.length === 0 && <div className="px-4 pb-3 text-[12.5px] text-ink-3">Nothing due in the next two weeks.</div>}
              {upcoming.map((i) => (
                <div key={i.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5 text-[12.5px] transition-colors hover:bg-hover">
                  <div className={cn("w-20 shrink-0 text-[11.5px] font-medium", i.overdueDays > 0 ? "text-bad" : "text-ink-3")}>{i.overdueDays > 0 ? `${i.overdueDays}d overdue` : fmtRelative(i.dueAt, db.settings.now)}</div>
                  <Avatar name={team.name(i.ownerId)} size="xs" />
                  <button onClick={() => openDeal(i.dealId)} className="min-w-0 flex-1 truncate text-left font-medium text-ink hover:underline hover:decoration-line-3 hover:underline-offset-2">{i.accountName}</button>
                  <span className="hidden capitalize text-ink-3 sm:inline">{i.tranche}</span>
                  <RefChip id={i.id} />
                  <span className={cn("num w-20 text-right font-medium", i.payState === "partial" ? "text-warn" : "text-ink")}>{inr(i.outstandingInr)}</span>
                </div>
              ))}
            </div>
          </Card>
        </motion.div>
        <motion.div {...stagger(12)}>
          <Card className="h-full">
            <CardHeader icon={<History />} title="Recent activity" description="Every edit is logged with the simulated time and who made it." />
            <div className="max-h-[316px] overflow-y-auto pb-2">
              {db.activity.slice(0, 14).map((e) => (
                <div key={e.id} className="flex items-start gap-3 border-t border-line px-4 py-2.5 text-[12.5px]">
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", e.actor === "copilot" ? "bg-accent" : e.actor === "user" ? "bg-info" : "bg-ink-3/60")} />
                  <div className="min-w-0 flex-1 text-ink-2">{e.summary}</div>
                  <div className="shrink-0 text-right text-[11px] text-ink-3">
                    <div>{fmtDay(e.at)}</div>
                    <div className={cn(e.actor === "copilot" ? "text-accent-ink" : e.actor === "user" ? "text-info" : "")}>{e.actor === "seed" ? "recorded" : e.actor}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </motion.div>
      </div>
      <p className="px-1 text-[11.5px] leading-relaxed text-ink-3">
        2027 pipeline, invoices and receipts are simulated demo records as of the simulation clock. Real company names come from the Step 2 research shortlist; no company has agreed to anything. Cash recognition follows the Step 1 charter.
      </p>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="flex items-center gap-1.5 text-ink-3">
      <span className={cn("h-2 w-3 rounded-sm", color)} />
      {label} <span className="num font-medium text-ink-2">{inrc(value)}</span>
    </span>
  );
}

function Key({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-0.5 w-3.5 rounded-full" style={{ background: dashed ? `repeating-linear-gradient(90deg, ${color} 0 3px, transparent 3px 5px)` : color }} />
      {label}
    </span>
  );
}
