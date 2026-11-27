/**
 * Inventory usage vs caps, exclusive-slot decisions ("one slot, two offers") and category conflicts.
 */
import type { Deal, InventoryKey, LiveDB, SlotId } from "../types";
import { isBefore, toMs, fmtDay } from "../time";
import { inr } from "../format";
import { forecastCash, isOpenStage, runScenario } from "./forecast";

export interface InventoryUse {
  key: InventoryKey;
  label: string;
  cap: number;
  approvedExtra: number;
  requestedExtra: number;
  capacity: number;
  committed: number;
  pipeline: number;
  ifAllSign: number;
  status: "ok" | "tight" | "over_if_all_sign" | "over";
  holder?: string;
  conditional?: boolean;
  approved: boolean;
  note?: string;
}

const SLOT_KEYS: SlotId[] = ["presenting", "founder", "student", "social"];

export function inventoryUsage(db: LiveDB): InventoryUse[] {
  const signed = db.deals.filter((d) => d.stage === "signed");
  const open = db.deals.filter((d) => d.stage === "proposal_sent" || d.stage === "negotiating");
  return db.inventory.map((it) => {
    const capacity = it.cap + it.approvedExtra;
    let committed = 0;
    let pipeline = 0;
    let holder: string | undefined;
    if (SLOT_KEYS.includes(it.key as SlotId)) {
      const h = signed.find((d) => d.slotId === it.key);
      committed = h ? 1 : 0;
      holder = h?.id;
      pipeline = !h && open.some((d) => d.slotId === it.key) ? 1 : 0;
    } else {
      const k = it.key as "expo" | "placements" | "followUps";
      committed = signed.reduce((a, d) => a + d.inventory[k], 0);
      // one winner per exclusive slot
      const seenSlot = new Set<string>();
      for (const d of open.sort((a, b) => b.valueInr - a.valueInr)) {
        if (d.slotId) {
          if (seenSlot.has(d.slotId) || signed.some((s) => s.slotId === d.slotId)) continue;
          seenSlot.add(d.slotId);
        }
        pipeline += d.inventory[k];
      }
    }
    const ifAllSign = committed + pipeline;
    const status: InventoryUse["status"] = committed > capacity ? "over" : ifAllSign > capacity ? "over_if_all_sign" : ifAllSign === capacity && capacity > 0 ? "tight" : "ok";
    return { key: it.key, label: it.label, cap: it.cap, approvedExtra: it.approvedExtra, requestedExtra: it.requestedExtra, capacity, committed, pipeline, ifAllSign, status, holder, conditional: it.conditional, approved: it.approved, note: it.note };
  });
}

export interface Contender {
  deal: Deal;
  accountName: string;
  preOpeningInr: number;
  lateInr: number;
  totalInr: number;
  pWin: number;
  lateLines: { label: string; amountInr: number; dueAt: string }[];
  funded: boolean;
}

export interface SlotDecision {
  slotId: SlotId;
  capacity: number;
  holder: Deal | null;
  contenders: Contender[];
  leader: Contender | null;
  runnerUp: Contender | null;
  leadInr: number;
  recommendation: string;
  flip: string | null;
  scenarioIfLeader: number | null;
  scenarioIfRunnerUp: number | null;
}

export function slotDecision(db: LiveDB, slotId: SlotId): SlotDecision {
  const accounts = new Map(db.accounts.map((a) => [a.id, a.name]));
  const holder = db.deals.find((d) => d.slotId === slotId && d.stage === "signed") ?? null;
  const fc = forecastCash(db);
  const contenders: Contender[] = db.deals
    .filter((d) => d.slotId === slotId && isOpenStage(d.stage))
    .map((d) => {
      const pre = d.schedule.filter((s) => isBefore(s.dueAt, db.settings.cutoff));
      const late = d.schedule.filter((s) => !isBefore(s.dueAt, db.settings.cutoff));
      return {
        deal: d,
        accountName: accounts.get(d.accountId) ?? d.accountId,
        preOpeningInr: pre.reduce((a, s) => a + s.amountInr, 0),
        lateInr: late.reduce((a, s) => a + s.amountInr, 0),
        totalInr: d.valueInr,
        pWin: fc.deals.find((x) => x.dealId === d.id)?.pWin ?? 0,
        lateLines: late.map((s) => ({ label: s.label, amountInr: s.amountInr, dueAt: s.dueAt })),
        funded: !!d.fundedBriefAt,
      };
    })
    .sort((a, b) => b.preOpeningInr - a.preOpeningInr || b.pWin - a.pWin || b.totalInr - a.totalInr);

  const leader = contenders[0] ?? null;
  const runnerUp = contenders[1] ?? null;
  const leadInr = leader && runnerUp ? leader.preOpeningInr - runnerUp.preOpeningInr : 0;
  let recommendation = "";
  let flip: string | null = null;
  let scenarioIfLeader: number | null = null;
  let scenarioIfRunnerUp: number | null = null;
  const deadline = fmtDay(db.settings.internalDeadline);

  if (holder) {
    recommendation = `Slot held by ${accounts.get(holder.accountId)} (${holder.id}). Offer other contenders a non-exclusive package.`;
  } else if (leader && runnerUp) {
    scenarioIfLeader = runScenario(db, { changes: [{ type: "award_slot", slotId, dealId: leader.deal.id }] }).after.forecastInr;
    scenarioIfRunnerUp = runScenario(db, { changes: [{ type: "award_slot", slotId, dealId: runnerUp.deal.id }] }).after.forecastInr;
    if (leadInr > 0) {
      recommendation = `${leader.accountName} leads by ${inr(leadInr)} on current terms (${inr(leader.preOpeningInr)} vs ${inr(runnerUp.preOpeningInr)} before opening).`;
      const needed = leadInr + 1;
      const movable = runnerUp.lateInr;
      if (movable >= needed) {
        const line = runnerUp.lateLines[0];
        flip = `Moving ${inr(line.amountInr)} from ${fmtDay(line.dueAt)} to ${deadline} or earlier would put ${runnerUp.accountName} ahead (${inr(runnerUp.preOpeningInr + movable)} vs ${inr(leader.preOpeningInr)}). Keep ${leader.accountName} available while the date is verified.`;
      } else {
        flip = `${runnerUp.accountName} cannot overtake on timing alone: it would need ${inr(needed)} more before opening and only ${inr(movable)} is scheduled late.`;
      }
    } else if (leadInr === 0) {
      recommendation = `${leader.accountName} and ${runnerUp.accountName} bring the same cash before opening (${inr(leader.preOpeningInr)}). Prefer the stronger buyer evidence and earlier written dates.`;
    }
  } else if (leader) {
    recommendation = `Only ${leader.accountName} is competing for this slot (${inr(leader.preOpeningInr)} before opening).`;
  } else {
    recommendation = "No open contenders for this slot.";
  }
  return { slotId, capacity: 1, holder, contenders, leader, runnerUp, leadInr, recommendation, flip, scenarioIfLeader, scenarioIfRunnerUp };
}

export interface CategoryConflict {
  category: string;
  exclusiveDeal: Deal;
  others: Deal[];
}

export function categoryConflicts(db: LiveDB): CategoryConflict[] {
  const out: CategoryConflict[] = [];
  for (const d of db.deals.filter((x) => x.exclusiveCategory && x.category && x.stage !== "lost")) {
    const others = db.deals.filter((x) => x.id !== d.id && x.category === d.category && x.stage !== "lost");
    if (others.length) out.push({ category: d.category!, exclusiveDeal: d, others });
  }
  return out;
}

export function slotIds(): SlotId[] {
  return SLOT_KEYS;
}

export { toMs };
