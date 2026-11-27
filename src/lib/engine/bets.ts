/**
 * Bet decision rules (Slide 3 / Step 5) and target-promotion gates (Step 4), evaluated on live data.
 * Every metric is computed "as of" its checkpoint so later activity never rewrites an earlier decision.
 */
import type { Campaign, ISODate, LiveDB, MetricKey, TargetCase, Threshold } from "../types";
import { BETS, betScore, GATES, PLANNING_CASES } from "../plan";
import { isBefore, toMs } from "../time";
import { forecastCash, type Forecast } from "./forecast";
import { invoiceViews } from "./collections";

export type Decision = "scale" | "change" | "stop" | "pending";

const at = (ts: ISODate | undefined, t: number) => !!ts && toMs(ts) <= t;

/** Balances that would clear after opening (or originally would have): Bet 3's target set. */
export function bet3Targets(db: LiveDB) {
  const cutoff = db.settings.cutoff;
  const out: { ref: string; dealId: string; label: string; amountInr: number; dueAt: ISODate; originalDueAt: ISODate; writtenDateAt?: ISODate; acceptedAt?: ISODate; isInvoice: boolean }[] = [];
  for (const inv of invoiceViews(db)) {
    if (inv.status === "void" || inv.payState === "paid") continue;
    const original = inv.originalDueAt ?? inv.dueAt;
    if (!isBefore(original, cutoff)) out.push({ ref: inv.id, dealId: inv.dealId, label: inv.tranche, amountInr: inv.outstandingInr, dueAt: inv.dueAt, originalDueAt: original, writtenDateAt: inv.writtenDateAt, acceptedAt: inv.acceptedAt, isInvoice: true });
  }
  for (const d of db.deals) {
    if (d.stage === "signed" || d.stage === "lost") continue;
    for (const s of d.schedule) {
      const original = s.originalDueAt ?? s.dueAt;
      if (!isBefore(original, cutoff)) out.push({ ref: `${d.id}:${s.label}`, dealId: d.id, label: s.label, amountInr: s.amountInr, dueAt: s.dueAt, originalDueAt: original, writtenDateAt: s.writtenDateAt, isInvoice: false });
    }
  }
  return out;
}

export function metricValue(db: LiveDB, campaignId: string, metric: MetricKey, asOf: ISODate): number {
  const t = toMs(asOf);
  const accs = db.accounts.filter((a) => a.campaignId === campaignId);
  const deals = db.deals.filter((d) => d.campaignId === campaignId && !(d.stage === "lost" && at(d.lostAt, t)));
  switch (metric) {
    case "verified_routes":
      return accs.filter((a) => at(a.routeVerifiedAt, t)).length;
    case "meetings_held":
      return accs.filter((a) => at(a.meetingAt, t)).length;
    case "positives":
      return accs.filter((a) => a.replySentiment === "positive" && at(a.repliedAt, t)).length;
    case "accounts_contacted":
      return accs.filter((a) => at(a.firstTouchAt, t)).length;
    case "funded_briefs":
    case "funded_proposals":
      return deals.filter((d) => at(d.fundedBriefAt, t)).length;
    case "funded_digital_buyers":
      return deals.filter((d) => d.packageCode === "D" && at(d.fundedBriefAt, t)).length;
    case "social_budget_signals":
      return deals.filter((d) => d.slotId === "social" && at(d.fundedBriefAt, t)).length;
    case "social_rights_approved": {
      const s = db.inventory.find((i) => i.key === "social");
      return s?.approved && at(s.approvedAt, t) ? 1 : 0;
    }
    case "upgrades_accepted":
      return db.deals.filter((d) => d.upgrade?.campaignId === campaignId && d.upgrade.status === "accepted" && at(d.upgrade.decidedAt, t)).length;
    case "funded_premium_briefs":
      return fundedPremiumBriefs(db, asOf);
    case "written_dates":
      return bet3Targets(db).filter((x) => isBefore(x.dueAt, db.settings.cutoff) && at(x.writtenDateAt, t)).length;
    case "invoices_accepted":
      return bet3Targets(db).filter((x) => x.isInvoice && isBefore(x.dueAt, db.settings.cutoff) && at(x.acceptedAt, t)).length;
  }
  return 0;
}

export function fundedPremiumBriefs(db: LiveDB, asOf: ISODate): number {
  const t = toMs(asOf);
  return db.deals.filter((d) => {
    if (d.stage === "lost" && at(d.lostAt, t)) return false;
    if (d.upgrade && d.upgrade.status === "accepted") return at(d.upgrade.decidedAt, t);
    return d.packageCode === "P" && at(d.fundedBriefAt, t);
  }).length;
}

export interface ThresholdEval {
  threshold: Threshold;
  valueAtCheckpoint: number | null;
  valueNow: number;
  /** What the rule said at the checkpoint (never rewritten by later activity). */
  decisionAtCheckpoint: Decision;
  /** Current decision: the checkpoint result, upgraded if the signal has since recovered. */
  decision: Decision;
  recoveredAfterCheckpoint: boolean;
  checkpointPassed: boolean;
}

function classify(th: Threshold, v: number): Decision {
  if (v >= th.scaleAt) return "scale";
  if (th.changeAt === 0) return "change";
  return v >= th.changeAt ? "change" : "stop";
}

export function evalThreshold(db: LiveDB, campaignId: string, th: Threshold): ThresholdEval {
  const passed = toMs(db.settings.now) >= toMs(th.checkpoint);
  const valueNow = metricValue(db, campaignId, th.metric, db.settings.now);
  const v = passed ? metricValue(db, campaignId, th.metric, th.checkpoint) : null;
  const atCp: Decision = v === null ? "pending" : classify(th, v);
  const now: Decision = v === null ? "pending" : classify(th, Math.max(v, valueNow));
  return { threshold: th, valueAtCheckpoint: v, valueNow, decisionAtCheckpoint: atCp, decision: now, recoveredAfterCheckpoint: now !== atCp, checkpointPassed: passed };
}

const RANK: Record<Decision, number> = { stop: 0, change: 1, scale: 2, pending: 3 };

export interface BetEval {
  campaign: Campaign;
  thresholds: ThresholdEval[];
  decision: Decision;
  decisionLabel: string;
  action: string;
  expectedInr: number;
  clearedInr: number;
  planCashInr: number;
  plannedCostInr: number;
  spentInr: number;
  committedDeliveryInr: number;
  liveScore: number;
  planScore: number;
  feasibility: number;
}

/** Incremental pre-opening cash attributable to a bet (Step 5 attribution rules). */
export function attributedCash(db: LiveDB, campaignId: string, fc: Forecast): { expectedInr: number; clearedInr: number } {
  let expected = 0;
  let cleared = 0;
  if (campaignId === "B4") {
    for (const d of db.deals) {
      if (d.upgrade?.campaignId !== "B4" || d.upgrade.status !== "accepted") continue;
      const f = fc.deals.find((x) => x.dealId === d.id);
      if (!f) continue;
      const share = d.upgrade.incrementInr / d.valueInr;
      expected += f.forecastInr * share;
      cleared += f.clearedInr * share;
    }
  } else if (campaignId === "B3") {
    for (const f of fc.deals) {
      for (const l of f.lines) {
        if (l.originalDueAt && !isBefore(l.originalDueAt, db.settings.cutoff) && l.beforeCutoff) {
          expected += l.clearedInr + l.expectedInr;
          cleared += l.clearedInr;
        }
      }
    }
  } else {
    for (const f of fc.deals.filter((x) => x.campaignId === campaignId)) {
      const d = db.deals.find((x) => x.id === f.dealId)!;
      const share = d.upgrade?.status === "accepted" ? d.upgrade.baseValueInr / d.valueInr : 1;
      expected += f.forecastInr * share;
      cleared += f.clearedInr * share;
    }
  }
  return { expectedInr: Math.round(expected), clearedInr: Math.round(cleared) };
}

const LABELS: Record<string, Partial<Record<Decision, string>>> = {
  B3: { scale: "On track", change: "Escalate", stop: "Escalate · remove from forecast" },
  B5: { change: "Rework", stop: "Stop expansion" },
};

export function evaluateBets(db: LiveDB, fc: Forecast = forecastCash(db)): BetEval[] {
  const bets = db.campaigns.filter((c) => c.kind === "bet").sort((a, b) => (a.betRank ?? 9) - (b.betRank ?? 9));
  const rows = bets.map((c) => {
    const ths = c.thresholds.map((t) => evalThreshold(db, c.id, t));
    const evaluated = ths.filter((t) => t.decision !== "pending");
    const decision: Decision = evaluated.length ? evaluated.reduce((w, t) => (RANK[t.decision] < RANK[w] ? t.decision : w), "scale" as Decision) : "pending";
    const plan = BETS.find((b) => b.campaignId === c.id);
    const cash = attributedCash(db, c.id, fc);
    const committedDelivery = db.deals
      .filter((d) => d.stage === "signed" && (d.campaignId === c.id || (c.id === "B4" && d.upgrade?.status === "accepted")))
      .reduce((a, d) => a + (c.id === "B4" ? 25_000 : 0) + (c.id !== "B4" ? deliveryCap(d.packageCode) : 0), 0);
    const label = LABELS[c.id]?.[decision] ?? { scale: "Scale", change: "Change", stop: "Stop", pending: "Pending" }[decision];
    const action = decision === "scale" ? c.decisionRules.scale : decision === "change" ? c.decisionRules.change : decision === "stop" ? c.decisionRules.stop : "Checkpoint not reached yet — track the leading indicator.";
    return {
      campaign: c,
      thresholds: ths,
      decision,
      decisionLabel: label,
      action,
      expectedInr: cash.expectedInr,
      clearedInr: cash.clearedInr,
      planCashInr: plan?.extraCashInr ?? c.plan.preOpeningCashInr,
      plannedCostInr: plan?.addedCostInr ?? c.plan.addedCostInr,
      spentInr: c.effortSpentInr + committedDelivery,
      committedDeliveryInr: committedDelivery,
      liveScore: 0,
      planScore: plan?.scoreDoc ?? 0,
      feasibility: plan?.feasibility ?? c.plan.feasibility,
    };
  });
  const maxCash = Math.max(1, ...rows.map((r) => r.expectedInr));
  for (const r of rows) r.liveScore = betScore(r.expectedInr, r.plannedCostInr, r.feasibility, maxCash);
  return rows;
}

function deliveryCap(code: string): number {
  return ({ D: 8_000, E: 16_000, X: 20_000, XL: 28_000, F: 32_000, T: 32_000, S: 27_000, A: 45_000, P: 45_000 } as Record<string, number>)[code] ?? 0;
}

/* ------------------------------------------------------------------ */
/* Target ladder and gates                                             */
/* ------------------------------------------------------------------ */

export interface GateCheck {
  label: string;
  value: number;
  need: number;
  met: boolean;
  unit?: string;
}

export interface GateEval {
  id: string;
  label: string;
  date: ISODate;
  supports: TargetCase;
  rule: string;
  passed: boolean;
  dueYet: boolean;
  checks: GateCheck[];
}

export function warmRoutes(db: LiveDB, asOf: ISODate): number {
  const t = toMs(asOf);
  return db.accounts.filter((a) => a.route !== "cold" && at(a.routeVerifiedAt, t)).length;
}

export function evaluateGates(db: LiveDB): { gates: GateEval[]; supported: TargetCase; nextGap: string[] } {
  const now = db.settings.now;
  const inv = (k: string) => db.inventory.find((i) => i.key === k);
  const extra = (k: string) => (at(inv(k)?.extraApprovedAt, toMs(now)) ? inv(k)?.approvedExtra ?? 0 : 0);
  const presentingFunded = db.deals.some((d) => d.slotId === "presenting" && d.stage !== "lost" && (d.stage === "signed" || at(d.fundedBriefAt, toMs(now))));
  const routes = warmRoutes(db, now);
  const premium = fundedPremiumBriefs(db, now);
  const social = inv("social");
  const socialOk = !!social?.approved && at(social.approvedAt, toMs(now));
  const invs = invoiceViews(db).filter((i) => i.status !== "void" && i.dueBeforeCutoff && i.payState !== "paid");
  const accepted = invs.filter((i) => at(i.acceptedAt, toMs(now))).length;

  const gates: GateEval[] = GATES.map((g) => {
    let checks: GateCheck[] = [];
    if (g.id === "G1") checks = [{ label: "Verified warm routes", value: routes, need: 40, met: routes >= 40 }, { label: "Presenting buyer with funded objective", value: presentingFunded ? 1 : 0, need: 1, met: presentingFunded }];
    if (g.id === "G2") checks = [{ label: "Verified warm routes", value: routes, need: 60, met: routes >= 60 }, { label: "Funded ₹1.50L premium briefs", value: premium, need: 3, met: premium >= 3 }, { label: "Extra owned placements approved", value: extra("placements"), need: 2, met: extra("placements") >= 2 }, { label: "Follow-up delivery owners approved", value: extra("followUps"), need: 3, met: extra("followUps") >= 3 }];
    if (g.id === "G3") checks = [{ label: "Verified warm routes", value: routes, need: 80, met: routes >= 80 }, { label: "Funded premium briefs", value: premium, need: 7, met: premium >= 7 }, { label: "Extra expo blocks approved", value: extra("expo"), need: 3, met: extra("expo") >= 3 }, { label: "Extra placements approved", value: extra("placements"), need: 6, met: extra("placements") >= 6 }, { label: "Follow-ups approved", value: extra("followUps"), need: 7, met: extra("followUps") >= 7 }, { label: "Social-night rights confirmed", value: socialOk ? 1 : 0, need: 1, met: socialOk }];
    if (g.id === "G4") checks = [{ label: "Unpaid pre-cutoff invoices accepted", value: accepted, need: invs.length, met: accepted >= invs.length }];
    return { id: g.id, label: g.label, date: g.date, supports: g.supports, rule: g.rule, passed: checks.every((c) => c.met), dueYet: toMs(now) >= toMs(g.date), checks };
  });
  const g = Object.fromEntries(gates.map((x) => [x.id, x]));
  const supported: TargetCase = g.G1.passed ? (g.G2.passed ? (g.G3.passed ? "stretch" : "intermediate") : "operating") : "fallback";
  const nextGate = supported === "fallback" ? g.G1 : supported === "operating" ? g.G2 : supported === "intermediate" ? g.G3 : null;
  const nextGap = nextGate ? nextGate.checks.filter((c) => !c.met).map((c) => `${c.label}: ${c.value} of ${c.need}`) : [];
  return { gates, supported, nextGap };
}

export function caseLabel(id: TargetCase) {
  return PLANNING_CASES.find((c) => c.id === id)!;
}
