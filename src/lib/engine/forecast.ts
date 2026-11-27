/**
 * Collectible-cash forecast to the 17 Apr 09:30 IST cutoff.
 *
 * forecast = cleared receipts before cutoff
 *          + Σ signed outstanding due before cutoff × collection probability
 *          + Σ open-deal schedule lines due before cutoff × win probability × future-collection probability
 *
 * Win probability comes from the deal stage (or a per-deal override). Contenders for an exclusive slot
 * are normalised so a capacity-1 slot is never counted twice. Lines due at/after the cutoff contribute 0.
 */
import type { Deal, DealStage, ISODate, LiveDB, SlotId, TargetCase } from "../types";
import { PLANNING_CASES } from "../plan";
import { addDays, endOfIstDay, fromMs, isBefore, ist, toMs } from "../time";
import { invoiceViews, receiptLedger, type InvoiceView, type ReceiptView } from "./collections";

export interface ForecastOptions {
  closeRateMultiplier?: number;
  dealSizeMultiplier?: number;
  /** Share of unwritten balances that slip past the cutoff (0–1). */
  delayedShare?: number;
  collectMultiplier?: number;
}

export interface ForecastLine {
  label: string;
  amountInr: number;
  dueAt: ISODate;
  originalDueAt?: ISODate;
  writtenDateAt?: ISODate;
  beforeCutoff: boolean;
  source: "invoice" | "schedule";
  invoiceId?: string;
  clearedInr: number;
  outstandingInr: number;
  pCollect: number;
  expectedInr: number;
}

export interface DealForecast {
  dealId: string;
  accountId: string;
  accountName: string;
  campaignId: string;
  stage: DealStage;
  packageCode: string;
  valueInr: number;
  isOpen: boolean;
  pWin: number;
  pNote?: string;
  clearedInr: number;
  outstandingPreInr: number;
  scheduledPreInr: number;
  lateInr: number;
  expectedInr: number;
  forecastInr: number;
  lines: ForecastLine[];
}

export interface TargetGap {
  id: TargetCase;
  label: string;
  preOpeningInr: number;
  gapInr: number;
  attainment: number;
}

export interface Forecast {
  asOf: ISODate;
  cutoff: ISODate;
  clearedInr: number;
  committedInr: number;
  expectedSignedInr: number;
  expectedOpenInr: number;
  forecastInr: number;
  bestCaseInr: number;
  lateScheduledInr: number;
  deals: DealForecast[];
  targets: TargetGap[];
  options: ForecastOptions;
}

const OPEN: DealStage[] = ["proposal_sent", "negotiating", "on_hold"];
export const isOpenStage = (s: DealStage) => OPEN.includes(s);
const SLOTS: SlotId[] = ["presenting", "founder", "student", "social"];

function isSignedNow(db: LiveDB, d: Deal) {
  return d.stage === "signed" && (!d.signedAt || toMs(d.signedAt) <= toMs(db.settings.now));
}

/** Win probability per open deal after slot normalisation. */
export function winProbabilities(db: LiveDB, opts: ForecastOptions = {}): Map<string, { p: number; note?: string }> {
  const out = new Map<string, { p: number; note?: string }>();
  const sp = db.settings.model.stageProbability;
  const mult = opts.closeRateMultiplier ?? 1;
  for (const d of db.deals) {
    if (!isOpenStage(d.stage)) continue;
    const base = d.probabilityOverride ?? sp[d.stage as keyof typeof sp] ?? 0;
    out.set(d.id, { p: Math.min(1, base * mult), note: d.probabilityOverride !== undefined ? "per-deal override" : undefined });
  }
  for (const slot of SLOTS) {
    const holder = db.deals.find((d) => d.slotId === slot && isSignedNow(db, d));
    const contenders = db.deals.filter((d) => d.slotId === slot && isOpenStage(d.stage));
    if (holder) {
      for (const c of contenders) out.set(c.id, { p: 0, note: `slot already held by ${holder.id}` });
      continue;
    }
    const total = contenders.reduce((a, c) => a + (out.get(c.id)?.p ?? 0), 0);
    if (contenders.length > 1 && total > 1) {
      for (const c of contenders) {
        const cur = out.get(c.id)!;
        out.set(c.id, { p: cur.p / total, note: `normalised: ${contenders.length} contenders for one ${slot} slot` });
      }
    }
  }
  return out;
}

export function forecastCash(db: LiveDB, opts: ForecastOptions = {}, ledger: ReceiptView[] = receiptLedger(db), invs: InvoiceView[] = invoiceViews(db, ledger)): Forecast {
  const m = db.settings.model.collectProbability;
  const cutoff = db.settings.cutoff;
  const now = db.settings.now;
  const accounts = new Map(db.accounts.map((a) => [a.id, a.name]));
  const pw = winProbabilities(db, opts);
  const cm = opts.collectMultiplier ?? 1;
  const delayed = Math.min(1, Math.max(0, opts.delayedShare ?? 0));
  const sizeMult = opts.dealSizeMultiplier ?? 1;

  const clearedByInvoice = new Map<string, number>();
  for (const r of ledger) {
    if (!r.counted || !r.beforeCutoff) continue;
    clearedByInvoice.set(r.invoiceId, (clearedByInvoice.get(r.invoiceId) ?? 0) + r.amountInr);
  }

  const deals: DealForecast[] = [];
  for (const d of db.deals) {
    if (d.stage === "lost") continue;
    const signed = isSignedNow(db, d);
    const open = isOpenStage(d.stage) || (d.stage === "signed" && !signed);
    const lines: ForecastLine[] = [];
    if (signed) {
      const dInv = invs.filter((i) => i.dealId === d.id && i.status !== "void");
      if (dInv.length) {
        for (const i of dInv) {
          const before = isBefore(i.dueAt, cutoff);
          let p = Math.min(1, i.collectProbability * cm);
          const isBalance = i.tranche !== "deposit";
          if (delayed && isBalance && !i.writtenDateAt && i.outstandingInr > 0) p *= 1 - delayed;
          lines.push({
            label: i.tranche,
            amountInr: i.amountInr,
            dueAt: i.dueAt,
            originalDueAt: i.originalDueAt,
            writtenDateAt: i.writtenDateAt,
            beforeCutoff: before,
            source: "invoice",
            invoiceId: i.id,
            clearedInr: clearedByInvoice.get(i.id) ?? 0,
            outstandingInr: i.outstandingInr,
            pCollect: before ? p : 0,
            expectedInr: before ? Math.round(i.outstandingInr * p) : 0,
          });
        }
      } else {
        for (const s of d.schedule) {
          const before = isBefore(s.dueAt, cutoff);
          let p = Math.min(1, m.issued * cm);
          if (delayed && s.label !== "deposit" && !s.writtenDateAt) p *= 1 - delayed;
          lines.push({ label: s.label, amountInr: s.amountInr, dueAt: s.dueAt, originalDueAt: s.originalDueAt, writtenDateAt: s.writtenDateAt, beforeCutoff: before, source: "schedule", clearedInr: 0, outstandingInr: s.amountInr, pCollect: before ? p : 0, expectedInr: before ? Math.round(s.amountInr * p) : 0 });
        }
      }
    } else if (open) {
      const pWin = pw.get(d.id)?.p ?? 0;
      for (const s of d.schedule) {
        const amount = Math.round(s.amountInr * sizeMult);
        const before = isBefore(s.dueAt, cutoff);
        let pc = Math.min(1, (s.writtenDateAt ? Math.max(m.futureSchedule, m.writtenDate) : m.futureSchedule) * cm);
        if (delayed && s.label !== "deposit" && !s.writtenDateAt) pc *= 1 - delayed;
        const p = pWin * pc;
        lines.push({ label: s.label, amountInr: amount, dueAt: s.dueAt, originalDueAt: s.originalDueAt, writtenDateAt: s.writtenDateAt, beforeCutoff: before, source: "schedule", clearedInr: 0, outstandingInr: amount, pCollect: before ? p : 0, expectedInr: before ? Math.round(amount * p) : 0 });
      }
    }
    const cleared = lines.reduce((a, l) => a + l.clearedInr, 0);
    const expected = lines.reduce((a, l) => a + l.expectedInr, 0);
    deals.push({
      dealId: d.id,
      accountId: d.accountId,
      accountName: accounts.get(d.accountId) ?? d.accountId,
      campaignId: d.campaignId,
      stage: d.stage,
      packageCode: d.packageCode,
      valueInr: open ? Math.round(d.valueInr * sizeMult) : d.valueInr,
      isOpen: open,
      pWin: signed ? 1 : pw.get(d.id)?.p ?? 0,
      pNote: signed ? undefined : pw.get(d.id)?.note,
      clearedInr: cleared,
      outstandingPreInr: signed ? lines.filter((l) => l.beforeCutoff).reduce((a, l) => a + l.outstandingInr, 0) : 0,
      scheduledPreInr: lines.filter((l) => l.beforeCutoff).reduce((a, l) => a + l.amountInr, 0),
      lateInr: lines.filter((l) => !l.beforeCutoff).reduce((a, l) => a + l.outstandingInr, 0),
      expectedInr: expected,
      forecastInr: cleared + expected,
      lines,
    });
  }

  // Cleared cash is taken from the ledger so it always equals the KPI.
  const clearedInr = ledger.filter((r) => r.counted && r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0);
  const signedF = deals.filter((x) => !x.isOpen);
  const openF = deals.filter((x) => x.isOpen);
  const committedInr = clearedInr + signedF.reduce((a, x) => a + x.outstandingPreInr, 0);
  const expectedSignedInr = signedF.reduce((a, x) => a + x.expectedInr, 0);
  const expectedOpenInr = openF.reduce((a, x) => a + x.expectedInr, 0);

  // Best case: every open deal signs (one winner per exclusive slot) and pays on schedule.
  const bestBySlot = new Map<string, number>();
  let bestOpen = 0;
  for (const x of openF) {
    const deal = db.deals.find((d) => d.id === x.dealId)!;
    if (x.pWin === 0 && x.pNote?.startsWith("slot already held")) continue;
    if (deal.stage === "on_hold") continue;
    const pre = x.scheduledPreInr;
    if (deal.slotId) bestBySlot.set(deal.slotId, Math.max(bestBySlot.get(deal.slotId) ?? 0, pre));
    else bestOpen += pre;
  }
  bestOpen += [...bestBySlot.values()].reduce((a, b) => a + b, 0);

  const forecastInr = clearedInr + expectedSignedInr + expectedOpenInr;
  return {
    asOf: now,
    cutoff,
    clearedInr,
    committedInr,
    expectedSignedInr,
    expectedOpenInr,
    forecastInr,
    bestCaseInr: committedInr + bestOpen,
    lateScheduledInr: deals.reduce((a, x) => a + x.lateInr, 0),
    deals,
    targets: PLANNING_CASES.map((c) => ({ id: c.id, label: c.label, preOpeningInr: c.preOpeningInr, gapInr: c.preOpeningInr - forecastInr, attainment: forecastInr / c.preOpeningInr })),
    options: opts,
  };
}

/* ------------------------------------------------------------------ */
/* Scenarios (what-if, never persisted)                                */
/* ------------------------------------------------------------------ */

export type ScenarioChange =
  | { type: "move_due"; dealId: string; label?: "deposit" | "balance" | "full"; newDueAt: ISODate }
  | { type: "set_stage"; dealId: string; stage: DealStage }
  | { type: "set_value"; dealId: string; valueInr: number }
  | { type: "set_probability"; dealId: string; probability: number }
  | { type: "drop_deal"; dealId: string }
  | { type: "award_slot"; slotId: SlotId; dealId: string };

export interface Scenario extends ForecastOptions {
  changes?: ScenarioChange[];
}

export function cloneDb(db: LiveDB): LiveDB {
  return structuredClone(db);
}

export function applyScenario(db: LiveDB, sc: Scenario): { db: LiveDB; applied: string[]; problems: string[] } {
  const next = cloneDb(db);
  const applied: string[] = [];
  const problems: string[] = [];
  const now = next.settings.now;
  const deal = (id: string) => next.deals.find((d) => d.id.toLowerCase() === id.toLowerCase());
  for (const c of sc.changes ?? []) {
    const d = "dealId" in c ? deal(c.dealId) : undefined;
    if ("dealId" in c && !d) {
      problems.push(`Unknown deal ${c.dealId}`);
      continue;
    }
    switch (c.type) {
      case "move_due": {
        const inv = next.invoices.filter((i) => i.dealId === d!.id && i.status !== "void" && (!c.label || i.tranche === c.label));
        if (inv.length) {
          for (const i of inv) {
            i.originalDueAt = i.originalDueAt ?? i.dueAt;
            i.dueAt = c.newDueAt;
          }
        } else {
          const lines = d!.schedule.filter((s) => !c.label || s.label === c.label);
          if (!lines.length) problems.push(`${d!.id} has no ${c.label ?? ""} payment line`);
          for (const s of lines) {
            s.originalDueAt = s.originalDueAt ?? s.dueAt;
            s.dueAt = c.newDueAt;
          }
        }
        applied.push(`Moved ${d!.id} ${c.label ?? "payment"} to ${c.newDueAt.slice(0, 10)}`);
        break;
      }
      case "set_stage":
        d!.stage = c.stage;
        if (c.stage === "signed") d!.signedAt = now;
        if (c.stage === "lost") d!.lostAt = now;
        applied.push(`Set ${d!.id} stage to ${c.stage}`);
        break;
      case "set_value": {
        const ratio = c.valueInr / d!.valueInr;
        d!.valueInr = c.valueInr;
        for (const s of d!.schedule) s.amountInr = Math.round(s.amountInr * ratio);
        applied.push(`Set ${d!.id} value to ₹${c.valueInr.toLocaleString("en-IN")}`);
        break;
      }
      case "set_probability":
        d!.probabilityOverride = Math.min(1, Math.max(0, c.probability));
        applied.push(`Set ${d!.id} win probability to ${Math.round(c.probability * 100)}%`);
        break;
      case "drop_deal":
        d!.stage = "lost";
        d!.lostAt = now;
        applied.push(`Dropped ${d!.id}`);
        break;
      case "award_slot": {
        d!.stage = "signed";
        d!.signedAt = now;
        for (const other of next.deals.filter((x) => x.slotId === c.slotId && x.id !== d!.id && isOpenStage(x.stage))) {
          other.stage = "lost";
          other.lostAt = now;
        }
        applied.push(`Awarded the ${c.slotId} slot to ${d!.id}; other contenders released`);
        break;
      }
    }
  }
  return { db: next, applied, problems };
}

export function runScenario(db: LiveDB, sc: Scenario) {
  const base = forecastCash(db);
  const { db: next, applied, problems } = applyScenario(db, sc);
  const after = forecastCash(next, { closeRateMultiplier: sc.closeRateMultiplier, dealSizeMultiplier: sc.dealSizeMultiplier, delayedShare: sc.delayedShare, collectMultiplier: sc.collectMultiplier });
  const changedDeals = after.deals
    .map((a) => {
      const b = base.deals.find((x) => x.dealId === a.dealId);
      return { dealId: a.dealId, accountName: a.accountName, beforeInr: b?.forecastInr ?? 0, afterInr: a.forecastInr, deltaInr: a.forecastInr - (b?.forecastInr ?? 0) };
    })
    .concat(base.deals.filter((b) => !after.deals.some((a) => a.dealId === b.dealId)).map((b) => ({ dealId: b.dealId, accountName: b.accountName, beforeInr: b.forecastInr, afterInr: 0, deltaInr: -b.forecastInr })))
    .filter((x) => Math.abs(x.deltaInr) >= 1)
    .sort((a, b) => Math.abs(b.deltaInr) - Math.abs(a.deltaInr));
  return { base, after, applied, problems, deltaInr: after.forecastInr - base.forecastInr, changedDeals };
}

/* ------------------------------------------------------------------ */
/* Sensitivities and runway                                            */
/* ------------------------------------------------------------------ */

export interface Sensitivity {
  key: string;
  label: string;
  forecastInr: number;
  deltaInr: number;
}

export function sensitivities(db: LiveDB, base = forecastCash(db)): Sensitivity[] {
  const out: Sensitivity[] = [];
  const add = (key: string, label: string, f: Forecast) => out.push({ key, label, forecastInr: f.forecastInr, deltaInr: f.forecastInr - base.forecastInr });
  add("close_down", "Close rate −25%", forecastCash(db, { closeRateMultiplier: 0.75 }));
  add("close_up", "Close rate +25%", forecastCash(db, { closeRateMultiplier: 1.25 }));
  add("size_down", "Open deal size −15%", forecastCash(db, { dealSizeMultiplier: 0.85 }));
  add("size_up", "Open deal size +15%", forecastCash(db, { dealSizeMultiplier: 1.15 }));
  add("delay", "30% of unwritten balances slip past cutoff", forecastCash(db, { delayedShare: 0.3 }));
  add("collect", "Collection probability −15%", forecastCash(db, { collectMultiplier: 0.85 }));
  const open = base.deals.filter((d) => d.isOpen).sort((a, b) => b.expectedInr - a.expectedInr)[0];
  if (open) add("lose_largest_open", `Lose largest open deal (${open.accountName})`, runScenario(db, { changes: [{ type: "drop_deal", dealId: open.dealId }] }).after);
  const anchor = db.deals.find((d) => d.slotId === "presenting" && d.stage === "signed");
  if (anchor) {
    const sc = applyScenario(db, {});
    sc.db.invoices.filter((i) => i.dealId === anchor.id && i.status !== "void").forEach((i) => {
      const paid = sc.db.receipts.filter((r) => r.invoiceId === i.id).reduce((a, r) => a + r.amountInr, 0);
      if (paid < i.amountInr) i.status = "void";
    });
    add("anchor_cancel", "Presenting sponsor cancels unpaid balance", forecastCash(sc.db));
  }
  return out.sort((a, b) => Math.abs(b.deltaInr) - Math.abs(a.deltaInr));
}

export interface RunwayPoint {
  date: ISODate;
  label: string;
  cleared?: number;
  committed?: number;
  forecast?: number;
  isNow?: boolean;
}

/** Daily cumulative cash: actual cleared to now, then committed and probability-weighted projections. */
export function cashRunway(db: LiveDB, fc: Forecast, ledger: ReceiptView[] = receiptLedger(db)): RunwayPoint[] {
  const start = ist(2027, 2, 8);
  const cutoff = db.settings.cutoff;
  const now = db.settings.now;
  const nowMs = toMs(now);
  const pts: RunwayPoint[] = [];
  const counted = ledger.filter((r) => r.counted && r.beforeCutoff);
  const futureLines = fc.deals.flatMap((d) => d.lines.filter((l) => l.beforeCutoff).map((l) => ({ ...l, isOpen: d.isOpen })));
  const clearedNow = fc.clearedInr;
  for (let t = toMs(start); t <= toMs(cutoff); t += 86_400_000) {
    const day = fromMs(t);
    const eod = toMs(endOfIstDay(day));
    const label = day.slice(5, 10);
    if (eod <= nowMs || (t <= nowMs && eod > nowMs)) {
      const cleared = counted.filter((r) => toMs(r.creditedAt) <= Math.min(eod, nowMs)).reduce((a, r) => a + r.amountInr, 0);
      const p: RunwayPoint = { date: day, label, cleared };
      if (eod > nowMs) {
        p.isNow = true;
        p.committed = cleared;
        p.forecast = cleared;
      }
      pts.push(p);
    } else {
      const due = (l: { dueAt: string }) => Math.max(toMs(l.dueAt), nowMs) <= eod;
      const committed = clearedNow + futureLines.filter((l) => !l.isOpen && due(l)).reduce((a, l) => a + l.outstandingInr, 0);
      const forecast = clearedNow + futureLines.filter(due).reduce((a, l) => a + l.expectedInr, 0);
      pts.push({ date: day, label, committed, forecast });
    }
  }
  return pts;
}

/** Days before cutoff when a line is due (negative = after cutoff). */
export function daysBeforeCutoff(db: LiveDB, iso: ISODate) {
  return (toMs(db.settings.cutoff) - toMs(iso)) / 86_400_000;
}

export { addDays };
