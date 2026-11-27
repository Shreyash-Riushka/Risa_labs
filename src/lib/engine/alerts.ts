/**
 * Diagnosis: turns the live data into ranked, evidence-backed alerts with a next action.
 * Every alert carries record references so the UI and copilot can cite sources.
 */
import type { ISODate, LiveDB } from "../types";
import { addDays, diffDays, fmtDay, isBefore, toMs } from "../time";
import { inr, inrc } from "../format";
import { invoiceViews, receiptLedger } from "./collections";
import { forecastCash, isOpenStage, type Forecast } from "./forecast";
import { evaluateBets } from "./bets";
import { categoryConflicts, inventoryUsage, slotDecision } from "./slots";
import { funnelByLane, STAGE_LABEL } from "./funnel";

export type Severity = "critical" | "high" | "medium" | "low";
export type AlertCategory = "collections" | "pipeline" | "bets" | "inventory" | "capacity" | "data";

export interface Alert {
  id: string;
  type: string;
  category: AlertCategory;
  severity: Severity;
  title: string;
  detail: string;
  evidence: { label: string; ref?: { type: "deal" | "invoice" | "receipt" | "campaign" | "account" | "task" | "inventory"; id: string } }[];
  cashAtStakeInr: number;
  recommendation: string;
  task?: { title: string; detail: string; ownerId: string; dueAt: ISODate; link?: { type: "deal" | "account" | "campaign" | "invoice"; id: string } };
}

const SEV: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function computeAlerts(db: LiveDB, fc: Forecast = forecastCash(db)): Alert[] {
  const now = db.settings.now;
  const cutoff = db.settings.cutoff;
  const deadline = db.settings.internalDeadline;
  const ledger = receiptLedger(db);
  const invs = invoiceViews(db, ledger);
  const acc = new Map(db.accounts.map((a) => [a.id, a]));
  const dealAcc = (dealId: string) => acc.get(db.deals.find((d) => d.id === dealId)?.accountId ?? "")?.name ?? dealId;
  const dueSoon = (days: number) => addDays(now, days);
  const finance = db.team.find((t) => t.role.toLowerCase().includes("finance"))?.id ?? "TM6";
  const out: Alert[] = [];

  // 1. Signed balances scheduled after the cutoff
  for (const i of invs.filter((x) => x.status !== "void" && x.outstandingInr > 0 && !x.dueBeforeCutoff)) {
    out.push({
      id: `late-inv-${i.id}`, type: "late_balance", category: "collections", severity: i.outstandingInr >= 40_000 ? "high" : "medium",
      title: `${i.accountName}: ${inrc(i.outstandingInr)} due ${fmtDay(i.dueAt)}, after the cutoff`,
      detail: `${i.id} (${i.tranche}) is due ${fmtDay(i.dueAt)}; only credits before 17 Apr 09:30 IST count, so it adds nothing to the KPI as scheduled.`,
      evidence: [{ label: i.id, ref: { type: "invoice", id: i.id } }, { label: i.dealId, ref: { type: "deal", id: i.dealId } }],
      cashAtStakeInr: i.outstandingInr,
      recommendation: `Ask AP for prepayment or an earlier tranche by ${fmtDay(deadline)}; if refused, keep it out of the forecast and keep collecting.`,
      task: { title: `Get ${i.accountName} to pay the ${inrc(i.outstandingInr)} ${i.tranche} by ${fmtDay(deadline)}`, detail: `${i.id} currently due ${fmtDay(i.dueAt)} (after cutoff).`, ownerId: finance, dueAt: dueSoon(2), link: { type: "invoice", id: i.id } },
    });
  }

  // 2. Overdue and partial invoices
  for (const i of invs.filter((x) => x.status !== "void" && x.overdueDays > 0)) {
    const partial = i.payState === "partial";
    out.push({
      id: `overdue-${i.id}`, type: partial ? "partial_overdue" : "overdue_invoice", category: "collections",
      severity: i.overdueDays > 7 || i.outstandingInr >= 50_000 ? "high" : "medium",
      title: `${i.accountName}: ${inrc(i.outstandingInr)} ${partial ? "remaining on a part-paid" : "overdue on"} ${i.tranche} (${i.overdueDays}d)`,
      detail: partial ? `${inr(i.paidInr)} of ${inr(i.amountInr)} received; ${inr(i.outstandingInr)} was due ${fmtDay(i.dueAt)}.` : `${i.id} for ${inr(i.amountInr)} was due ${fmtDay(i.dueAt)} and is unpaid.`,
      evidence: [{ label: i.id, ref: { type: "invoice", id: i.id } }, ...ledger.filter((r) => r.invoiceId === i.id && r.counted).map((r) => ({ label: r.txnId, ref: { type: "receipt" as const, id: r.id } }))],
      cashAtStakeInr: i.outstandingInr,
      recommendation: `Escalate to the AP contact${i.overdueDays > 7 ? " and the budget owner" : ""}; get a written payment date before ${fmtDay(deadline)}.`,
      task: { title: `Collect ${inr(i.outstandingInr)} from ${i.accountName} (${i.id})`, detail: `Overdue ${i.overdueDays} days. Confirm the AP batch date in writing.`, ownerId: finance, dueAt: dueSoon(1), link: { type: "invoice", id: i.id } },
    });
  }

  // 3. Invoices not yet accepted
  for (const i of invs.filter((x) => x.status !== "void" && x.outstandingInr > 0 && x.dueBeforeCutoff && !x.acceptedAt && diffDays(now, x.issuedAt) >= 3)) {
    out.push({
      id: `unaccepted-${i.id}`, type: "invoice_not_accepted", category: "collections", severity: "medium",
      title: `${i.accountName}: invoice ${i.id} not accepted after ${Math.floor(diffDays(now, i.issuedAt))} days`,
      detail: "An unaccepted invoice does not start the payment clock for many AP teams.",
      evidence: [{ label: i.id, ref: { type: "invoice", id: i.id } }],
      cashAtStakeInr: i.outstandingInr,
      recommendation: "Confirm vendor setup / PO and get written acceptance before the 19 Mar gate.",
      task: { title: `Get ${i.id} accepted by ${i.accountName}`, detail: "Check vendor code, PO and AP contact.", ownerId: finance, dueAt: dueSoon(2), link: { type: "invoice", id: i.id } },
    });
  }

  // 4. Signed deals without invoices
  for (const d of db.deals.filter((x) => x.stage === "signed" && !db.invoices.some((i) => i.dealId === x.id && i.status !== "void"))) {
    out.push({
      id: `noinv-${d.id}`, type: "invoice_missing", category: "collections", severity: "high",
      title: `${dealAcc(d.id)} signed ${d.signedAt ? fmtDay(d.signedAt) : ""} but no invoice issued`,
      detail: "Without an invoice the payment clock has not started.",
      evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
      cashAtStakeInr: d.valueInr,
      recommendation: "Issue the 60/40 invoices today and confirm the AP contact.",
      task: { title: `Issue invoices for ${dealAcc(d.id)}`, detail: "Use the agreed schedule.", ownerId: finance, dueAt: dueSoon(1), link: { type: "deal", id: d.id } },
    });
  }

  // 5. Open deals: late schedule lines, stalls, missed close dates, missing funded briefs
  for (const d of db.deals.filter((x) => isOpenStage(x.stage) && x.stage !== "on_hold")) {
    const name = dealAcc(d.id);
    const late = d.schedule.filter((s) => !isBefore(s.dueAt, cutoff));
    const lateAmt = late.reduce((a, s) => a + s.amountInr, 0);
    if (lateAmt > 0 && !d.slotId) {
      out.push({
        id: `late-sched-${d.id}`, type: "late_schedule", category: "pipeline", severity: lateAmt >= 50_000 ? "high" : "medium",
        title: `${name}: ${inrc(lateAmt)} of the proposed schedule lands after the cutoff`,
        detail: late.map((s) => `${s.label} ${inr(s.amountInr)} due ${fmtDay(s.dueAt)}`).join("; ") + ".",
        evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
        cashAtStakeInr: lateAmt,
        recommendation: `Negotiate the balance to ${fmtDay(deadline)} or earlier before signing, or a larger first tranche.`,
        task: { title: `Renegotiate ${name}'s balance date to ≤ ${fmtDay(deadline)}`, detail: `Currently ${inr(lateAmt)} after cutoff.`, ownerId: d.ownerId, dueAt: dueSoon(2), link: { type: "deal", id: d.id } },
      });
    }
    const idle = diffDays(now, d.lastActivityAt);
    if (idle > db.settings.model.stallDays) {
      out.push({
        id: `stall-${d.id}`, type: "stalled_deal", category: "pipeline", severity: d.valueInr >= 100_000 ? "high" : "medium",
        title: `${name} stalled: no activity for ${Math.floor(idle)} days (${d.stage.replace("_", " ")})`,
        detail: `Last activity ${fmtDay(d.lastActivityAt)}. ${d.fundedBriefAt ? "Brief is funded." : "No funded brief yet."}`,
        evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
        cashAtStakeInr: d.valueInr,
        recommendation: d.fundedBriefAt ? "Call the budget owner; agree a signature date or release the inventory hold." : "Find the budget owner this week; if none, mark lost and redeploy the inventory.",
        task: { title: `Re-engage ${name} (stalled ${Math.floor(idle)}d)`, detail: d.nextAction ?? "Agree a signature date.", ownerId: d.ownerId, dueAt: dueSoon(1), link: { type: "deal", id: d.id } },
      });
    }
    if (d.expectedSignAt && isBefore(d.expectedSignAt, now)) {
      out.push({
        id: `closedate-${d.id}`, type: "close_date_passed", category: "pipeline", severity: "medium",
        title: `${name}: expected signature date ${fmtDay(d.expectedSignAt)} has passed`,
        detail: "The schedule and forecast still assume the old date.",
        evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
        cashAtStakeInr: d.valueInr,
        recommendation: "Update the expected date and payment schedule, or downgrade the stage.",
        task: { title: `Reset ${name}'s close date and schedule`, detail: "Confirm signature date with the buyer.", ownerId: d.ownerId, dueAt: dueSoon(1), link: { type: "deal", id: d.id } },
      });
    }
    if (!d.fundedBriefAt && (d.packageCode === "P" || d.packageCode === "F" || d.packageCode === "A") && diffDays(now, d.proposalAt) > 7) {
      out.push({
        id: `brief-${d.id}`, type: "unfunded_premium", category: "pipeline", severity: "medium",
        title: `${name}: ${d.packageCode === "P" ? "premium" : "major"} proposal ${Math.floor(diffDays(now, d.proposalAt))} days old with no funded brief`,
        detail: "Budget owner, fee, outcome and procurement path are not confirmed, so it cannot count toward the stretch gate.",
        evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
        cashAtStakeInr: d.valueInr,
        recommendation: "Confirm the budget owner and procurement path, or replace with a qualified buyer.",
      });
    }
    const tight = d.schedule.find((s) => isBefore(s.dueAt, cutoff) && diffDays(cutoff, s.dueAt) <= db.settings.model.tightDueDays);
    if (tight) {
      out.push({
        id: `tight-${d.id}`, type: "tight_due", category: "pipeline", severity: "medium",
        title: `${name}: ${inrc(tight.amountInr)} ${tight.label} due ${fmtDay(tight.dueAt)}, ${Math.floor(diffDays(cutoff, tight.dueAt) * 24)}h before the cutoff`,
        detail: "One slip in AP processing moves this cash past the cutoff.",
        evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
        cashAtStakeInr: tight.amountInr,
        recommendation: `Pull the date forward to ${fmtDay(deadline)} or start vendor onboarding now.`,
      });
    }
  }

  // 6. Signed lines due very close to the cutoff
  for (const i of invs.filter((x) => x.risk === "tight")) {
    out.push({
      id: `tight-inv-${i.id}`, type: "tight_due", category: "collections", severity: "medium",
      title: `${i.accountName}: ${inrc(i.outstandingInr)} due ${fmtDay(i.dueAt)}, just before the cutoff`,
      detail: "Very little buffer before 17 Apr 09:30.",
      evidence: [{ label: i.id, ref: { type: "invoice", id: i.id } }],
      cashAtStakeInr: i.outstandingInr,
      recommendation: "Ask for payment by the 9 Apr internal deadline.",
    });
  }

  // 7. Exclusive slot decisions
  for (const slot of ["founder", "student", "presenting", "social"] as const) {
    const sd = slotDecision(db, slot);
    if (!sd.holder && sd.contenders.length >= 2 && sd.leader && sd.runnerUp) {
      out.push({
        id: `slot-${slot}`, type: "slot_decision", category: "inventory", severity: "high",
        title: `One ${slot} slot, ${sd.contenders.length} offers: ${sd.contenders.map((c) => c.accountName).join(" vs ")}`,
        detail: `${sd.recommendation}${sd.flip ? " " + sd.flip : ""}`,
        evidence: sd.contenders.map((c) => ({ label: `${c.deal.id} ${c.accountName}`, ref: { type: "deal" as const, id: c.deal.id } })),
        cashAtStakeInr: Math.max(sd.leader.preOpeningInr, sd.runnerUp.preOpeningInr + sd.runnerUp.lateInr),
        recommendation: sd.flip && sd.runnerUp.lateInr > sd.leadInr ? `Ask ${sd.runnerUp.accountName} to advance its balance; award the slot once the written date is in. Until then ${sd.leader.accountName} is the better cash choice.` : `Award the slot to ${sd.leader.accountName} on current terms.`,
        task: { title: `Ask ${sd.runnerUp.accountName} to advance its ${inrc(sd.runnerUp.lateInr)} balance to ≤ ${fmtDay(deadline)}`, detail: `${sd.recommendation} ${sd.flip ?? ""}`.trim(), ownerId: sd.runnerUp.deal.ownerId, dueAt: dueSoon(3), link: { type: "deal", id: sd.runnerUp.deal.id } },
      });
    }
  }

  // 8. Category conflicts
  for (const c of categoryConflicts(db)) {
    out.push({
      id: `cat-${c.exclusiveDeal.id}`, type: "category_conflict", category: "inventory", severity: "medium",
      title: `${c.category} exclusivity: ${dealAcc(c.exclusiveDeal.id)} vs ${c.others.map((o) => dealAcc(o.id)).join(", ")}`,
      detail: `${dealAcc(c.exclusiveDeal.id)} wants category exclusivity; ${c.others.length} other ${c.category.toLowerCase()} deal(s) are in the pipeline.`,
      evidence: [c.exclusiveDeal, ...c.others].map((d) => ({ label: d.id, ref: { type: "deal" as const, id: d.id } })),
      cashAtStakeInr: c.others.reduce((a, o) => a + o.valueInr, 0),
      recommendation: "Scope exclusivity narrowly (social night only, by zone) so both can be sold, or price exclusivity explicitly.",
      task: { title: `Resolve ${c.category.toLowerCase()} exclusivity scope`, detail: "Agree zone/day scope in the contract.", ownerId: c.exclusiveDeal.ownerId, dueAt: dueSoon(2), link: { type: "deal", id: c.exclusiveDeal.id } },
    });
  }

  // 9. Inventory
  for (const u of inventoryUsage(db).filter((x) => x.status === "over" || x.status === "over_if_all_sign")) {
    out.push({
      id: `inv-${u.key}`, type: "inventory_capacity", category: "inventory", severity: u.status === "over" ? "high" : "low",
      title: `${u.label}: ${u.ifAllSign} needed if open deals sign vs ${u.capacity} available`,
      detail: `Committed ${u.committed}, pipeline ${u.pipeline}, cap ${u.cap} + ${u.approvedExtra} approved extra (${u.requestedExtra} more requested).`,
      evidence: [{ label: u.key, ref: { type: "inventory", id: u.key } }],
      cashAtStakeInr: 0,
      recommendation: u.requestedExtra > 0 ? "Get the requested extra units approved, or prioritise deals by cash per unit." : "Prioritise deals by cash per unit before quoting more.",
    });
  }

  // 10. Bets
  const fcLocal = fc;
  for (const b of evaluateBets(db, fcLocal)) {
    if (b.decision === "change" || b.decision === "stop") {
      const weak = b.thresholds.filter((t) => t.decision === b.decision);
      out.push({
        id: `bet-${b.campaign.id}`, type: "bet_signal", category: "bets", severity: b.decision === "stop" ? "high" : "medium",
        title: `${b.campaign.shortName}: ${b.decisionLabel}`,
        detail: weak.map((t) => `${t.threshold.label}: ${t.valueAtCheckpoint ?? "—"} at checkpoint${t.valueNow !== t.valueAtCheckpoint ? ` (now ${t.valueNow})` : ""} vs scale at ${t.threshold.scaleAt}`).join("; "),
        evidence: [{ label: b.campaign.id, ref: { type: "campaign", id: b.campaign.id } }],
        cashAtStakeInr: b.planCashInr - b.expectedInr >= 5_000 ? b.planCashInr - b.expectedInr : 0,
        recommendation: b.action,
      });
    }
  }

  // 11. Funnel bottlenecks
  for (const lf of funnelByLane(db)) {
    if (!lf.bottleneck || lf.bottleneck.ratio >= 0.7) continue;
    const c = lf.conversion[lf.bottleneck.stage as keyof typeof lf.conversion];
    out.push({
      id: `funnel-${lf.lane.id}`, type: "funnel_bottleneck", category: "pipeline", severity: "low",
      title: `${lf.lane.label}: ${STAGE_LABEL[lf.bottleneck.stage]} conversion at ${Math.round((c.actual ?? 0) * 100)}% vs plan ${Math.round(c.plan * 100)}%`,
      detail: `Based on ${c.n} accounts at the previous stage; some are still in progress.`,
      evidence: [{ label: lf.lane.id, ref: { type: "campaign", id: lf.lane.campaignIds[0] } }],
      cashAtStakeInr: 0,
      recommendation: lf.lane.route === "cold" ? "Narrow targeting to accounts with a dated reason to buy before sending more volume." : "Review referrers and qualification questions at this stage.",
    });
  }

  // 12. Owner overload (overdue tasks)
  for (const m of db.team) {
    const overdue = db.tasks.filter((t) => t.ownerId === m.id && (t.status === "open" || t.status === "in_progress") && isBefore(t.dueAt, now));
    if (overdue.length >= 2) {
      out.push({
        id: `owner-${m.id}`, type: "owner_overdue", category: "capacity", severity: "low",
        title: `${m.name} has ${overdue.length} overdue tasks`,
        detail: overdue.map((t) => t.title).join(" · "),
        evidence: overdue.map((t) => ({ label: t.id, ref: { type: "task" as const, id: t.id } })),
        cashAtStakeInr: overdue.reduce((a, t) => a + (t.cashAtStakeInr ?? 0), 0),
        recommendation: "Re-prioritise by cash at stake or reassign.",
      });
    }
  }

  // 13. Data gaps
  for (const d of db.deals.filter((x) => x.stage === "signed" && !x.apContact)) {
    out.push({
      id: `ap-${d.id}`, type: "data_gap", category: "data", severity: "low",
      title: `${dealAcc(d.id)}: no AP contact recorded`,
      detail: "Collections escalation needs a named accounts-payable contact.",
      evidence: [{ label: d.id, ref: { type: "deal", id: d.id } }],
      cashAtStakeInr: 0,
      recommendation: "Record the AP contact on the deal.",
    });
  }

  return out.sort((a, b) => SEV[a.severity] - SEV[b.severity] || b.cashAtStakeInr - a.cashAtStakeInr);
}

/* ------------------------------------------------------------------ */
/* Owner workload                                                      */
/* ------------------------------------------------------------------ */

export interface Workload {
  memberId: string;
  name: string;
  role: string;
  newAccounts7d: number;
  accountCapacity?: number;
  meetings7d: number;
  meetingSlots?: number;
  /** Most recent meeting held on or before now, to tell "quiet week" from "never met". */
  lastMeetingAt?: ISODate;
  openDeals: number;
  openPipelineInr: number;
  openTasks: number;
  overdueTasks: number;
  cashAtStakeInr: number;
}

export function workload(db: LiveDB, alerts: Alert[] = computeAlerts(db)): Workload[] {
  const now = toMs(db.settings.now);
  const weekAgo = now - 7 * 86_400_000;
  return db.team.map((m) => {
    const accs = db.accounts.filter((a) => a.ownerId === m.id);
    const deals = db.deals.filter((d) => d.ownerId === m.id && isOpenStage(d.stage));
    const tasks = db.tasks.filter((t) => t.ownerId === m.id && (t.status === "open" || t.status === "in_progress"));
    return {
      memberId: m.id,
      name: m.name,
      role: m.role,
      newAccounts7d: accs.filter((a) => a.firstTouchAt && toMs(a.firstTouchAt) > weekAgo && toMs(a.firstTouchAt) <= now).length,
      accountCapacity: m.weeklyAccountCapacity,
      meetings7d: accs.filter((a) => a.meetingAt && toMs(a.meetingAt) > weekAgo && toMs(a.meetingAt) <= now).length,
      meetingSlots: m.weeklyMeetingSlots,
      lastMeetingAt: accs
        .map((a) => a.meetingAt)
        .filter((t): t is ISODate => !!t && toMs(t) <= now)
        .sort()
        .at(-1),
      openDeals: deals.length,
      openPipelineInr: deals.reduce((a, d) => a + d.valueInr, 0),
      openTasks: tasks.length,
      overdueTasks: tasks.filter((t) => toMs(t.dueAt) < now).length,
      cashAtStakeInr: alerts.filter((al) => al.task?.ownerId === m.id).reduce((a, al) => a + al.cashAtStakeInr, 0),
    };
  });
}
