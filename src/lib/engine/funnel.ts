/**
 * Live 2027 funnel: approached → positive reply → meeting held → proposal → signed → cleared cash,
 * per lane and in total, against the Step 4 plan (full and phased "plan to date").
 */
import type { ISODate, LiveDB, TargetCase } from "../types";
import { FUNNEL_RATES, PLANNING_CASES, STAGE_WINDOWS } from "../plan";
import { addDays, fromMs, startOfIstWeek, toMs } from "../time";
import { receiptLedger } from "./collections";

export type StageKey = "approached" | "positives" | "meetings" | "proposals" | "signed";
export const STAGES: StageKey[] = ["approached", "positives", "meetings", "proposals", "signed"];
export const STAGE_LABEL: Record<StageKey | "cash", string> = {
  approached: "Approached",
  positives: "Positive replies",
  meetings: "Meetings held",
  proposals: "Cash proposals",
  signed: "Signed",
  cash: "Cleared cash",
};

export type Counts = Record<StageKey, number>;

const inAsOf = (ts: ISODate | undefined, asOf: number) => !!ts && toMs(ts) <= asOf;

export function laneCounts(db: LiveDB, campaignIds: string[] | null, asOf: ISODate = db.settings.now): Counts {
  const t = toMs(asOf);
  const accs = db.accounts.filter((a) => !campaignIds || campaignIds.includes(a.campaignId));
  const accIds = new Set(accs.map((a) => a.id));
  const deals = db.deals.filter((d) => accIds.has(d.accountId));
  const proposalAccounts = new Set(deals.filter((d) => inAsOf(d.proposalAt, t)).map((d) => d.accountId));
  const signedAccounts = new Set(deals.filter((d) => d.stage === "signed" && inAsOf(d.signedAt, t)).map((d) => d.accountId));
  return {
    approached: accs.filter((a) => inAsOf(a.firstTouchAt, t)).length,
    positives: accs.filter((a) => a.replySentiment === "positive" && inAsOf(a.repliedAt, t)).length,
    meetings: accs.filter((a) => inAsOf(a.meetingAt, t)).length,
    proposals: proposalAccounts.size,
    signed: signedAccounts.size,
  };
}

export interface LaneDef {
  id: string;
  label: string;
  campaignIds: string[];
  route: "warm" | "cold";
}

export const LANES: LaneDef[] = [
  { id: "OW", label: "Warm · operating", campaignIds: ["OW"], route: "warm" },
  { id: "B1", label: "Warm · Bet 1 premium pool", campaignIds: ["B1"], route: "warm" },
  { id: "B2", label: "Warm · Bet 2 social + digital", campaignIds: ["B2"], route: "warm" },
  { id: "OC", label: "Cold · operating", campaignIds: ["OC"], route: "cold" },
  { id: "B5", label: "Cold · Bet 5 wave", campaignIds: ["B5"], route: "cold" },
];

/** Planned volumes per lane for a planning case (Step 4 lanes). */
export function lanePlan(caseId: TargetCase): Record<string, number> {
  const c = PLANNING_CASES.find((x) => x.id === caseId)!;
  const warmOperating = Math.min(40, c.warm);
  const extraWarm = Math.max(0, c.warm - 40);
  return {
    OW: warmOperating,
    B1: Math.min(20, extraWarm),
    B2: Math.max(0, extraWarm - 20),
    OC: Math.min(200, c.cold),
    B5: Math.max(0, c.cold - 200),
  };
}

export function expectedCounts(route: "warm" | "cold", accounts: number): Counts {
  const r = FUNNEL_RATES[route];
  const positives = accounts * r.positive;
  const meetings = positives * r.meeting;
  const proposals = meetings * r.proposal;
  return { approached: accounts, positives, meetings, proposals, signed: proposals * r.signed };
}

export function phase(stage: StageKey | "cash", asOf: ISODate): number {
  const [a, b] = STAGE_WINDOWS[stage === "positives" ? "positives" : stage === "cash" ? "cash" : stage];
  const x = (toMs(asOf) - toMs(a)) / (toMs(b) - toMs(a));
  return Math.min(1, Math.max(0, x));
}

export interface LaneFunnel {
  lane: LaneDef;
  actual: Counts;
  plan: Counts;
  planToDate: Counts;
  conversion: Record<Exclude<StageKey, "approached">, { actual: number | null; plan: number; ratio: number | null; n: number }>;
  bottleneck: { stage: StageKey; ratio: number } | null;
}

export function funnelByLane(db: LiveDB, caseId: TargetCase = db.settings.focusTarget, asOf: ISODate = db.settings.now): LaneFunnel[] {
  const plans = lanePlan(caseId);
  return LANES.map((lane) => {
    const actual = laneCounts(db, lane.campaignIds, asOf);
    const plan = expectedCounts(lane.route, plans[lane.id] ?? 0);
    const planToDate = Object.fromEntries(STAGES.map((s) => [s, plan[s] * phase(s, asOf)])) as Counts;
    const rates = FUNNEL_RATES[lane.route];
    const conv = {
      positives: mk(actual.positives, actual.approached, rates.positive),
      meetings: mk(actual.meetings, actual.positives, rates.meeting),
      proposals: mk(actual.proposals, actual.meetings, rates.proposal),
      signed: mk(actual.signed, actual.proposals, rates.signed),
    };
    let bottleneck: LaneFunnel["bottleneck"] = null;
    for (const [stage, c] of Object.entries(conv) as [StageKey, { ratio: number | null; n: number }][]) {
      if (c.ratio !== null && c.n >= 5 && (!bottleneck || c.ratio < bottleneck.ratio)) bottleneck = { stage, ratio: c.ratio };
    }
    if (bottleneck && bottleneck.ratio >= 0.85) bottleneck = null;
    return { lane, actual, plan, planToDate, conversion: conv, bottleneck };
  });
}

function mk(num: number, den: number, plan: number) {
  const actual = den > 0 ? num / den : null;
  return { actual, plan, ratio: actual === null ? null : actual / plan, n: den };
}

export interface TotalFunnel {
  actual: Counts & { cash: number };
  plan: Counts & { cash: number };
  planToDate: Counts & { cash: number };
  caseId: TargetCase;
}

export function totalFunnel(db: LiveDB, caseId: TargetCase = db.settings.focusTarget, asOf: ISODate = db.settings.now): TotalFunnel {
  const lanes = funnelByLane(db, caseId, asOf);
  const sum = (k: keyof LaneFunnel) => STAGES.reduce((o, s) => ({ ...o, [s]: lanes.reduce((a, l) => a + (l[k] as Counts)[s], 0) }), {} as Counts);
  const c = PLANNING_CASES.find((x) => x.id === caseId)!;
  const ledger = receiptLedger({ ...db, settings: { ...db.settings, now: asOf } });
  const cash = ledger.filter((r) => r.counted && r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0);
  const plan = { ...c.funnel, cash: c.preOpeningInr };
  return {
    actual: { ...sum("actual"), cash },
    plan,
    planToDate: { ...(Object.fromEntries(STAGES.map((s) => [s, plan[s] * phase(s, asOf)])) as Counts), cash: plan.cash * phase("cash", asOf) },
    caseId,
  };
}

export interface WeekPoint {
  weekStart: ISODate;
  asOf: ISODate;
  label: string;
  counts: Counts;
  cashInr: number;
  byLane: Record<string, Counts>;
}

/** Weekly snapshots (Mondays) from outreach start to now, plus a final point at now. */
export function weeklyTrend(db: LiveDB): WeekPoint[] {
  const out: WeekPoint[] = [];
  const now = db.settings.now;
  let w = startOfIstWeek(db.settings.outreachStart);
  while (toMs(w) <= toMs(now)) {
    const end = addDays(w, 7);
    const asOf = toMs(end) > toMs(now) ? now : fromMs(toMs(end) - 1000);
    const byLane: Record<string, Counts> = {};
    for (const l of LANES) byLane[l.id] = laneCounts(db, l.campaignIds, asOf);
    const counts = STAGES.reduce((o, s) => ({ ...o, [s]: Object.values(byLane).reduce((a, c) => a + c[s], 0) }), {} as Counts);
    const ledger = receiptLedger({ ...db, settings: { ...db.settings, now: asOf } });
    out.push({
      weekStart: w,
      asOf,
      label: `Wk of ${w.slice(8, 10)}/${w.slice(5, 7)}`,
      counts,
      cashInr: ledger.filter((r) => r.counted && r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0),
      byLane,
    });
    w = end;
  }
  return out;
}

/** Account stage as of now (for tables and queries). */
export function accountStage(db: LiveDB, accountId: string): string {
  const a = db.accounts.find((x) => x.id === accountId);
  if (!a) return "unknown";
  const deals = db.deals.filter((d) => d.accountId === accountId);
  if (deals.some((d) => d.stage === "signed")) return "signed";
  if (deals.some((d) => d.stage === "negotiating")) return "negotiating";
  if (deals.some((d) => d.stage === "proposal_sent")) return "proposal";
  if (deals.some((d) => d.stage === "on_hold")) return "on_hold";
  if (deals.length && deals.every((d) => d.stage === "lost")) return "lost";
  if (a.disqualifiedAt) return "disqualified";
  if (a.optedOutAt) return "opted_out";
  if (a.meetingAt) return "meeting_held";
  if (a.replySentiment === "positive") return "positive_reply";
  if (a.replySentiment === "neutral") return "neutral_reply";
  if (a.replySentiment === "negative") return "declined";
  if (a.firstTouchAt) return "contacted";
  return "targeted";
}
