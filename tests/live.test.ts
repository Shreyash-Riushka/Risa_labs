/**
 * Live 2027 engine: cash rules, forecast, bets/gates and the slide-3 slot decision.
 */
import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/seed/seed";
import { cashKpis, receiptLedger, validateReceipt, invoiceViews } from "@/lib/engine/collections";
import { forecastCash, runScenario } from "@/lib/engine/forecast";
import { evaluateBets, evaluateGates } from "@/lib/engine/bets";
import { slotDecision } from "@/lib/engine/slots";
import { computeAlerts } from "@/lib/engine/alerts";
import { laneCounts, totalFunnel } from "@/lib/engine/funnel";
import { computeModel } from "@/lib/engine/analytics";
import { ist } from "@/lib/time";
import type { LiveDB } from "@/lib/types";

const fresh = () => buildSeed();

describe("seed integrity", () => {
  it("is deterministic", () => {
    expect(JSON.stringify(buildSeed())).toBe(JSON.stringify(buildSeed()));
  });
  it("no event happens after the simulated now and no route is verified before its first touch", () => {
    const db = fresh();
    const now = Date.parse(db.settings.now);
    for (const a of db.accounts) {
      for (const k of ["firstTouchAt", "routeVerifiedAt", "repliedAt", "meetingAt"] as const) {
        if (a[k]) expect(Date.parse(a[k]!), `${a.id} ${k}`).toBeLessThanOrEqual(now);
      }
      if (a.routeVerifiedAt && a.firstTouchAt) expect(Date.parse(a.routeVerifiedAt)).toBeGreaterThanOrEqual(Date.parse(a.firstTouchAt));
      if (a.meetingAt && a.repliedAt) expect(Date.parse(a.meetingAt)).toBeGreaterThanOrEqual(Date.parse(a.repliedAt));
    }
    for (const r of db.receipts) expect(Date.parse(r.creditedAt)).toBeLessThanOrEqual(now);
  });
  it("lane volumes match the story", () => {
    const db = fresh();
    expect(laneCounts(db, ["OW"])).toEqual({ approached: 38, positives: 22, meetings: 17, proposals: 14, signed: 7 });
    expect(laneCounts(db, ["OC"])).toMatchObject({ approached: 186, positives: 17, meetings: 9, proposals: 3, signed: 1 });
    expect(laneCounts(db, ["B1"])).toMatchObject({ approached: 14, positives: 8, meetings: 6, proposals: 3, signed: 0 });
    expect(laneCounts(db, ["B2"])).toMatchObject({ approached: 12, positives: 7, meetings: 5, proposals: 4, signed: 1 });
    expect(laneCounts(db, ["B5"])).toMatchObject({ approached: 50, positives: 3, meetings: 2, proposals: 1, signed: 0 });
    expect(db.accounts.filter((a) => a.campaignId === "OC")).toHaveLength(200);
  });
});

describe("cash recognition", () => {
  it("cleared cash dedupes the bank-import retry and counts the part-payment", () => {
    const db = fresh();
    const k = cashKpis(db);
    expect(k.clearedInr).toBe(427_000);
    expect(k.duplicates.count).toBe(1);
    expect(k.duplicates.amountInr).toBe(39_000);
    expect(k.signedCount).toBe(9);
    expect(k.signedValueInr).toBe(930_000);
    expect(k.scheduledAfterCutoffInr).toBe(26_000);
    const emo = invoiceViews(db).find((i) => i.id === "INV-D04-1")!;
    expect(emo.payState).toBe("partial");
    expect(emo.outstandingInr).toBe(18_000);
    expect(invoiceViews(db).find((i) => i.id === "INV-D03-1")!.overdueDays).toBe(3);
  });
  it("rejects a duplicate transaction ID", () => {
    const db = fresh();
    const r = validateReceipt(db, { invoiceId: "INV-D03-1", amountInr: 90_000, txnId: "sbin-neft-27031010053", creditedAt: ist(2027, 3, 15, 12), method: "NEFT" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/Duplicate transaction ID/);
  });
  it("rejects a credit after the simulated now", () => {
    const r = validateReceipt(fresh(), { invoiceId: "INV-D03-1", amountInr: 90_000, txnId: "NEW-1", creditedAt: ist(2027, 3, 20, 12), method: "NEFT" });
    expect(r.ok).toBe(false);
  });
  it("partial payment warns and leaves the remainder outstanding", () => {
    const r = validateReceipt(fresh(), { invoiceId: "INV-D03-1", amountInr: 50_000, txnId: "NEW-2", creditedAt: ist(2027, 3, 15, 12), method: "NEFT" });
    expect(r.ok).toBe(true);
    expect(r.effect.outstandingAfterInr).toBe(40_000);
    expect(r.effect.kpiDeltaInr).toBe(50_000);
  });
  it("cash after the cutoff is recorded but excluded from the KPI", () => {
    const db = fresh();
    db.settings.now = ist(2027, 4, 18, 12);
    const r = validateReceipt(db, { invoiceId: "INV-D06-2", amountInr: 26_000, txnId: "LATE-1", creditedAt: ist(2027, 4, 17, 11), method: "NEFT" });
    expect(r.ok).toBe(true);
    expect(r.effect.kpiDeltaInr).toBe(0);
    db.receipts.push({ id: "RCX", txnId: "LATE-1", invoiceId: "INV-D06-2", dealId: "D06", amountInr: 26_000, kind: "credit", creditedAt: ist(2027, 4, 17, 11), method: "NEFT", recordedAt: ist(2027, 4, 18, 12), source: "manual" });
    const k = cashKpis(db);
    expect(k.lateCashInr).toBe(26_000);
    expect(k.clearedInr).toBe(427_000);
  });
  it("a credit exactly at 09:30 on 17 Apr does not count (strictly before)", () => {
    const db = fresh();
    db.settings.now = ist(2027, 4, 17, 12);
    db.receipts.push({ id: "RCY", txnId: "EDGE-1", invoiceId: "INV-D02-2", dealId: "D02", amountInr: 50_000, kind: "credit", creditedAt: ist(2027, 4, 17, 9, 30), method: "NEFT", recordedAt: ist(2027, 4, 17, 12), source: "manual" });
    expect(receiptLedger(db).find((r) => r.id === "RCY")!.beforeCutoff).toBe(false);
  });
  it("reversals net against cleared cash", () => {
    const db = fresh();
    db.receipts.push({ id: "RCR", txnId: "REV-1", invoiceId: "INV-D02-1", dealId: "D02", amountInr: -75_000, kind: "reversal", creditedAt: ist(2027, 3, 14, 10), method: "NEFT", recordedAt: ist(2027, 3, 14, 10), source: "manual", reversesTxnId: "ICIC-RTGS-27030811305" });
    expect(cashKpis(db).clearedInr).toBe(352_000);
  });
  it("moving the clock back hides later receipts (no leakage)", () => {
    const db = fresh();
    db.settings.now = ist(2027, 3, 6, 9);
    expect(cashKpis(db).clearedInr).toBe(144_000);
  });
});

describe("forecast and decisions", () => {
  it("committed and forecast are coherent", () => {
    const db = fresh();
    const fc = forecastCash(db);
    expect(fc.clearedInr).toBe(427_000);
    expect(fc.committedInr).toBe(904_000);
    expect(fc.forecastInr).toBeGreaterThan(fc.committedInr);
    expect(fc.forecastInr).toBeLessThan(fc.bestCaseInr);
    // the founder slot is counted once
    const f8 = fc.deals.find((d) => d.dealId === "D08")!;
    const f9 = fc.deals.find((d) => d.dealId === "D09")!;
    expect(f8.pWin + f9.pWin).toBeCloseTo(1, 5);
  });
  it("slide 3: Utho leads by ₹35,000; moving All In Capital's ₹50k to 8 Apr flips it", () => {
    const db = fresh();
    const before = slotDecision(db, "founder");
    expect(before.leader?.deal.id).toBe("D08");
    expect(before.leadInr).toBe(35_000);
    expect(before.flip).toMatch(/Moving ₹50,000 from 20 Apr to 9 Apr or earlier would put All In Capital ahead/);
    const moved: LiveDB = structuredClone(db);
    const line = moved.deals.find((d) => d.id === "D09")!.schedule.find((s) => s.label === "balance")!;
    line.originalDueAt = line.dueAt;
    line.dueAt = ist(2027, 4, 8, 17);
    const after = slotDecision(moved, "founder");
    expect(after.leader?.deal.id).toBe("D09");
    expect(after.leader?.preOpeningInr).toBe(125_000);
    expect(after.leadInr).toBe(15_000);
  });
  it("scenario engine never mutates the saved data", () => {
    const db = fresh();
    const snap = JSON.stringify(db);
    const r = runScenario(db, { changes: [{ type: "move_due", dealId: "D09", label: "balance", newDueAt: ist(2027, 4, 8, 17) }] });
    expect(JSON.stringify(db)).toBe(snap);
    expect(r.deltaInr).toBeGreaterThan(0);
  });
  it("bet decisions match the narrative", () => {
    const bets = Object.fromEntries(evaluateBets(fresh()).map((b) => [b.campaign.id, b]));
    expect(bets.B1.decision).toBe("change");
    expect(bets.B2.decision).toBe("change");
    expect(bets.B3.decision).toBe("stop");
    expect(bets.B3.decisionLabel).toMatch(/Escalate/);
    expect(bets.B4.decision).toBe("change");
    expect(bets.B5.decision).toBe("change");
    expect(bets.B5.decisionLabel).toBe("Rework");
  });
  it("gates: evidence supports the intermediate target, not yet the stretch", () => {
    const g = evaluateGates(fresh());
    expect(g.supported).toBe("intermediate");
    expect(g.nextGap.join(" ")).toMatch(/Verified warm routes: 64 of 80/);
  });
  it("alerts surface the key risks", () => {
    const types = computeAlerts(fresh()).map((a) => a.type);
    for (const t of ["slot_decision", "late_balance", "overdue_invoice", "partial_overdue", "stalled_deal", "category_conflict", "bet_signal"]) expect(types).toContain(t);
  });
  it("funnel totals and the full model compute", () => {
    const db = fresh();
    const f = totalFunnel(db, "stretch");
    expect(f.actual.approached).toBe(300);
    const m = computeModel(db);
    expect(m.runway.length).toBeGreaterThan(60);
    expect(m.sensitivities.length).toBeGreaterThan(5);
  });
});
