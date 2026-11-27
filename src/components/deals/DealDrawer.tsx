"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CircleCheck, ListPlus, MessageSquareText, Plus, ReceiptText, X } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useTeam } from "@/lib/hooks";
import { inr, inrc, pct } from "@/lib/format";
import { diffDays, fmtDay, fmtDayTime, isBefore, parseLocalInput, toDateInput } from "@/lib/time";
import { PACKAGES, SECTORS } from "@/lib/plan";
import { PAY_STATE, RISK, STAGE } from "@/lib/labels";
import type { DealStage } from "@/lib/types";
import { Sheet, SheetClose } from "@/components/ui/overlay";
import { Badge, Button, Field, Input, SectionLabel, Select, cn } from "@/components/ui/primitives";
import { ReceiptDialog } from "@/components/domain/ReceiptDialog";
import { TaskDialog } from "@/components/domain/TaskDialog";

export function DealDrawer() {
  const id = useStore((s) => s.dealDrawer);
  const openDeal = useStore((s) => s.openDeal);
  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && openDeal(null)} label="Deal details" width={600}>
      {id && <DealBody id={id} />}
    </Sheet>
  );
}

const STAGES: DealStage[] = ["proposal_sent", "negotiating", "signed", "on_hold", "lost"];

function DealBody({ id }: { id: string }) {
  const db = useStore((s) => s.db);
  const s = useStore.getState();
  const m = useModel();
  const team = useTeam();
  const deal = db.deals.find((d) => d.id === id);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [pendingStage, setPendingStage] = useState<DealStage | null>(null);
  const acc = db.accounts.find((a) => a.id === deal?.accountId);
  const fc = m.forecast.deals.find((x) => x.dealId === id);
  const invs = useMemo(() => m.invoices.filter((i) => i.dealId === id), [m.invoices, id]);
  const receipts = m.ledger.filter((r) => r.dealId === id);
  const tasks = db.tasks.filter((t) => t.link?.id === id || invs.some((i) => i.id === t.link?.id));
  const alerts = m.alerts.filter((a) => a.evidence.some((e) => e.ref?.id === id || invs.some((i) => i.id === e.ref?.id)));
  const activity = db.activity.filter((e) => e.entity.id === id || invs.some((i) => i.id === e.entity.id)).slice(0, 10);
  if (!deal || !acc) return <div className="p-6 text-ink-3">Deal not found.</div>;

  const stage = STAGE[deal.stage];
  const pkg = PACKAGES[deal.packageCode];
  const liveInvoices = invs.filter((i) => i.status !== "void");
  const idle = Math.floor(diffDays(db.settings.now, deal.lastActivityAt));

  const changeStage = (to: DealStage) => {
    if (to === deal.stage) return;
    if (to === "lost") return setPendingStage("lost");
    try {
      s.setDealStage(deal.id, to, { note: "Changed in deal drawer" });
      toast.success(`${acc.name} → ${STAGE[to].label}`, { description: to === "signed" ? "Invoices issued from the payment schedule." : undefined });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="border-b border-line px-5 pb-4 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={stage.tone} dot>{stage.label}</Badge>
              <Badge>{deal.packageCode} · {pkg.name}</Badge>
              {deal.slotId && <Badge tone="accent">{deal.slotId} slot</Badge>}
              {acc.isRealCompany ? <Badge tone="neutral">Researched company · simulated status</Badge> : <Badge tone="neutral">Synthetic account</Badge>}
            </div>
            <h2 className="mt-2 truncate text-[18px] font-semibold tracking-tight text-ink">{acc.name}</h2>
            <div className="mt-0.5 text-[12.5px] text-ink-3">
              {deal.id} · {SECTORS[acc.sector]} · {deal.buyerTitle} · owner {team.name(deal.ownerId)}
            </div>
          </div>
          <SheetClose className="focus-ring rounded-md p-1.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink" aria-label="Close">
            <X className="size-4" />
          </SheetClose>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line">
          <Metric label="Value" value={inr(deal.valueInr)} sub={deal.valueInr < deal.floorInr ? "below floor" : `ask ${inrc(deal.askInr)}`} warn={deal.valueInr < deal.floorInr} />
          <Metric label="Before cutoff" value={inr(fc?.scheduledPreInr ?? 0)} sub="scheduled" />
          <Metric label="After cutoff" value={inr(fc?.lateInr ?? 0)} sub={fc?.lateInr ? "excluded from KPI" : "none"} warn={!!fc?.lateInr} />
          <Metric label="Forecast" value={inr(fc?.forecastInr ?? 0)} sub={deal.stage === "signed" ? `cleared ${inrc(fc?.clearedInr ?? 0)}` : `win ${pct(fc?.pWin ?? 0)}`} />
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {alerts.length > 0 && (
          <div className="space-y-1.5">
            {alerts.slice(0, 3).map((a) => (
              <div key={a.id} className={cn("rounded-lg border px-3 py-2 text-[12.5px]", a.severity === "high" ? "border-bad/25 bg-bad/[0.05]" : "border-warn/25 bg-warn/[0.05]")}>
                <div className="font-medium text-ink">{a.title}</div>
                <div className="mt-0.5 text-ink-2">{a.recommendation}</div>
              </div>
            ))}
          </div>
        )}

        {/* Stage */}
        <section>
          <SectionLabel>Stage</SectionLabel>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STAGES.map((st) => (
              <button key={st} onClick={() => changeStage(st)} className={cn("focus-ring h-7 rounded-md border px-2.5 text-[12px] font-medium transition-colors", deal.stage === st ? "border-accent/50 bg-accent-soft text-ink" : "border-line-2 text-ink-3 hover:border-line-3 hover:text-ink-2")}>
                {STAGE[st].label}
              </button>
            ))}
          </div>
          {pendingStage === "lost" && (
            <div className="mt-2 flex gap-2">
              <Input autoFocus placeholder="Reason (required)" value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
              <Button variant="danger" disabled={!lostReason.trim()} onClick={() => { s.setDealStage(deal.id, "lost", { lostReason, note: lostReason }); setPendingStage(null); setLostReason(""); toast.success(`${acc.name} marked lost`); }}>
                Mark lost
              </Button>
              <Button variant="ghost" onClick={() => setPendingStage(null)}>Cancel</Button>
            </div>
          )}
          <div className="mt-2 text-[12px] text-ink-3">
            Proposal {fmtDay(deal.proposalAt)}
            {deal.fundedBriefAt ? <> · funded brief {fmtDay(deal.fundedBriefAt)}</> : <> · <span className="text-warn">no funded brief</span></>}
            {deal.signedAt && <> · signed {fmtDay(deal.signedAt)}</>}
            {deal.expectedSignAt && deal.stage !== "signed" && <> · expected signature {fmtDay(deal.expectedSignAt)}</>}
            {deal.lostReason && <> · lost: {deal.lostReason}</>}
            {" · "}last activity {idle === 0 ? "today" : `${idle}d ago`}
          </div>
          {!deal.fundedBriefAt && deal.stage !== "lost" && deal.stage !== "signed" && (
            <Button size="xs" variant="secondary" className="mt-2" icon={<CircleCheck className="size-3" />} onClick={() => { s.updateDeal(deal.id, { fundedBriefAt: db.settings.now }, "user", `${acc.name}: funded brief confirmed`); toast.success("Funded brief recorded"); }}>
              Record funded brief
            </Button>
          )}
        </section>

        {/* Payment schedule or invoices */}
        {liveInvoices.length === 0 ? (
          <section>
            <div className="flex items-center justify-between">
              <SectionLabel>Payment schedule (planned)</SectionLabel>
              {deal.stage === "signed" && (
                <Button size="xs" variant="secondary" onClick={() => { s.issueInvoices(deal.id); toast.success("Invoices issued"); }}>Issue invoices</Button>
              )}
            </div>
            <div className="mt-2 overflow-hidden rounded-lg border border-line">
              {deal.schedule.map((line) => {
                const before = isBefore(line.dueAt, db.settings.cutoff);
                return (
                  <div key={line.label} className="grid grid-cols-[80px_1fr_150px] items-center gap-3 border-t border-line px-3 py-2 first:border-t-0">
                    <div className="text-[12.5px] capitalize text-ink-2">{line.label} <span className="text-ink-3">{line.pct}%</span></div>
                    <div className="flex items-center gap-2">
                      <span className="num text-[13px] text-ink">{inr(line.amountInr)}</span>
                      <Badge tone={before ? "good" : "bad"}>{before ? "before cutoff" : "after cutoff"}</Badge>
                      {line.originalDueAt && line.originalDueAt !== line.dueAt && <span className="text-[11px] text-ink-3">was {fmtDay(line.originalDueAt)}</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="date"
                        value={toDateInput(line.dueAt)}
                        className="h-7 text-[12px]"
                        aria-label={`${line.label} due date`}
                        onChange={(e) => {
                          const v = parseLocalInput(`${e.target.value}T17:00`);
                          if (!v) return;
                          s.updateScheduleLine(deal.id, line.label, { dueAt: v });
                          toast.success(`${acc.name} ${line.label} moved to ${fmtDay(v)}`, { description: isBefore(v, db.settings.cutoff) ? "Now counts before the cutoff in the forecast." : "Still after the cutoff." });
                        }}
                      />
                    </div>
                    <div className="col-span-3 -mt-1 flex items-center gap-2 text-[11.5px] text-ink-3">
                      {line.writtenDateAt ? (
                        <span className="text-good">Date confirmed in writing {fmtDay(line.writtenDateAt)}</span>
                      ) : (
                        <button className="focus-ring rounded text-ink-3 underline decoration-line-2 underline-offset-2 hover:text-ink-2" onClick={() => { s.updateScheduleLine(deal.id, line.label, { writtenDateAt: db.settings.now }); toast.success("Written date recorded"); }}>
                          Mark date confirmed in writing
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {deal.procurementNote && <p className="mt-2 text-[12px] leading-relaxed text-ink-3">{deal.procurementNote}</p>}
          </section>
        ) : (
          <section>
            <div className="flex items-center justify-between">
              <SectionLabel>Invoices &amp; bank credits</SectionLabel>
              <Button size="xs" variant="secondary" icon={<ReceiptText className="size-3" />} onClick={() => setReceiptFor(liveInvoices.find((i) => i.outstandingInr > 0)?.id ?? liveInvoices[0].id)}>Record credit</Button>
            </div>
            <div className="mt-2 overflow-hidden rounded-lg border border-line">
              {invs.map((i) => (
                <div key={i.id} className={cn("border-t border-line px-3 py-2 first:border-t-0", i.status === "void" && "opacity-50")}>
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <span className="font-mono text-[11.5px] text-ink-3">{i.id}</span>
                    <span className="capitalize text-ink-2">{i.tranche}</span>
                    <span className="num text-ink">{inr(i.amountInr)}</span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <Badge tone={PAY_STATE[i.payState].tone}>{PAY_STATE[i.payState].label}</Badge>
                      {i.status !== "void" && i.outstandingInr > 0 && <Badge tone={RISK[i.risk].tone}>{RISK[i.risk].label}</Badge>}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11.5px] text-ink-3">
                    <span>Issued {fmtDay(i.issuedAt)}</span>
                    <span>{i.acceptedAt ? `Accepted ${fmtDay(i.acceptedAt)}` : "Not accepted"}</span>
                    <span className={i.dueBeforeCutoff ? "" : "text-bad"}>Due {fmtDay(i.dueAt)}</span>
                    {i.writtenDateAt && <span className="text-good">written date</span>}
                    {i.paidInr > 0 && <span>Paid {inr(i.paidInr)}</span>}
                    {i.outstandingInr > 0 && i.status !== "void" && (
                      <span className="ml-auto flex gap-2">
                        {!i.acceptedAt && <button className="text-ink-2 hover:text-ink" onClick={() => { s.updateInvoice(i.id, { acceptedAt: db.settings.now }); toast.success(`${i.id} accepted`); }}>Mark accepted</button>}
                        <button className="text-accent-ink hover:text-ink" onClick={() => setReceiptFor(i.id)}>Record credit</button>
                      </span>
                    )}
                  </div>
                  {i.notes && <div className="mt-1 text-[11.5px] text-ink-3">{i.notes}</div>}
                </div>
              ))}
            </div>
            {receipts.length > 0 && (
              <div className="mt-2 space-y-1">
                {receipts.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 text-[11.5px] text-ink-3">
                    <span className="font-mono">{r.txnId}</span>
                    <span className="num text-ink-2">{inr(r.amountInr)}</span>
                    <span>{fmtDayTime(r.creditedAt)}</span>
                    {r.duplicateOfTxn && <Badge tone="warn">duplicate · ignored</Badge>}
                    {!r.beforeCutoff && <Badge tone="bad">after cutoff</Badge>}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Buyer */}
        <section>
          <SectionLabel>Buyer outcome</SectionLabel>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{deal.buyerOutcome}</p>
          <div className="mt-1 text-[12px] text-ink-3">KPI: {deal.kpi}</div>
          {deal.inKindValueInr > 0 && <div className="mt-1 text-[12px] text-ink-3">In-kind (not counted): {inr(deal.inKindValueInr)} · {deal.inKindNote}</div>}
          {deal.upgrade && (
            <div className="mt-1 text-[12px] text-ink-3">
              Bet 4 upgrade {deal.upgrade.fromPackage} → P: <span className={deal.upgrade.status === "accepted" ? "text-good" : deal.upgrade.status === "declined" ? "text-bad" : "text-warn"}>{deal.upgrade.status}</span>
              {deal.upgrade.status === "accepted" && <> (+{inrc(deal.upgrade.incrementInr)} attributed to Bet 4)</>}
            </div>
          )}
          {acc.evidence && <div className="mt-2 rounded-md border border-line bg-inset px-2.5 py-2 text-[12px] leading-relaxed text-ink-3"><span className="text-ink-2">Research evidence:</span> {acc.evidence}</div>}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="Owner">
              <Select value={deal.ownerId} onChange={(e) => { s.updateDeal(deal.id, { ownerId: e.target.value }); toast.success("Owner updated"); }}>
                {team.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="AP / finance contact">
              <Input defaultValue={deal.apContact ?? ""} placeholder="Not recorded" onBlur={(e) => e.target.value !== (deal.apContact ?? "") && s.updateDeal(deal.id, { apContact: e.target.value }, "user", `${acc.name}: AP contact updated`)} />
            </Field>
          </div>
        </section>

        {/* Next action */}
        <section>
          <SectionLabel>Next action</SectionLabel>
          <div className="mt-2 grid grid-cols-[1fr_150px] gap-2">
            <Input defaultValue={deal.nextAction ?? ""} placeholder="What happens next?" onBlur={(e) => e.target.value !== (deal.nextAction ?? "") && s.updateDeal(deal.id, { nextAction: e.target.value }, "user", `${acc.name}: next action updated`)} />
            <Input type="date" value={toDateInput(deal.nextActionDue)} onChange={(e) => { const v = parseLocalInput(`${e.target.value}T17:00`); if (v) s.updateDeal(deal.id, { nextActionDue: v }, "user", `${acc.name}: next action due ${fmtDay(v)}`); }} aria-label="Next action due" />
          </div>
        </section>

        {/* Tasks */}
        <section>
          <div className="flex items-center justify-between">
            <SectionLabel>Tasks ({tasks.length})</SectionLabel>
            <Button size="xs" variant="ghost" icon={<Plus className="size-3" />} onClick={() => setTaskOpen(true)}>Add</Button>
          </div>
          <div className="mt-1.5 space-y-1">
            {tasks.length === 0 && <div className="text-[12px] text-ink-3">No tasks linked.</div>}
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-[12.5px] hover:bg-hover">
                <input type="checkbox" checked={t.status === "done"} onChange={(e) => s.updateTask(t.id, { status: e.target.checked ? "done" : "open" })} className="size-3.5 accent-[#7c6cf6]" aria-label={`Complete ${t.title}`} />
                <span className={cn("min-w-0 flex-1 truncate", t.status === "done" ? "text-ink-3 line-through" : "text-ink-2")}>{t.title}</span>
                <span className="text-[11.5px] text-ink-3">{team.first(t.ownerId)} · {fmtDay(t.dueAt)}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Activity */}
        <section>
          <SectionLabel>History</SectionLabel>
          <div className="mt-2 space-y-1.5 border-l border-line pl-3">
            {activity.map((e) => (
              <div key={e.id} className="text-[12px]">
                <span className="text-ink-3">{fmtDay(e.at)} · </span>
                <span className="text-ink-2">{e.summary}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="flex items-center gap-2 border-t border-line px-5 py-3">
        <Button variant="primary" size="sm" icon={<MessageSquareText className="size-3.5" />} onClick={() => s.openCopilot(`Review deal ${deal.id} (${acc.name}): cash before vs after the cutoff, risks, and the best next action with an owner and date.`)}>
          Ask Copilot about this deal
        </Button>
        <Button variant="ghost" size="sm" icon={<ListPlus className="size-3.5" />} onClick={() => setTaskOpen(true)}>New task</Button>
      </div>

      <ReceiptDialog open={!!receiptFor} onOpenChange={(v) => !v && setReceiptFor(null)} invoiceId={receiptFor ?? undefined} />
      <TaskDialog open={taskOpen} onOpenChange={setTaskOpen} initial={{ ownerId: deal.ownerId, link: { type: "deal", id: deal.id }, title: deal.nextAction ?? "" }} />
    </div>
  );
}

function Metric({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="bg-inset px-3 py-2">
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className={cn("num mt-0.5 text-[14px] font-semibold", warn ? "text-bad" : "text-ink")}>{value}</div>
      {sub && <div className={cn("text-[10.5px]", warn ? "text-bad/80" : "text-ink-3")}>{sub}</div>}
    </div>
  );
}
