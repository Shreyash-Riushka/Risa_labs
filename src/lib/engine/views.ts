/**
 * Flat, derived rows for every live table. The UI tables and the copilot's `query_records`
 * tool read the same rows, so a number on screen and a number in a chat answer always agree.
 */
import type { LiveDB } from "../types";
import { PACKAGES, SECTORS } from "../plan";
import { diffDays, isBefore, toMs } from "../time";
import { invoiceViews, receiptLedger } from "./collections";
import { forecastCash, type Forecast } from "./forecast";
import { accountStage } from "./funnel";
import type { Rec } from "./query";

export const LIVE_TABLES = ["deals", "accounts", "invoices", "receipts", "tasks", "campaigns", "team", "inventory", "activity"] as const;
export type LiveTable = (typeof LIVE_TABLES)[number];

export function liveRows(db: LiveDB, table: string, fc: Forecast = forecastCash(db)): Rec[] {
  const team = new Map(db.team.map((t) => [t.id, t.name]));
  const accounts = new Map(db.accounts.map((a) => [a.id, a]));
  const campaigns = new Map(db.campaigns.map((c) => [c.id, c]));
  const now = db.settings.now;
  switch (table) {
    case "deals":
      return db.deals.map((d) => {
        const a = accounts.get(d.accountId);
        const f = fc.deals.find((x) => x.dealId === d.id);
        return {
          deal_id: d.id,
          account: a?.name ?? d.accountId,
          account_id: d.accountId,
          real_company: !!a?.isRealCompany,
          sector: a ? SECTORS[a.sector] : null,
          campaign_id: d.campaignId,
          campaign: campaigns.get(d.campaignId)?.shortName ?? d.campaignId,
          lane: a?.route ?? null,
          package: d.packageCode,
          package_name: PACKAGES[d.packageCode].name,
          stage: d.stage,
          value_inr: d.valueInr,
          ask_inr: d.askInr,
          floor_inr: d.floorInr,
          below_floor: d.valueInr < d.floorInr,
          in_kind_inr: d.inKindValueInr,
          win_probability: f ? Math.round(f.pWin * 100) / 100 : 0,
          pre_opening_scheduled_inr: f?.scheduledPreInr ?? 0,
          after_cutoff_inr: f?.lateInr ?? 0,
          cleared_inr: f?.clearedInr ?? 0,
          expected_additional_inr: f?.expectedInr ?? 0,
          forecast_inr: f?.forecastInr ?? 0,
          funded_brief: !!d.fundedBriefAt,
          funded_brief_at: d.fundedBriefAt ?? null,
          proposal_at: d.proposalAt,
          signed_at: d.signedAt ?? null,
          expected_sign_at: d.expectedSignAt ?? null,
          lost_reason: d.lostReason ?? null,
          slot: d.slotId ?? null,
          category: d.category ?? null,
          upgrade_status: d.upgrade?.status ?? null,
          upgrade_increment_inr: d.upgrade?.status === "accepted" ? d.upgrade.incrementInr : 0,
          days_since_activity: Math.floor(diffDays(now, d.lastActivityAt)),
          owner: team.get(d.ownerId) ?? d.ownerId,
          owner_id: d.ownerId,
          buyer: d.buyerTitle,
          kpi: d.kpi,
          next_action: d.nextAction ?? null,
          next_action_due: d.nextActionDue ?? null,
          procurement_note: d.procurementNote ?? null,
        };
      });
    case "accounts":
      return db.accounts.map((a) => ({
        account_id: a.id,
        name: a.name,
        real_company: a.isRealCompany,
        sector: SECTORS[a.sector],
        campaign_id: a.campaignId,
        campaign: campaigns.get(a.campaignId)?.shortName ?? a.campaignId,
        route: a.route,
        source: a.source,
        stage: accountStage(db, a.id),
        owner: team.get(a.ownerId) ?? a.ownerId,
        first_touch_at: a.firstTouchAt ?? null,
        route_verified_at: a.routeVerifiedAt ?? null,
        replied_at: a.repliedAt ?? null,
        reply_sentiment: a.replySentiment ?? null,
        meeting_at: a.meetingAt ?? null,
        disqualified_reason: a.disqualifiedReason ?? null,
        next_action: a.nextAction ?? null,
        next_action_due: a.nextActionDue ?? null,
        evidence: a.evidence ?? null,
      }));
    case "invoices":
      return invoiceViews(db).map((i) => ({
        invoice_id: i.id,
        deal_id: i.dealId,
        account: i.accountName,
        tranche: i.tranche,
        amount_inr: i.amountInr,
        status: i.status,
        pay_state: i.payState,
        paid_inr: i.paidInr,
        outstanding_inr: i.outstandingInr,
        issued_at: i.issuedAt,
        accepted_at: i.acceptedAt ?? null,
        written_date_at: i.writtenDateAt ?? null,
        due_at: i.dueAt,
        original_due_at: i.originalDueAt ?? null,
        due_before_cutoff: i.dueBeforeCutoff,
        overdue_days: i.overdueDays,
        risk: i.risk,
        collect_probability: Math.round(i.collectProbability * 100) / 100,
        expected_inr: i.expectedInr,
        owner: team.get(i.ownerId) ?? i.ownerId,
      }));
    case "receipts":
      return receiptLedger(db).map((r) => ({
        receipt_id: r.id,
        txn_id: r.txnId,
        invoice_id: r.invoiceId,
        deal_id: r.dealId,
        account: accounts.get(db.deals.find((d) => d.id === r.dealId)?.accountId ?? "")?.name ?? null,
        amount_inr: r.amountInr,
        kind: r.kind,
        credited_at: r.creditedAt,
        method: r.method,
        source: r.source,
        counted_in_kpi: r.counted && r.beforeCutoff,
        before_cutoff: r.beforeCutoff,
        duplicate_of: r.duplicateOfTxn ? r.duplicateOfId ?? null : null,
        future_dated: r.futureDated,
        note: r.note ?? null,
      }));
    case "tasks":
      return db.tasks.map((t) => ({
        task_id: t.id,
        title: t.title,
        owner: team.get(t.ownerId) ?? t.ownerId,
        owner_id: t.ownerId,
        status: t.status,
        priority: t.priority,
        due_at: t.dueAt,
        overdue: (t.status === "open" || t.status === "in_progress") && isBefore(t.dueAt, now),
        link_type: t.link?.type ?? null,
        link_id: t.link?.id ?? null,
        source: t.source,
        cash_at_stake_inr: t.cashAtStakeInr ?? 0,
        created_at: t.createdAt,
        completed_at: t.completedAt ?? null,
      }));
    case "campaigns":
      return db.campaigns.map((c) => ({
        campaign_id: c.id,
        name: c.name,
        kind: c.kind,
        bet_rank: c.betRank ?? null,
        lane: c.lane,
        status: c.status,
        owner: team.get(c.ownerId) ?? c.ownerId,
        effort_budget_inr: c.effortBudgetInr,
        effort_spent_inr: c.effortSpentInr,
        plan_accounts: c.plan.accounts,
        plan_signed: c.plan.signed,
        plan_pre_opening_cash_inr: c.plan.preOpeningCashInr,
        plan_added_cost_inr: c.plan.addedCostInr,
        accounts: db.accounts.filter((a) => a.campaignId === c.id).length,
        contacted: db.accounts.filter((a) => a.campaignId === c.id && a.firstTouchAt && toMs(a.firstTouchAt) <= toMs(now)).length,
        deals: db.deals.filter((d) => d.campaignId === c.id).length,
        signed: db.deals.filter((d) => d.campaignId === c.id && d.stage === "signed").length,
        forecast_inr: fc.deals.filter((d) => d.campaignId === c.id).reduce((a, d) => a + d.forecastInr, 0),
      }));
    case "team":
      return db.team.map((t) => ({ member_id: t.id, name: t.name, role: t.role, focus: t.focus, weekly_account_capacity: t.weeklyAccountCapacity ?? null, weekly_meeting_slots: t.weeklyMeetingSlots ?? null }));
    case "inventory":
      return db.inventory.map((i) => ({ key: i.key, label: i.label, cap: i.cap, approved_extra: i.approvedExtra, requested_extra: i.requestedExtra, approved: i.approved, conditional: !!i.conditional, note: i.note ?? null }));
    case "activity":
      return db.activity.map((e) => ({ id: e.id, at: e.at, actor: e.actor, action: e.action, entity_type: e.entity.type, entity_id: e.entity.id, summary: e.summary }));
    default:
      throw new Error(`Unknown table "${table}". Use one of: ${LIVE_TABLES.join(", ")}.`);
  }
}
