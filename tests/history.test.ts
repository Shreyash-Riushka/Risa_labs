/**
 * The 2025 benchmark must reproduce the figures independently audited from the raw workbook
 * (Python/pandas audit, and the numbers quoted in the Challenge B research document).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HistoryDataset } from "@/lib/types";
import { historySnapshot, historyTable, openingSnapshot } from "@/lib/engine/history";
import { runQuery } from "@/lib/engine/query";
import { parseWorkbook } from "@/lib/workbook/parse";
import { ORIGINAL_FINGERPRINT } from "@/lib/workbook/original";

const ds = JSON.parse(readFileSync("public/data/workbook-2025.json", "utf8")) as HistoryDataset;
const s = historySnapshot(ds, openingSnapshot(ds));

describe("workbook import", () => {
  it("dedupes import retries exactly like the audit", () => {
    expect(ds.interactions).toHaveLength(950);
    expect(ds.qualification).toHaveLength(433);
    expect(ds.opportunityHistory).toHaveLength(228);
    expect(ds.importNotes.join(" ")).toContain("3 exact duplicates removed");
  });
  it("re-parsing the original xlsx yields the same fingerprint", () => {
    const again = parseWorkbook(new Uint8Array(readFileSync("data/source/Sponsor Dataset.xlsx")), "x");
    expect(again.fingerprint).toBe(ORIGINAL_FINGERPRINT);
  });
  it("keeps IST wall time", () => {
    expect(ds.event.event_starts_at).toBe("2025-04-12T10:00:00+05:30");
  });
});

describe("opening snapshot (strictly before 12 Apr 2025 10:00 IST)", () => {
  it("funnel counts", () => {
    expect(s.totals.brands).toBe(180);
    expect(s.totals.contacts).toBe(270);
    expect(s.reach.outreachAttempts).toBe(321);
    expect(s.reach.brandsContacted).toBe(141);
    expect(s.reach.introductions).toBe(30);
    expect(s.reach.inboundForms).toBe(18);
    expect(s.replies.brandsReplied).toBe(109);
    expect(s.replies.brandsPositive).toBe(74);
    expect(s.meetings.brandsHeld).toBe(60);
    expect(s.qualification.qualifiedBrands).toBe(60);
    expect(s.qualification.qualifiedSameAsMeetingHeld).toBe(true);
  });
  it("opportunities and confirmations", () => {
    expect(s.opportunities.total).toBe(58);
    expect(s.opportunities.cash).toBe(54);
    expect(s.opportunities.reachedProposal).toBe(46);
    expect(s.opportunities.reachedProposalCash).toBe(42);
    expect(s.opportunities.confirmed.count).toBe(24);
    expect(s.opportunities.confirmed.cash).toBe(20);
    expect(s.opportunities.confirmed.cashValueInr).toBe(2_000_000);
    expect(s.opportunities.confirmed.inKindValueInr).toBe(240_000);
    expect(s.opportunities.openCash.negotiating).toEqual({ n: 8, valueInr: 720_000 });
    expect(s.opportunities.openCash.proposal_sent).toEqual({ n: 6, valueInr: 330_000 });
  });
  it("campaign signal: warm/inbound 20 of 21 vs direct 0 of 21", () => {
    const byName = Object.fromEntries(s.byCampaign.map((c) => [c.campaign_name, c]));
    expect(byName["Creator Network Referrals"]).toMatchObject({ cashProposals: 8, cashConfirmed: 8, confirmedCashInr: 725_000 });
    expect(byName["Warm Partner Introductions"]).toMatchObject({ cashProposals: 7, cashConfirmed: 6, confirmedCashInr: 640_000 });
    expect(byName["Partner Interest Form"]).toMatchObject({ cashProposals: 6, cashConfirmed: 6, confirmedCashInr: 635_000 });
    expect(byName["Brand Discovery Email"]).toMatchObject({ cashProposals: 7, cashConfirmed: 0 });
    expect(byName["Brand Leader LinkedIn"]).toMatchObject({ cashProposals: 8, cashConfirmed: 0 });
    expect(byName["Past Conversation Revival"]).toMatchObject({ cashProposals: 6, cashConfirmed: 0 });
  });
  it("deal size distribution", () => {
    expect(s.dealStats.n).toBe(20);
    expect(s.dealStats.meanInr).toBe(100_000);
    expect(s.dealStats.medianInr).toBe(95_000);
    expect(s.dealStats.minInr).toBe(50_000);
    expect(s.dealStats.maxInr).toBe(200_000);
    expect(s.dealStats.q1Inr).toBe(80_000);
    expect(s.dealStats.q3Inr).toBe(112_500);
    expect(s.dealStats.top5Share).toBeCloseTo(0.36, 3);
  });
  it("timing and collection stress test", () => {
    expect(s.timing.medianFirstToConfirmDays).toBe(10);
    expect(s.timing.medianProposalToConfirmDays).toBe(5);
    expect(s.timing.confirmationsByMonth).toEqual({ "2025-02": 6, "2025-03": 13, "2025-04": 1 });
    expect(s.timing.confirmedAtLeastDaysBefore["14"]).toEqual({ n: 18, valueInr: 1_745_000 });
    expect(s.timing.confirmedAtLeastDaysBefore["21"]).toEqual({ n: 15, valueInr: 1_420_000 });
    expect(s.timing.confirmedAtLeastDaysBefore["30"]).toEqual({ n: 12, valueInr: 1_180_000 });
    expect(s.timing.dueByOpeningAt6040Inr).toBe(1_768_000);
  });
  it("industries and targets", () => {
    const ind = Object.fromEntries(s.byIndustry.map((r) => [r.industry, r]));
    expect(ind["Consumer products"]).toMatchObject({ brands: 36, cashConfirmed: 5, confirmedCashInr: 450_000 });
    expect(ind["Mobility"]).toMatchObject({ brands: 36, cashConfirmed: 4, confirmedCashInr: 445_000 });
    expect(ind["Personal care"]).toMatchObject({ brands: 1, cashConfirmed: 1, confirmedCashInr: 200_000 });
    expect(s.targets).toMatchObject({ version: "Sponsor revised plan", qualifiedGoal: 55, confirmedGoal: 28, qualifiedActual: 60, confirmedActual: 24 });
  });
});

describe("snapshots never leak later outcomes", () => {
  it("an earlier snapshot sees fewer confirmations", () => {
    const early = historySnapshot(ds, { asOf: "2025-03-01T23:59:59+05:30" });
    expect(early.opportunities.confirmed.count).toBeLessThan(24);
    expect(early.targets.version).toBe("Sponsor launch plan");
  });
  it("query_history aggregates over latest versions", () => {
    const rows = historyTable(ds, "opportunity_history", openingSnapshot(ds), true);
    const res = runQuery(rows, { filters: [{ field: "stage", op: "eq", value: "partner_confirmed" }, { field: "support_type", op: "eq", value: "cash" }], metrics: [{ op: "sum", field: "confirmed_value_inr", as: "total" }, { op: "count", as: "n" }] });
    expect(res.groups?.[0]).toMatchObject({ total: 2_000_000, n: 20 });
  });
});
