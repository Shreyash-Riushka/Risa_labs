"use client";
import { useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BookOpenCheck, Building2, CalendarClock, ChartColumn, CircleHelp, Database, FileSpreadsheet, Lightbulb, Megaphone } from "lucide-react";
import { useHistorySnapshot } from "@/lib/hooks";
import { inr, inrc, pct } from "@/lib/format";
import { fmtDate, parseLocalInput, toDateInput } from "@/lib/time";
import { useChartColors } from "@/lib/theme";
import { ORIGINAL_XLSX_URL } from "@/lib/workbook/original";
import { Badge, Button, Card, CardHeader, Input, Skeleton, Stat, cn } from "@/components/ui/primitives";
import { FunnelChart } from "@/components/charts/FunnelChart";

export default function BenchmarkPage() {
  const [asOf, setAsOf] = useState<string | null>(null);
  const data = useHistorySnapshot(asOf);
  const c = useChartColors();
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  const { snap: s, history } = data;
  const hist = buckets(s.dealStats.values.map((v) => v.valueInr));

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg border border-line-2 bg-panel-2 text-ink-2"><FileSpreadsheet className="size-4" /></span>
          <div>
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
              {history.sourceName}
              {history.isOriginal ? <Badge tone="good">Original</Badge> : <Badge tone="warn">Modified upload</Badge>}
            </div>
            <div className="text-[11.5px] text-ink-3">{history.event.event_name} · opened {fmtDate(history.event.event_starts_at)} · synthetic · fingerprint {history.fingerprint}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[12.5px]">
          <span className="text-ink-3">Snapshot</span>
          <Button size="sm" variant={asOf ? "ghost" : "secondary"} onClick={() => setAsOf(null)}>At opening</Button>
          <Input type="date" className="h-7 w-[150px] text-[12px]" value={asOf ? toDateInput(asOf) : ""} min="2025-01-15" max="2025-04-20" onChange={(e) => setAsOf(e.target.value ? parseLocalInput(`${e.target.value}T23:59`) : null)} aria-label="Snapshot date" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <a href={ORIGINAL_XLSX_URL} download="Sponsor Dataset 2025 (original).xlsx"><Button size="sm" variant="secondary" icon={<Database className="size-3.5" />}>Download original</Button></a>
        </div>
        <div className="w-full text-[11.5px] text-ink-3">
          {s.strict ? "Records strictly before 12 Apr 2025 10:00 IST (opening)." : `Records up to the end of ${fmtDate(s.asOf)} IST.`} Latest version per entity; exact import retries removed: {history.importNotes.filter((n) => n.includes("removed")).map((n) => n.split(":")[0] + " " + (n.match(/(\d+) exact/)?.[1] ?? "")).join(", ") || "none"}.
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Cash-type confirmed" icon={<ChartColumn />} tone="good" value={s.opportunities.confirmed.cashValueInr} format={inr} sub={<>{s.opportunities.confirmed.cash} deals · in-kind {inrc(s.opportunities.confirmed.inKindValueInr)} separate</>} />
        <Stat label="Median cash deal" icon={<Megaphone />} tone="accent" value={s.dealStats.medianInr ?? 0} format={inr} sub={<>IQR {inrc(s.dealStats.q1Inr ?? 0)}–{inrc(s.dealStats.q3Inr ?? 0)} · top 5 = {pct(s.dealStats.top5Share ?? 0)}</>} />
        <Stat label="Qualified brands" icon={<Building2 />} tone="info" value={s.qualification.qualifiedBrands} format={(n) => String(Math.round(n))} sub={<>Goal {s.targets.qualifiedGoal ?? "—"} ({s.targets.version ?? "no target"})</>} />
        <Stat label="Partnerships confirmed" icon={<BookOpenCheck />} tone="neutral" value={s.opportunities.confirmed.count} format={(n) => String(Math.round(n))} sub={<>Goal {s.targets.confirmedGoal ?? "—"} · {s.targets.confirmedGoal && s.opportunities.confirmed.count < s.targets.confirmedGoal ? `${s.targets.confirmedGoal - s.opportunities.confirmed.count} short` : "met"}</>} />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader icon={<ChartColumn />} title="2025 funnel" description="Distinct brands at each step (stable IDs, deduplicated)." />
          <div className="px-4 pb-5">
            <FunnelChart
              stages={[
                { key: "b", label: "Brands in extract", actual: s.totals.brands },
                { key: "c", label: "Reached by outreach", actual: s.reach.brandsContacted },
                { key: "r", label: "Replied", actual: s.replies.brandsReplied },
                { key: "m", label: "Meeting held", actual: s.meetings.brandsHeld },
                { key: "p", label: "Reached proposal", actual: s.opportunities.reachedProposal },
                { key: "k", label: "Confirmed", actual: s.opportunities.confirmed.count },
              ]}
            />
            <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
              {s.reach.outreachAttempts} outreach attempts reached {s.reach.brandsContacted} brands; {s.reach.introductions} introductions and {s.reach.inboundForms} inbound forms. Qualified brands {s.qualification.qualifiedSameAsMeetingHeld ? "are exactly" : "differ from"} the brands that held a meeting. Open at opening: {s.opportunities.openCash.negotiating.n} cash negotiations ({inrc(s.opportunities.openCash.negotiating.valueInr)}) and {s.opportunities.openCash.proposal_sent.n} cash proposals ({inrc(s.opportunities.openCash.proposal_sent.valueInr)}).
            </p>
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader icon={<ChartColumn />} title="Deal-size distribution" description="Confirmed cash-type deals, by size band." />
          <div className="px-2" style={{ flex: "1 1 auto", minHeight: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hist} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.grid }} tick={{ fill: c.axis, fontSize: 11 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} tick={{ fill: c.axis, fontSize: 11 }} />
                <Tooltip cursor={{ fill: c.grid, opacity: 0.4 }} content={({ active, payload }) => (active && payload?.length ? <div className="rounded-lg border border-line-2 bg-tooltip px-2.5 py-1.5 text-[12px] text-ink shadow-[var(--shadow-pop)]">{payload[0].payload.label}: <b>{payload[0].value}</b> deals</div> : null)} />
                <RBar dataKey="n" radius={[5, 5, 0, 0]} animationDuration={900}>
                  {hist.map((h, i) => <Cell key={i} fill={h.median ? c.accent : c.info} fillOpacity={h.median ? 0.95 : 0.6} />)}
                </RBar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-4 gap-px border-t border-line bg-line text-center text-[12px]">
            {[["Mean", s.dealStats.meanInr], ["Median", s.dealStats.medianInr], ["Min", s.dealStats.minInr], ["Max", s.dealStats.maxInr]].map(([l, v]) => (
              <div key={l as string} className="bg-panel py-2.5"><div className="text-ink-3">{l}</div><div className="num font-semibold text-ink">{inrc((v as number) ?? 0)}</div></div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader icon={<Megaphone />} title="Results by acquisition channel" description="Originating campaign at opportunity creation. Warm, referral and inbound routes converted almost every cash proposal; direct routes converted none." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[12.5px]">
            <thead>
              <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
                {["Campaign", "Route", "Outreach", "Brands touched", "Replied", "Positive", "Meetings", "Qualified", "Cash proposals", "Confirmed", "Win rate", "Confirmed value"].map((h, i) => (
                  <th key={h} className={cn("px-3 py-2 font-medium", i >= 2 && "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...s.byCampaign].sort((a, b) => b.confirmedCashInr - a.confirmedCashInr).map((r) => (
                <tr key={r.sponsor_campaign_id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2.5 font-medium text-ink">{r.campaign_name}</td>
                  <td className="px-3 py-2.5"><Badge tone={r.route === "direct" ? "neutral" : "good"}>{r.route}</Badge></td>
                  {[r.outreachSent, r.brandsTouched, r.brandsReplied, r.brandsPositive, r.brandsMeetingHeld, r.qualifiedBrands, r.cashProposals, r.cashConfirmed].map((v, i) => <td key={i} className="num px-3 py-2.5 text-right text-ink-2">{v}</td>)}
                  <td className={cn("num px-3 py-2.5 text-right font-medium", (r.proposalWinRate ?? 0) > 0.5 ? "text-good" : "text-bad")}>{r.proposalWinRate === null ? "—" : pct(r.proposalWinRate)}</td>
                  <td className="num px-3 py-2.5 text-right font-medium text-ink">{inr(r.confirmedCashInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="flex flex-col">
          <CardHeader icon={<Building2 />} title="By industry" description="Brands in the extract vs confirmed cash." />
          {/* Rows share the card's full height so it lines up with the cards beside it. */}
          <div style={{ flex: "1 1 auto" }}>
          <table className="w-full text-[12.5px]" style={{ height: "100%" }}>
            <tbody>
              {s.byIndustry.map((r) => (
                <tr key={r.industry} className="border-t border-line">
                  <td className="px-4 py-2 text-ink-2">{r.industry}</td>
                  <td className="num px-2 py-2 text-right text-ink-3">{r.brands} {r.brands === 1 ? "brand" : "brands"}</td>
                  <td className="num px-2 py-2 text-right text-ink-2">{r.cashConfirmed}</td>
                  <td className="num px-4 py-2 text-right font-medium text-ink">{inrc(r.confirmedCashInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <IndustrySummary rows={s.byIndustry} />
        </Card>
        <Card>
          <CardHeader icon={<CalendarClock />} title="Confirmation timing" description="Winning cash deals only; procurement and remittance time are not in the data." />
          <div className="space-y-2 px-4 pb-4 text-[12.5px]">
            <Row k="Median first stage → confirmed" v={`${s.timing.medianFirstToConfirmDays ?? "—"} days`} />
            <Row k="Median proposal → confirmed" v={`${s.timing.medianProposalToConfirmDays ?? "—"} days`} />
            {Object.entries(s.timing.confirmationsByMonth).map(([mth, n]) => <Row key={mth} k={`Confirmed in ${new Date(`${mth}-01`).toLocaleString("en-IN", { month: "long" })}`} v={`${n} ${n === 1 ? "deal" : "deals"}`} />)}
            {(["14", "21", "30"] as const).map((d) => <Row key={d} k={`Confirmed ≥${d} days before opening`} v={`${s.timing.confirmedAtLeastDaysBefore[d].n} · ${inrc(s.timing.confirmedAtLeastDaysBefore[d].valueInr)}`} />)}
            <div className="mt-2 rounded-lg border border-line bg-inset px-3 py-2 text-[12px] leading-relaxed text-ink-2">
              Stress test: at 60% due 7 days and 40% due 21 days after confirmation, <b className="num text-ink">{inrc(s.timing.dueByOpeningAt6040Inr)}</b> would have been due by opening — a model, not an observed receipt.
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader icon={<CircleHelp />} tone="warn" title="What this data can't tell us" description="The copilot says so when asked." />
          <ul className="space-y-2 px-4 pb-4 text-[12.5px] leading-relaxed text-ink-2">
            {s.dataGaps.map((g) => <li key={g} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-warn" />{g}</li>)}
          </ul>
          <div className="border-t border-line px-4 py-3">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3"><Lightbulb className="size-3.5" />Applied to 2027</div>
            <ul className="mt-2 space-y-1 text-[12px] leading-snug text-ink-2">
              <li>Warm routes first; cold kept selective (1% assumption, tested in batches).</li>
              <li>Median ₹95k anchors the ₹80k–₹125k rate card.</li>
              <li>15 of 20 deals confirmed ≥21 days out → 21-day payment buffer before the cutoff.</li>
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between border-b border-line pb-1.5 last:border-0">
      <span className="text-ink-3">{k}</span>
      <span className="num font-medium text-ink">{v}</span>
    </div>
  );
}

function buckets(values: number[]) {
  const edges = [50_000, 75_000, 100_000, 125_000, 150_000, 175_000, 200_001];
  const labels = ["50–75k", "75–100k", "100–125k", "125–150k", "150–175k", "175–200k"];
  const sorted = [...values].sort((a, b) => a - b);
  const med = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 0;
  return labels.map((label, i) => ({ label, n: values.filter((v) => v >= edges[i] && v < edges[i + 1]).length, median: med >= edges[i] && med < edges[i + 1] }));
}

/** How concentrated confirmed cash was across industries. */
function IndustrySummary({ rows }: { rows: { industry: string; brands: number; cashConfirmed: number; confirmedCashInr: number }[] }) {
  const total = rows.reduce((a, r) => a + r.confirmedCashInr, 0);
  const top = [...rows].sort((a, b) => b.confirmedCashInr - a.confirmedCashInr).slice(0, 3);
  const topShare = total ? top.reduce((a, r) => a + r.confirmedCashInr, 0) / total : 0;
  const brands = rows.reduce((a, r) => a + r.brands, 0);
  const deals = rows.reduce((a, r) => a + r.cashConfirmed, 0);
  return (
    <div className="border-t border-line bg-panel-2/60 px-4 py-3 text-[12px] leading-snug text-ink-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-ink-3">Total</span>
        <span className="num text-ink">
          {brands} brands · {deals} cash deals · <b className="font-semibold">{inrc(total)}</b>
        </span>
      </div>
      {top.length > 0 && total > 0 && (
        <div className="mt-1.5">
          The top {top.length} industries ({top.map((r) => r.industry).join(", ")}) brought <b className="num font-semibold text-ink">{Math.round(topShare * 100)}%</b> of confirmed cash.
        </div>
      )}
    </div>
  );
}
