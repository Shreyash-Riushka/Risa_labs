/**
 * Copilot tool executors. They run in the browser against the CURRENT store state, so the copilot
 * always sees the same data as the dashboard (including edits made seconds ago).
 * All numbers are computed here in code; the model only explains them.
 */
import type { Deal, DealStage, HistoryDataset, LiveDB, SlotId, TargetCase } from "../types";
import { computeModel } from "../engine/analytics";
import { invoiceViews, receiptLedger, validateReceipt } from "../engine/collections";
import { applyScenario, runScenario, isOpenStage, type ScenarioChange } from "../engine/forecast";
import { funnelByLane, totalFunnel, weeklyTrend, STAGES } from "../engine/funnel";
import { slotDecision } from "../engine/slots";
import { historySnapshot, historyTable, openingSnapshot } from "../engine/history";
import { liveRows, LIVE_TABLES } from "../engine/views";
import { runQuery, type Filter, type Metric } from "../engine/query";
import { evaluate } from "../engine/calc";
import { BETS, efficiencyBand, FUNNEL_RATES, GATES, PACKAGES, PLANNING_CASES, REGISTER, REJECTED_IDEAS, SCORE_WEIGHTS } from "../plan";
import { diffDays, fmtDay, fmtLong, isBefore, ist, normalize, parseLocalInput } from "../time";
import { inr, inrc } from "../format";
import { TOOLS } from "./spec";
import type { ActionProposal } from "./types";

export interface ToolContext {
  db: LiveDB;
  history: HistoryDataset | null;
}

export interface ToolOutcome {
  ok: boolean;
  result: Record<string, unknown>;
  sources: string[];
  summary: string;
  action?: ActionProposal;
}

class ToolError extends Error {}

/* ------------------------------------------------------------------ */
/* Argument validation (against the declared JSON schema)              */
/* ------------------------------------------------------------------ */

type Schema = { type?: string; properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema };

function validateArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  const decl = TOOLS.find((t) => t.name === name);
  if (!decl) throw new ToolError(`Unknown tool ${name}`);
  const schema = decl.parametersJsonSchema as Schema;
  const out: Record<string, unknown> = {};
  for (const req of schema.required ?? []) {
    if (args[req] === undefined || args[req] === null || args[req] === "") throw new ToolError(`Missing required argument "${req}".`);
  }
  for (const [k, v] of Object.entries(args ?? {})) {
    const s = schema.properties?.[k];
    if (!s) continue; // ignore unknown args
    out[k] = coerce(k, v, s);
  }
  return out;
}

function coerce(k: string, v: unknown, s: Schema): unknown {
  if (v === null || v === undefined) return v;
  if (s.type === "number") {
    const n = typeof v === "number" ? v : Number(String(v).replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(n)) throw new ToolError(`Argument "${k}" must be a number.`);
    return n;
  }
  if (s.type === "boolean") return v === true || v === "true";
  if (s.type === "string") {
    const str = String(v);
    if (s.enum && !s.enum.includes(str)) throw new ToolError(`Argument "${k}" must be one of: ${s.enum.join(", ")} (got "${str}").`);
    return str;
  }
  if (s.type === "array") {
    if (!Array.isArray(v)) throw new ToolError(`Argument "${k}" must be an array.`);
    return v.map((x) => (s.items?.type === "object" && typeof x === "object" ? Object.fromEntries(Object.entries(x as object).map(([kk, vv]) => [kk, s.items?.properties?.[kk] ? coerce(kk, vv, s.items.properties[kk]) : vv])) : x));
  }
  return v;
}

/* ------------------------------------------------------------------ */
/* Resolution helpers                                                  */
/* ------------------------------------------------------------------ */

function resolveDeal(db: LiveDB, ref: string): Deal {
  const r = ref.trim().toLowerCase();
  const byId = db.deals.find((d) => d.id.toLowerCase() === r);
  if (byId) return byId;
  const accs = db.accounts.filter((a) => a.name.toLowerCase() === r || a.name.toLowerCase().includes(r));
  const deals = db.deals.filter((d) => accs.some((a) => a.id === d.accountId));
  const live = deals.filter((d) => d.stage !== "lost");
  const pick = live.length === 1 ? live[0] : deals.length === 1 ? deals[0] : null;
  if (pick) return pick;
  if (deals.length > 1) throw new ToolError(`"${ref}" matches several deals: ${deals.map((d) => `${d.id} (${d.stage})`).join(", ")}. Use a deal ID.`);
  throw new ToolError(`No deal matches "${ref}". Use list_deals to see deal IDs.`);
}

function resolveMember(db: LiveDB, ref: string) {
  const r = ref.trim().toLowerCase();
  const m = db.team.find((t) => t.id.toLowerCase() === r) ?? db.team.find((t) => t.name.toLowerCase() === r) ?? db.team.filter((t) => t.name.toLowerCase().includes(r) || t.role.toLowerCase().includes(r))[0];
  if (!m) throw new ToolError(`No team member matches "${ref}". Team: ${db.team.map((t) => `${t.name} (${t.id}, ${t.role})`).join("; ")}.`);
  return m;
}

/** Dates from the model: "YYYY-MM-DD" -> 17:00 IST (end of business) unless a time is given. */
function parseDate(v: string, defaultHour = 17): string {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return ist(y, m, d, defaultHour);
  }
  const p = parseLocalInput(s);
  if (!p) throw new ToolError(`Could not parse date "${v}". Use YYYY-MM-DD.`);
  return p;
}

const asOf = (db: LiveDB) => ({ as_of: db.settings.now, as_of_readable: fmtLong(db.settings.now) });
const SIMULATED_NOTE = "2027 records are simulated demo data.";

let actionSeq = 0;
const newActionId = () => `A${Date.now().toString(36).slice(-4)}${(actionSeq++).toString(36)}`.toUpperCase();

/* ------------------------------------------------------------------ */
/* Tool implementations                                                */
/* ------------------------------------------------------------------ */

type Impl = (args: Record<string, unknown>, ctx: ToolContext) => ToolOutcome;

const impl: Record<string, Impl> = {
  get_kpis: (_a, { db }) => {
    const m = computeModel(db);
    const f = m.forecast;
    const k = m.kpis;
    return {
      ok: true,
      summary: `Cleared ${inr(f.clearedInr)} · forecast ${inr(f.forecastInr)}`,
      sources: m.ledger.filter((r) => r.counted && r.beforeCutoff).map((r) => r.id),
      result: {
        ...asOf(db),
        cutoff: db.settings.cutoff,
        days_to_cutoff: Math.max(0, Math.round(diffDays(db.settings.cutoff, db.settings.now) * 10) / 10),
        cleared_before_cutoff_inr: f.clearedInr,
        late_cash_after_cutoff_inr: k.lateCashInr,
        committed_inr: f.committedInr,
        forecast_inr: f.forecastInr,
        best_case_inr: f.bestCaseInr,
        forecast_breakdown: { cleared_inr: f.clearedInr, expected_from_signed_outstanding_inr: f.expectedSignedInr, expected_from_open_deals_inr: f.expectedOpenInr },
        scheduled_after_cutoff_inr: f.lateScheduledInr,
        signed: { deals: k.signedCount, value_inr: k.signedValueInr, in_kind_inr_tracked_separately: k.inKindSignedInr },
        invoiced_inr: k.invoicedInr,
        outstanding_due_before_cutoff_inr: k.outstandingDueBeforeCutoffInr,
        overdue: { invoices: k.overdueCount, inr: k.overdueInr },
        duplicate_receipts_ignored: { count: k.duplicates.count, inr: k.duplicates.amountInr, receipt_ids: k.duplicates.ids },
        reversals_inr: k.reversalsInr,
        targets: f.targets.map((t) => ({ case: t.id, target_inr: t.preOpeningInr, gap_vs_forecast_inr: t.gapInr, gap_vs_cleared_inr: t.preOpeningInr - f.clearedInr, forecast_attainment_pct: Math.round(t.attainment * 1000) / 10 })),
        focus_target: db.settings.focusTarget,
        evidence_supports_target: m.gates.supported,
        gaps_to_next_target: m.gates.nextGap,
        definitions: {
          cleared: "Bank credits with transaction IDs, deduplicated, credited strictly before 17 Apr 09:30 IST and on/before the simulated now.",
          committed: "Cleared + unpaid signed invoices due before the cutoff (unweighted).",
          forecast: "Cleared + signed outstanding × collection probability + open-deal pre-cutoff schedule × win probability × collection probability (assumptions).",
        },
        note: SIMULATED_NOTE,
      },
    };
  },

  get_alerts: (a, { db }) => {
    const sev = ["critical", "high", "medium", "low"];
    const min = sev.indexOf((a.min_severity as string) ?? "low");
    const alerts = computeModel(db).alerts.filter((x) => (!a.category || x.category === a.category) && sev.indexOf(x.severity) <= min).slice(0, 15);
    const team = new Map(db.team.map((t) => [t.id, t.name]));
    return {
      ok: true,
      summary: `${alerts.length} alerts`,
      sources: [...new Set(alerts.flatMap((x) => x.evidence.map((e) => e.ref?.id ?? e.label)))],
      result: {
        ...asOf(db),
        alerts: alerts.map((x) => ({ id: x.id, severity: x.severity, category: x.category, title: x.title, detail: x.detail, cash_at_stake_inr: x.cashAtStakeInr, recommendation: x.recommendation, evidence: x.evidence.map((e) => e.ref?.id ?? e.label), suggested_task: x.task ? { title: x.task.title, owner: team.get(x.task.ownerId), due: x.task.dueAt.slice(0, 10) } : null })),
      },
    };
  },

  list_deals: (a, { db }) => {
    let rows = liveRows(db, "deals");
    if (a.stage === "open") rows = rows.filter((r) => isOpenStage(r.stage as DealStage));
    else if (a.stage) rows = rows.filter((r) => r.stage === a.stage);
    if (a.campaign_id) rows = rows.filter((r) => String(r.campaign_id).toLowerCase() === String(a.campaign_id).toLowerCase());
    if (a.owner) rows = rows.filter((r) => String(r.owner).toLowerCase().includes(String(a.owner).toLowerCase()));
    const risk = (r: Record<string, unknown>) => (r.after_cutoff_inr as number) + ((r.days_since_activity as number) > 7 && isOpenStage(r.stage as DealStage) ? (r.value_inr as number) : 0) + (!r.funded_brief && isOpenStage(r.stage as DealStage) ? (r.value_inr as number) * 0.5 : 0);
    const sorters: Record<string, (x: Record<string, unknown>, y: Record<string, unknown>) => number> = {
      forecast: (x, y) => (y.forecast_inr as number) - (x.forecast_inr as number),
      value: (x, y) => (y.value_inr as number) - (x.value_inr as number),
      risk: (x, y) => risk(y) - risk(x),
      pre_opening: (x, y) => (y.pre_opening_scheduled_inr as number) - (x.pre_opening_scheduled_inr as number),
      expected_sign: (x, y) => String(x.expected_sign_at ?? "9").localeCompare(String(y.expected_sign_at ?? "9")),
    };
    rows = rows.sort(sorters[(a.sort_by as string) ?? "forecast"] ?? sorters.forecast);
    const limit = Math.min(Number(a.limit ?? 30), 40);
    const pick = ["deal_id", "account", "campaign_id", "package", "stage", "value_inr", "win_probability", "pre_opening_scheduled_inr", "after_cutoff_inr", "cleared_inr", "forecast_inr", "funded_brief", "expected_sign_at", "days_since_activity", "slot", "owner", "next_action", "next_action_due"];
    return {
      ok: true,
      summary: `${rows.length} deals`,
      sources: rows.slice(0, limit).map((r) => String(r.deal_id)),
      result: { ...asOf(db), total_matching: rows.length, deals: rows.slice(0, limit).map((r) => Object.fromEntries(pick.map((p) => [p, r[p]]))), note: SIMULATED_NOTE },
    };
  },

  get_deal: (a, { db }) => {
    const d = resolveDeal(db, String(a.deal));
    const m = computeModel(db);
    const acc = db.accounts.find((x) => x.id === d.accountId)!;
    const f = m.forecast.deals.find((x) => x.dealId === d.id);
    const invs = m.invoices.filter((i) => i.dealId === d.id);
    const rcpts = m.ledger.filter((r) => r.dealId === d.id);
    const tasks = db.tasks.filter((t) => t.link?.id === d.id || invs.some((i) => i.id === t.link?.id));
    const alerts = m.alerts.filter((x) => x.evidence.some((e) => e.ref?.id === d.id || invs.some((i) => i.id === e.ref?.id)));
    const team = new Map(db.team.map((t) => [t.id, t.name]));
    return {
      ok: true,
      summary: `${d.id} ${acc.name}`,
      sources: [d.id, ...invs.map((i) => i.id), ...rcpts.map((r) => r.id)],
      result: {
        ...asOf(db),
        deal_id: d.id,
        account: acc.name,
        real_company_with_simulated_status: acc.isRealCompany,
        research_evidence: acc.evidence,
        route: `${acc.route} via ${acc.source}${acc.referrer ? ` (${acc.referrer})` : ""}`,
        campaign: d.campaignId,
        package: `${d.packageCode} · ${PACKAGES[d.packageCode].name}`,
        stage: d.stage,
        stage_history: d.stageHistory,
        value_inr: d.valueInr,
        ask_inr: d.askInr,
        floor_inr: d.floorInr,
        in_kind_inr: d.inKindValueInr,
        in_kind_note: d.inKindNote ?? null,
        upgrade: d.upgrade ?? null,
        funded_brief_at: d.fundedBriefAt ?? null,
        expected_sign_at: d.expectedSignAt ?? null,
        win_probability: f?.pWin ?? null,
        win_probability_basis: f?.pNote ?? (d.stage === "signed" ? "signed" : `stage assumption for ${d.stage}`),
        slot: d.slotId ?? null,
        buyer: d.buyerTitle,
        buyer_outcome: d.buyerOutcome,
        kpi: d.kpi,
        procurement_note: d.procurementNote ?? null,
        ap_contact: d.apContact ?? null,
        owner: team.get(d.ownerId),
        next_action: d.nextAction ?? null,
        next_action_due: d.nextActionDue ?? null,
        days_since_activity: Math.floor(diffDays(db.settings.now, d.lastActivityAt)),
        payment_schedule: d.schedule.map((s) => ({ label: s.label, amount_inr: s.amountInr, due_at: s.dueAt, before_cutoff: isBefore(s.dueAt, db.settings.cutoff), original_due_at: s.originalDueAt ?? null, written_date_at: s.writtenDateAt ?? null })),
        forecast: f ? { cleared_inr: f.clearedInr, expected_additional_inr: f.expectedInr, forecast_inr: f.forecastInr, after_cutoff_inr: f.lateInr } : null,
        invoices: invs.map((i) => ({ invoice_id: i.id, tranche: i.tranche, amount_inr: i.amountInr, status: i.status, pay_state: i.payState, paid_inr: i.paidInr, outstanding_inr: i.outstandingInr, issued_at: i.issuedAt, accepted_at: i.acceptedAt ?? null, written_date_at: i.writtenDateAt ?? null, due_at: i.dueAt, overdue_days: i.overdueDays, risk: i.risk })),
        receipts: rcpts.map((r) => ({ receipt_id: r.id, txn_id: r.txnId, amount_inr: r.amountInr, credited_at: r.creditedAt, counted: r.counted, before_cutoff: r.beforeCutoff, duplicate_of: r.duplicateOfId ?? null })),
        tasks: tasks.map((t) => ({ task_id: t.id, title: t.title, status: t.status, due_at: t.dueAt, owner: team.get(t.ownerId) })),
        alerts: alerts.map((x) => ({ severity: x.severity, title: x.title, recommendation: x.recommendation })),
        recent_activity: db.activity.filter((e) => e.entity.id === d.id || invs.some((i) => i.id === e.entity.id)).slice(0, 6).map((e) => ({ at: e.at, summary: e.summary })),
        notes: d.notes ?? null,
        note: SIMULATED_NOTE,
      },
    };
  },

  get_collections: (a, { db }) => {
    const ledger = receiptLedger(db);
    const all = invoiceViews(db, ledger).filter((i) => i.status !== "void");
    const st = (a.status as string) ?? "all";
    const invs = all.filter((i) =>
      st === "outstanding" ? i.outstandingInr > 0 : st === "overdue" ? i.overdueDays > 0 : st === "partial" ? i.payState === "partial" : st === "after_cutoff" ? !i.dueBeforeCutoff && i.outstandingInr > 0 : st === "paid" ? i.payState === "paid" || i.payState === "overpaid" : true,
    );
    const counted = ledger.filter((r) => r.counted);
    return {
      ok: true,
      summary: `${invs.length} invoices`,
      sources: [...invs.map((i) => i.id), ...ledger.map((r) => r.id)],
      result: {
        ...asOf(db),
        invoices: invs.map((i) => ({ invoice_id: i.id, deal_id: i.dealId, account: i.accountName, tranche: i.tranche, amount_inr: i.amountInr, paid_inr: i.paidInr, outstanding_inr: i.outstandingInr, pay_state: i.payState, due_at: i.dueAt, due_before_cutoff: i.dueBeforeCutoff, overdue_days: i.overdueDays, accepted: !!i.acceptedAt, written_date: !!i.writtenDateAt, collect_probability: Math.round(i.collectProbability * 100) / 100, risk: i.risk })),
        receipts_summary: {
          counted: counted.length,
          cleared_before_cutoff_inr: counted.filter((r) => r.beforeCutoff).reduce((s, r) => s + r.amountInr, 0),
          late_after_cutoff_inr: counted.filter((r) => !r.beforeCutoff).reduce((s, r) => s + r.amountInr, 0),
          reversals_inr: counted.filter((r) => r.kind === "reversal").reduce((s, r) => s + r.amountInr, 0),
          ignored_duplicates: ledger.filter((r) => r.duplicateOfTxn).map((r) => ({ receipt_id: r.id, txn_id: r.txnId, amount_inr: r.amountInr, duplicate_of: r.duplicateOfId })),
          future_dated_not_counted: ledger.filter((r) => r.futureDated).map((r) => r.id),
        },
        rules: "Credits count once per transaction ID, only if credited strictly before 17 Apr 2027 09:30 IST; reversals net off; promises and invoices are not cash.",
        note: SIMULATED_NOTE,
      },
    };
  },

  get_bets: (_a, { db }) => {
    const m = computeModel(db);
    const team = new Map(db.team.map((t) => [t.id, t.name]));
    return {
      ok: true,
      summary: m.bets.map((b) => `${b.campaign.id} ${b.decisionLabel}`).join(", "),
      sources: m.bets.map((b) => b.campaign.id),
      result: {
        ...asOf(db),
        scoring: `Score = ${SCORE_WEIGHTS.cash * 100}% incremental pre-opening cash (scaled to the largest bet) + ${SCORE_WEIGHTS.feasibility * 100}% feasibility (1–5) + ${SCORE_WEIGHTS.efficiency * 100}% cash-per-rupee band (1–5).`,
        bets: m.bets.map((b) => ({
          id: b.campaign.id,
          rank: b.campaign.betRank,
          name: b.campaign.name,
          owner: team.get(b.campaign.ownerId),
          decision: b.decision,
          decision_label: b.decisionLabel,
          action: b.action,
          thresholds: b.thresholds.map((t) => ({ label: t.threshold.label, checkpoint: t.threshold.checkpoint.slice(0, 10), scale_at: t.threshold.scaleAt, change_at: t.threshold.changeAt, value_at_checkpoint: t.valueAtCheckpoint, value_now: t.valueNow, decision_at_checkpoint: t.decisionAtCheckpoint, decision_now: t.decision })),
          plan_extra_cash_inr: b.planCashInr,
          expected_attributed_cash_inr: b.expectedInr,
          cleared_attributed_cash_inr: b.clearedInr,
          planned_added_cost_inr: b.plannedCostInr,
          spent_inr: b.spentInr,
          plan_score: b.planScore,
          live_score: Math.round(b.liveScore * 10) / 10,
          rules: b.campaign.decisionRules,
        })),
        gates: m.gates.gates.map((g) => ({ id: g.id, label: g.label, supports: g.supports, passed: g.passed, due_yet: g.dueYet, checks: g.checks })),
        evidence_supports_target: m.gates.supported,
        gaps_to_next_target: m.gates.nextGap,
        note: SIMULATED_NOTE,
      },
    };
  },

  get_funnel: (a, { db, history }) => {
    if (a.scope === "history") {
      if (!history) throw new ToolError("The 2025 workbook is not loaded.");
      const opts = a.as_of ? { asOf: parseDate(String(a.as_of), 10), strict: false } : openingSnapshot(history);
      const s = historySnapshot(history, opts);
      return {
        ok: true,
        summary: `2025 funnel at ${opts.asOf.slice(0, 10)}`,
        sources: ["2025 workbook"],
        result: {
          snapshot: opts.asOf,
          strictly_before: !!opts.strict,
          workbook: history.sourceName,
          modified_workbook: !history.isOriginal,
          funnel: { brands_in_extract: s.totals.brands, outreach_attempts: s.reach.outreachAttempts, brands_contacted_by_outreach: s.reach.brandsContacted, introductions: s.reach.introductions, inbound_forms: s.reach.inboundForms, brands_replied: s.replies.brandsReplied, brands_positive: s.replies.brandsPositive, brands_meeting_held: s.meetings.brandsHeld, qualified_brands: s.qualification.qualifiedBrands, opportunities: s.opportunities.total, reached_proposal: s.opportunities.reachedProposal, cash_reached_proposal: s.opportunities.reachedProposalCash, confirmed: s.opportunities.confirmed },
          targets: s.targets,
          gaps: s.dataGaps,
        },
      };
    }
    const caseId = ((a.target_case as TargetCase) ?? db.settings.focusTarget) as TargetCase;
    const lanes = funnelByLane(db, caseId);
    const total = totalFunnel(db, caseId);
    const r = (x: number) => Math.round(x * 10) / 10;
    return {
      ok: true,
      summary: `Live funnel vs ${caseId}`,
      sources: lanes.map((l) => l.lane.id),
      result: {
        ...asOf(db),
        compared_to_case: caseId,
        total: { actual: total.actual, plan_full: total.plan, plan_to_date: Object.fromEntries(Object.entries(total.planToDate).map(([k, v]) => [k, r(v)])) },
        lanes: lanes.map((l) => ({
          lane: l.lane.id,
          label: l.lane.label,
          actual: l.actual,
          plan_full: Object.fromEntries(STAGES.map((s) => [s, r(l.plan[s])])),
          plan_to_date: Object.fromEntries(STAGES.map((s) => [s, r(l.planToDate[s])])),
          conversion: Object.fromEntries(Object.entries(l.conversion).map(([k, c]) => [k, { actual: c.actual === null ? null : Math.round(c.actual * 1000) / 10, plan: Math.round(c.plan * 1000) / 10, sample: c.n }])),
          bottleneck: l.bottleneck,
        })),
        assumptions: { cold: FUNNEL_RATES.cold, warm: FUNNEL_RATES.warm, plan_to_date: "Plan volumes phased linearly over each stage's planned window (assumption)." },
        note: SIMULATED_NOTE,
      },
    };
  },

  compare_slot_offers: (a, { db }) => {
    const sd = slotDecision(db, a.slot as SlotId);
    return {
      ok: true,
      summary: sd.leader ? `${sd.leader.accountName} leads` : "no contest",
      sources: [...sd.contenders.map((c) => c.deal.id), ...(sd.holder ? [sd.holder.id] : [])],
      result: {
        ...asOf(db),
        slot: sd.slotId,
        capacity: 1,
        holder: sd.holder ? sd.holder.id : null,
        contenders: sd.contenders.map((c) => ({ deal_id: c.deal.id, account: c.accountName, stage: c.deal.stage, value_inr: c.totalInr, pre_opening_inr: c.preOpeningInr, after_cutoff_inr: c.lateInr, after_cutoff_lines: c.lateLines, schedule: c.deal.schedule.map((s) => ({ label: s.label, amount_inr: s.amountInr, due_at: s.dueAt, written: !!s.writtenDateAt })), win_probability_normalised: Math.round(c.pWin * 100) / 100, funded_brief: c.funded })),
        leader: sd.leader?.deal.id ?? null,
        lead_inr: sd.leadInr,
        recommendation: sd.recommendation,
        what_flips_it: sd.flip,
        forecast_if_leader_awarded_inr: sd.scenarioIfLeader,
        forecast_if_runner_up_awarded_inr: sd.scenarioIfRunnerUp,
        note: `Comparison uses each offer's scheduled cash before the cutoff on current terms. ${SIMULATED_NOTE}`,
      },
    };
  },

  run_scenario: (a, { db }) => {
    const changes: ScenarioChange[] = [];
    for (const c of (a.changes as Record<string, unknown>[] | undefined) ?? []) {
      const t = c.type as string;
      if (t === "award_slot") {
        const d = resolveDeal(db, String(c.deal ?? ""));
        changes.push({ type: "award_slot", slotId: (c.slot as SlotId) ?? d.slotId ?? "founder", dealId: d.id });
        continue;
      }
      const d = resolveDeal(db, String(c.deal ?? ""));
      if (t === "move_due") {
        if (!c.new_due_date) throw new ToolError("move_due needs new_due_date.");
        changes.push({ type: "move_due", dealId: d.id, label: c.label as "deposit" | "balance" | "full" | undefined, newDueAt: parseDate(String(c.new_due_date)) });
      } else if (t === "set_stage") changes.push({ type: "set_stage", dealId: d.id, stage: c.stage as DealStage });
      else if (t === "set_value") changes.push({ type: "set_value", dealId: d.id, valueInr: Number(c.value_inr) });
      else if (t === "set_probability") changes.push({ type: "set_probability", dealId: d.id, probability: Number(c.probability) });
      else if (t === "drop_deal") changes.push({ type: "drop_deal", dealId: d.id });
    }
    const res = runScenario(db, { changes, closeRateMultiplier: a.close_rate_multiplier as number | undefined, dealSizeMultiplier: a.deal_size_multiplier as number | undefined, delayedShare: a.delayed_share as number | undefined, collectMultiplier: a.collect_multiplier as number | undefined });
    const slotMoves = changes.filter((c) => "dealId" in c).map((c) => (c as { dealId: string }).dealId);
    const founderAfter = changes.length ? slotDecision(applyScenario(db, { changes }).db, "founder") : null;
    return {
      ok: true,
      summary: `Δ ${inr(res.deltaInr)}`,
      sources: [...new Set(slotMoves)],
      result: {
        ...asOf(db),
        applied: res.applied,
        problems: res.problems,
        forecast_before_inr: res.base.forecastInr,
        forecast_after_inr: res.after.forecastInr,
        delta_inr: res.deltaInr,
        committed_before_inr: res.base.committedInr,
        committed_after_inr: res.after.committedInr,
        best_case_after_inr: res.after.bestCaseInr,
        targets_after: res.after.targets.map((t) => ({ case: t.id, gap_inr: t.gapInr })),
        changed_deals: res.changedDeals.slice(0, 10),
        founder_slot_after: founderAfter && founderAfter.leader ? { leader: founderAfter.leader.deal.id, leader_account: founderAfter.leader.accountName, lead_inr: founderAfter.leadInr, recommendation: founderAfter.recommendation } : null,
        persisted: false,
        note: "Scenario only — nothing was saved. Uses the forecast model's probability assumptions.",
      },
    };
  },

  get_trend: (_a, { db }) => {
    const t = weeklyTrend(db);
    return {
      ok: true,
      summary: `${t.length} weeks`,
      sources: ["weekly snapshots"],
      result: {
        ...asOf(db),
        weeks: t.map((w, i) => {
          const prev = t[i - 1];
          return {
            week_of: w.weekStart.slice(0, 10),
            as_of: w.asOf,
            totals: { ...w.counts, cleared_cash_inr: w.cashInr },
            change_vs_prev_week: prev ? { ...Object.fromEntries(STAGES.map((s) => [s, w.counts[s] - prev.counts[s]])), cleared_cash_inr: w.cashInr - prev.cashInr } : null,
            by_lane: w.byLane,
          };
        }),
        note: "The last week is partial (to the simulated now).",
      },
    };
  },

  get_workload: (_a, { db }) => {
    const w = computeModel(db).workload;
    return { ok: true, summary: `${w.length} people`, sources: w.map((x) => x.memberId), result: { ...asOf(db), people: w, capacity_assumption: "15 new accounts and 3 meeting slots per account owner per week (Step 4)." } };
  },

  query_records: (a, { db }) => {
    const table = String(a.table);
    if (!LIVE_TABLES.includes(table as (typeof LIVE_TABLES)[number])) throw new ToolError(`Unknown table ${table}.`);
    const rows = liveRows(db, table);
    const res = runQuery(rows, { filters: a.filters as Filter[] | undefined, groupBy: a.group_by as string[] | undefined, metrics: a.metrics as Metric[] | undefined, sort: a.sort as { field: string; dir?: "asc" | "desc" } | undefined, fields: a.fields as string[] | undefined, limit: a.limit as number | undefined });
    const idField = Object.keys(rows[0] ?? {})[0];
    return {
      ok: true,
      summary: `${res.matched} ${table} rows`,
      sources: res.rows ? res.rows.slice(0, 20).map((r) => String(r[idField] ?? "")) : [table],
      result: { ...asOf(db), table, matched: res.matched, truncated: res.truncated, rows: res.rows, groups: res.groups, note: SIMULATED_NOTE },
    };
  },

  query_history: (a, { history }) => {
    if (!history) throw new ToolError("The 2025 workbook is not loaded.");
    const table = String(a.table);
    const asOfArg = a.as_of ? String(a.as_of) : null;
    const snap = asOfArg === "none" ? null : asOfArg ? { asOf: parseDate(asOfArg, 10), strict: false } : openingSnapshot(history);
    const latestOnly = a.latest_only === undefined ? table === "qualification" || table === "opportunity_history" : Boolean(a.latest_only);
    const rows = historyTable(history, table, snap, latestOnly);
    const res = runQuery(rows, { filters: a.filters as Filter[] | undefined, groupBy: a.group_by as string[] | undefined, metrics: a.metrics as Metric[] | undefined, sort: a.sort as { field: string; dir?: "asc" | "desc" } | undefined, fields: a.fields as string[] | undefined, limit: a.limit as number | undefined });
    return {
      ok: true,
      summary: `${res.matched} ${table} rows (2025)`,
      sources: ["2025 workbook"],
      result: { workbook: history.sourceName, modified_workbook: !history.isOriginal, snapshot: snap ? snap.asOf : "all rows", strictly_before: !!snap?.strict, latest_only: latestOnly, table, matched: res.matched, truncated: res.truncated, rows: res.rows, groups: res.groups },
    };
  },

  get_history_benchmark: (a, { history }) => {
    if (!history) throw new ToolError("The 2025 workbook is not loaded.");
    const opts = a.as_of ? { asOf: parseDate(String(a.as_of), 10), strict: false } : openingSnapshot(history);
    const s = historySnapshot(history, opts);
    return {
      ok: true,
      summary: `2025 benchmark at ${opts.asOf.slice(0, 10)}`,
      sources: ["2025 workbook"],
      result: {
        workbook: history.sourceName,
        modified_workbook: !history.isOriginal,
        // Plain-language headline so models don't conflate partnerships with cash deals.
        headline: `${s.opportunities.confirmed.count} confirmed partnerships at the snapshot: ${s.opportunities.confirmed.cash} cash-type worth ${inr(s.opportunities.confirmed.cashValueInr)} in confirmed (contract) value and ${s.opportunities.confirmed.inKind} in-kind worth ${inr(s.opportunities.confirmed.inKindValueInr)}. No invoices, payment terms or bank receipts exist, so cleared cash is unknown.`,
        snapshot: opts.asOf,
        strictly_before: !!opts.strict,
        reach: s.reach,
        replies: s.replies,
        meetings: s.meetings,
        qualification: s.qualification,
        opportunities: s.opportunities,
        by_campaign: s.byCampaign,
        by_industry: s.byIndustry,
        deal_stats: { ...s.dealStats, values: s.dealStats.values.slice(0, 20) },
        timing: s.timing,
        targets: s.targets,
        import_notes: history.importNotes,
        data_gaps: s.dataGaps,
      },
    };
  },

  get_plan_and_assumptions: (a) => {
    const topic = (a.topic as string) ?? "all";
    const want = (t: string) => topic === "all" || topic === t;
    return {
      ok: true,
      summary: `Plan: ${topic}`,
      sources: ["plan"],
      result: {
        ...(want("targets") ? { planning_cases: PLANNING_CASES } : {}),
        ...(want("rate_card") ? { rate_card: Object.values(PACKAGES) } : {}),
        ...(want("funnel") ? { funnel_rates: FUNNEL_RATES } : {}),
        ...(want("bets") ? { bets: BETS, scoring: { weights: SCORE_WEIGHTS, efficiency_bands: "cash per rupee <1× =1, 1–<2× =2, 2–<3× =3, 3–<5× =4, ≥5× =5", example_band_for_bet1: efficiencyBand(480_000 / 200_000) } } : {}),
        ...(want("gates") ? { gates: GATES } : {}),
        ...(want("rejected") ? { deprioritised_or_rejected: REJECTED_IDEAS } : {}),
        ...(want("assumptions") ? { register: REGISTER } : {}),
      },
    };
  },

  describe_data: (a, { db, history }) => {
    if (a.dataset === "history") {
      if (!history) throw new ToolError("The 2025 workbook is not loaded.");
      return {
        ok: true,
        summary: "2025 data dictionary",
        sources: ["2025 workbook"],
        result: {
          workbook: history.sourceName,
          modified_workbook: !history.isOriginal,
          tables: { brands: history.brands.length, contacts: history.contacts.length, campaigns: history.campaigns.length, interactions: history.interactions.length, qualification: history.qualification.length, opportunities: history.opportunities.length, opportunity_history: history.opportunityHistory.length, activations: history.activations.length, targets: history.targets.length },
          field_guide: history.fieldGuide.map((f) => `${f.source_table}.${f.field} (${f.data_type}): ${f.meaning}`),
          read_me: history.readme.map((r) => r.description),
          derived_fields: "query_history adds 'industry' to interactions/qualification/opportunities/opportunity_history and 'support_type' + 'originating_campaign_name' to opportunity_history.",
          import_notes: history.importNotes,
          not_in_data: ["invoices", "payment terms", "bank receipts / cleared cash", "sponsor budgets", "acquisition spend", "contract documents"],
        },
      };
    }
    const tables = Object.fromEntries(LIVE_TABLES.map((t) => [t, Object.keys(liveRows(db, t)[0] ?? {})]));
    return {
      ok: true,
      summary: "Live data dictionary",
      sources: ["live schema"],
      result: {
        ...asOf(db),
        tables,
        row_counts: { deals: db.deals.length, accounts: db.accounts.length, invoices: db.invoices.length, receipts: db.receipts.length, tasks: db.tasks.length, campaigns: db.campaigns.length },
        notes: [
          "Money fields are whole INR. Dates are ISO with +05:30.",
          "Campaign ids: OW warm operating, OC cold operating, B1–B5 bets (B3 attributes moved balances, B4 attributes upgrade increments).",
          "Account stage values: targeted, contacted, neutral_reply, positive_reply, declined, meeting_held, proposal, negotiating, signed, on_hold, lost, disqualified, opted_out.",
        ],
        not_in_data: ["sponsor satisfaction or NPS", "real sponsor budgets or approvals", "competitor events' sponsorship prices", "attendee counts for 2027", "actual bank statements (receipts are simulated)", "marketing spend by channel beyond effort allowances"],
        note: SIMULATED_NOTE,
      },
    };
  },

  calculate: (a) => {
    const expr = String(a.expression);
    const value = evaluate(expr);
    const rounded = Math.round(value * 100) / 100;
    // If the result is a rupee amount, this is how to write it; ignore for counts and percentages.
    return { ok: true, summary: `${expr} = ${rounded}`, sources: [], result: { expression: expr, value, rounded, if_rupees_fmt: moneyText(value) } };
  },

  /* ---------------- actions (pending until the user confirms) ---------------- */

  propose_task: (a, { db }) => {
    const owner = resolveMember(db, String(a.owner));
    const due = parseDate(String(a.due_date));
    let link: ActionProposal["payload"]["link"] = undefined;
    if (a.linked_id) {
      const id = String(a.linked_id);
      const type = (a.linked_type as string) ?? (id.startsWith("INV") ? "invoice" : id.startsWith("D") ? "deal" : id.startsWith("AC") ? "account" : "campaign");
      const exists = type === "deal" ? db.deals.some((d) => d.id === id) : type === "invoice" ? db.invoices.some((i) => i.id === id) : type === "account" ? db.accounts.some((x) => x.id === id) : db.campaigns.some((c) => c.id === id);
      if (!exists) throw new ToolError(`Linked ${type} ${id} does not exist.`);
      link = { type, id };
    }
    const action: ActionProposal = {
      id: newActionId(),
      kind: "task",
      title: String(a.title),
      rationale: a.rationale as string | undefined,
      preview: [
        { label: "Owner", value: `${owner.name} (${owner.role})` },
        { label: "Due", value: fmtDay(due) },
        { label: "Priority", value: String(a.priority ?? "medium") },
        ...(link ? [{ label: "Linked", value: `${(link as { type: string }).type} ${(link as { id: string }).id}` }] : []),
        ...(a.cash_at_stake_inr ? [{ label: "Cash at stake", value: inr(Number(a.cash_at_stake_inr)) }] : []),
      ],
      payload: { title: String(a.title), detail: a.detail ?? a.rationale ?? "", ownerId: owner.id, dueAt: due, priority: (a.priority as string) ?? "medium", link, cashAtStakeInr: a.cash_at_stake_inr },
      status: "pending",
    };
    return { ok: true, summary: `Proposed task: ${action.title}`, sources: link ? [(link as { id: string }).id] : [], action, result: { status: "pending_user_confirmation", action_id: action.id, preview: action.preview, instruction: "Tell the user to review and confirm the card. Do not claim the task exists yet." } };
  },

  propose_update: (a, { db }) => {
    const entity = String(a.entity);
    const id = String(a.id);
    const changes = (a.changes as { field: string; value: string }[]) ?? [];
    if (!changes.length) throw new ToolError("No changes given.");
    const preview: { label: string; value: string }[] = [];
    const payload: Record<string, unknown> = { entity, id, changes: [] as unknown[] };
    const push = (field: string, value: unknown, label: string, before: unknown) => {
      (payload.changes as unknown[]).push({ field, value });
      preview.push({ label, value: `${fmt(before)} → ${fmt(value)}` });
    };
    if (entity === "deal") {
      const d = resolveDeal(db, id);
      payload.id = d.id;
      for (const c of changes) {
        if (c.field === "stage") {
          const allowed: DealStage[] = ["proposal_sent", "negotiating", "signed", "on_hold", "lost"];
          if (!allowed.includes(c.value as DealStage)) throw new ToolError(`stage must be one of ${allowed.join(", ")}`);
          if (c.value === "signed" && d.slotId && db.deals.some((x) => x.slotId === d.slotId && x.stage === "signed" && x.id !== d.id)) throw new ToolError(`The ${d.slotId} slot is already held; cannot sign ${d.id}.`);
          push("stage", c.value, "Stage", d.stage);
        } else if (c.field === "value_inr") {
          const v = Number(String(c.value).replace(/[₹,]/g, ""));
          if (!Number.isFinite(v) || v <= 0) throw new ToolError("value_inr must be a positive number.");
          push("valueInr", v, `Value${v < d.floorInr ? " (below floor!)" : ""}`, d.valueInr);
        } else if (c.field === "owner") {
          const m = resolveMember(db, c.value);
          push("ownerId", m.id, "Owner", db.team.find((t) => t.id === d.ownerId)?.name);
        } else if (c.field === "next_action") push("nextAction", c.value, "Next action", d.nextAction);
        else if (c.field === "next_action_due") push("nextActionDue", parseDate(c.value), "Next action due", d.nextActionDue);
        else if (c.field === "expected_sign_at") push("expectedSignAt", parseDate(c.value), "Expected signature", d.expectedSignAt);
        else if (c.field === "probability") {
          const p = Number(c.value);
          if (!(p >= 0 && p <= 1)) throw new ToolError("probability must be between 0 and 1.");
          push("probabilityOverride", p, "Win probability override", d.probabilityOverride);
        } else if (c.field === "funded_brief_at") push("fundedBriefAt", c.value === "now" ? db.settings.now : parseDate(c.value), "Funded brief", d.fundedBriefAt);
        else if (c.field === "notes") push("notes", c.value, "Notes", d.notes);
        else throw new ToolError(`Field "${c.field}" cannot be changed on a deal.`);
      }
    } else if (entity === "schedule_line") {
      const [dealRef, label] = id.split(":");
      const d = resolveDeal(db, dealRef);
      const line = d.schedule.find((s) => s.label === label);
      if (!line) throw new ToolError(`${d.id} has no "${label}" payment line. Lines: ${d.schedule.map((s) => s.label).join(", ")}.`);
      payload.id = `${d.id}:${label}`;
      for (const c of changes) {
        if (c.field === "due_at") {
          const v = parseDate(c.value);
          push("dueAt", v, `${label} due date${isBefore(v, db.settings.cutoff) ? "" : " (still after cutoff!)"}`, line.dueAt);
        } else if (c.field === "written_date_at") push("writtenDateAt", c.value === "now" ? db.settings.now : parseDate(c.value), "Confirmed in writing", line.writtenDateAt);
        else if (c.field === "amount_inr") push("amountInr", Number(c.value), "Amount", line.amountInr);
        else throw new ToolError(`Field "${c.field}" cannot be changed on a schedule line.`);
      }
    } else if (entity === "invoice") {
      const inv = db.invoices.find((i) => i.id.toLowerCase() === id.toLowerCase());
      if (!inv) throw new ToolError(`Invoice ${id} does not exist.`);
      payload.id = inv.id;
      for (const c of changes) {
        if (c.field === "due_at") push("dueAt", parseDate(c.value), "Due date", inv.dueAt);
        else if (c.field === "accepted_at") push("acceptedAt", c.value === "now" ? db.settings.now : parseDate(c.value), "Accepted", inv.acceptedAt);
        else if (c.field === "written_date_at") push("writtenDateAt", c.value === "now" ? db.settings.now : parseDate(c.value), "Written date", inv.writtenDateAt);
        else if (c.field === "notes") push("notes", c.value, "Notes", inv.notes);
        else throw new ToolError(`Field "${c.field}" cannot be changed on an invoice.`);
      }
    } else if (entity === "task") {
      const t = db.tasks.find((x) => x.id.toLowerCase() === id.toLowerCase());
      if (!t) throw new ToolError(`Task ${id} does not exist.`);
      payload.id = t.id;
      for (const c of changes) {
        if (c.field === "status") {
          if (!["open", "in_progress", "done", "cancelled"].includes(c.value)) throw new ToolError("status must be open, in_progress, done or cancelled.");
          push("status", c.value, "Status", t.status);
        } else if (c.field === "due_at") push("dueAt", parseDate(c.value), "Due", t.dueAt);
        else if (c.field === "owner") {
          const m = resolveMember(db, c.value);
          push("ownerId", m.id, "Owner", db.team.find((x) => x.id === t.ownerId)?.name);
        } else if (c.field === "priority") push("priority", c.value, "Priority", t.priority);
        else if (c.field === "title") push("title", c.value, "Title", t.title);
        else throw new ToolError(`Field "${c.field}" cannot be changed on a task.`);
      }
    } else if (entity === "campaign") {
      const cmp = db.campaigns.find((x) => x.id.toLowerCase() === id.toLowerCase());
      if (!cmp) throw new ToolError(`Campaign ${id} does not exist.`);
      payload.id = cmp.id;
      for (const c of changes) {
        if (c.field === "status") {
          if (!["active", "scaled", "changed", "paused", "stopped", "completed"].includes(c.value)) throw new ToolError("Invalid campaign status.");
          push("status", c.value, "Status", cmp.status);
        } else if (c.field === "effort_spent_inr") push("effortSpentInr", Number(c.value), "Effort spent", cmp.effortSpentInr);
        else if (c.field === "effort_budget_inr") push("effortBudgetInr", Number(c.value), "Effort budget", cmp.effortBudgetInr);
        else if (c.field === "notes") push("notes", c.value, "Notes", cmp.notes);
        else throw new ToolError(`Field "${c.field}" cannot be changed on a campaign.`);
      }
    } else if (entity === "slot") {
      const slot = id as SlotId;
      const c = changes.find((x) => x.field === "award_to");
      if (!c) throw new ToolError("Slot updates need field award_to (deal ID).");
      const d = resolveDeal(db, c.value);
      if (d.slotId !== slot) throw new ToolError(`${d.id} is not competing for the ${slot} slot.`);
      payload.id = slot;
      push("award_to", d.id, `Award ${slot} slot`, "unawarded");
      preview.push({ label: "Effect", value: "Signs the winner, issues its invoices, puts other contenders on hold" });
    } else throw new ToolError(`Unknown entity ${entity}.`);
    const action: ActionProposal = { id: newActionId(), kind: "update", title: `Update ${entity.replace("_", " ")} ${payload.id}`, rationale: a.rationale as string | undefined, preview, payload, status: "pending" };
    return { ok: true, summary: `Proposed update to ${payload.id}`, sources: [String(payload.id).split(":")[0]], action, result: { status: "pending_user_confirmation", action_id: action.id, preview, instruction: "Ask the user to confirm the card. Do not claim the change is saved yet." } };
  },

  propose_receipt: (a, { db }) => {
    const draft = {
      invoiceId: String(a.invoice_id).toUpperCase(),
      amountInr: Number(a.amount_inr),
      txnId: String(a.txn_id),
      creditedAt: normalize(parseDate(String(a.credited_at), 12)),
      method: ((a.method as string) ?? "NEFT") as "NEFT",
      note: a.note as string | undefined,
    };
    const check = validateReceipt(db, draft);
    if (!check.ok) return { ok: false, summary: "Receipt rejected by validation", sources: [draft.invoiceId], result: { status: "rejected_by_validation", errors: check.errors, warnings: check.warnings } };
    const inv = db.invoices.find((i) => i.id === draft.invoiceId)!;
    const action: ActionProposal = {
      id: newActionId(),
      kind: "receipt",
      title: `Record ${inr(draft.amountInr)} credit on ${inv.id}`,
      preview: [
        { label: "Transaction", value: draft.txnId },
        { label: "Credited", value: fmtLong(draft.creditedAt) },
        { label: "Counts toward KPI", value: check.effect.beforeCutoff ? `Yes (+${inr(check.effect.kpiDeltaInr)})` : "No — after cutoff (late cash)" },
        { label: "Outstanding after", value: inr(check.effect.outstandingAfterInr) },
        ...check.warnings.map((w) => ({ label: "Note", value: w })),
      ],
      payload: draft as unknown as Record<string, unknown>,
      status: "pending",
    };
    return { ok: true, summary: action.title, sources: [inv.id], action, result: { status: "pending_user_confirmation", action_id: action.id, validation_warnings: check.warnings, kpi_effect_inr: check.effect.kpiDeltaInr, instruction: "Ask the user to confirm the card. Do not claim the receipt is recorded yet." } };
  },
};

function fmt(v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "number") return v >= 1000 ? inr(v) : String(v);
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}T/.test(s) ? fmtDay(s) : s;
}

/** "₹4,77,000 (₹4.77L)" at a lakh and above, "₹75,000" below. */
function moneyText(n: number): string {
  return Math.abs(n) >= 100_000 ? `${inr(n)} (${inrc(n)})` : inr(n);
}

/**
 * Adds "<field>_fmt" next to every rupee amount ("…_inr" / "inr") so the model quotes figures
 * verbatim instead of converting units itself — unit conversion is where models slip
 * (e.g. reading 477000 and writing ₹7.77L). Numbers stay numeric for the calculate tool.
 */
export function withMoneyText(v: unknown, depth = 0): unknown {
  if (depth > 8 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => withMoneyText(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    out[k] = withMoneyText(x, depth + 1);
    if (typeof x === "number" && Number.isFinite(x) && /(^|_)inr$/.test(k)) out[`${k}_fmt`] = moneyText(x);
  }
  return out;
}

export function executeTool(name: string, rawArgs: Record<string, unknown> | undefined, ctx: ToolContext): ToolOutcome {
  try {
    const fn = impl[name];
    if (!fn) throw new ToolError(`Unknown tool "${name}".`);
    const args = validateArgs(name, rawArgs ?? {});
    const out = fn(args, ctx);
    return out.ok ? { ...out, result: withMoneyText(out.result) as Record<string, unknown> } : out;
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    return { ok: false, summary: msg.slice(0, 120), sources: [], result: { error: msg } };
  }
}

export const TOOL_LABELS: Record<string, string> = {
  get_kpis: "Checked cash KPIs",
  get_alerts: "Scanned risks",
  list_deals: "Listed deals",
  get_deal: "Opened deal",
  get_collections: "Checked collections",
  get_bets: "Evaluated bets & gates",
  get_funnel: "Analysed funnel",
  compare_slot_offers: "Compared slot offers",
  run_scenario: "Ran scenario",
  get_trend: "Pulled weekly trend",
  get_workload: "Checked workload",
  query_records: "Queried live data",
  query_history: "Queried 2025 workbook",
  get_history_benchmark: "Read 2025 benchmark",
  get_plan_and_assumptions: "Read plan & assumptions",
  describe_data: "Read data dictionary",
  calculate: "Calculated",
  propose_task: "Drafted task",
  propose_update: "Drafted update",
  propose_receipt: "Drafted receipt",
};
