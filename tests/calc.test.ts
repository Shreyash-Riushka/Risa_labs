import { describe, expect, it } from "vitest";
import { evaluate } from "@/lib/engine/calc";

describe("calculate tool", () => {
  it("treats commas inside function calls as argument separators", () => {
    expect(evaluate("pct(60000, 150000)")).toBe(40);
    expect(evaluate("pct(60000,150000)")).toBe(40);
    expect(evaluate("sum(10,20,30)")).toBe(60);
    expect(evaluate("sum(100,200,300)")).toBe(600);
    expect(evaluate("max(1,2,3)")).toBe(3);
  });

  it("reads digit grouping outside function calls", () => {
    expect(evaluate("1,00,000 + 10,000")).toBe(110000);
    expect(evaluate("₹9,44,000 - ₹4,27,000")).toBe(517000);
    expect(evaluate("1,000,000 / 4")).toBe(250000);
    expect(evaluate("(1,25,000 - 75,000) * 2")).toBe(100000);
  });

  it("supports suffixes, percentages and nesting", () => {
    expect(evaluate("1.5L + 20k")).toBe(170000);
    expect(evaluate("15% * 2L")).toBe(30000);
    expect(evaluate("round(pct(427000, 2019000), 1)")).toBe(21.1);
    expect(evaluate("sum(1.10L, 1.25L) - 50k")).toBe(185000);
  });

  it("rejects malformed input", () => {
    expect(() => evaluate("1 +")).toThrow();
    expect(() => evaluate("pct(1, 0) + 1/0")).toThrow();
    expect(() => evaluate("alert(1)")).toThrow(/Unknown function/);
  });
});

describe("tool money formatting", () => {
  it("adds verbatim rupee text next to every rupee field", async () => {
    const { withMoneyText } = await import("@/lib/copilot/tools");
    type Row = Record<string, unknown>;
    const out = withMoneyText({ outstanding_due_before_cutoff_inr: 477000, overdue: { invoices: 2, inr: 108000 }, rows: [{ value_inr: 75000, pct: 12 }] }) as Row & { overdue: Row; rows: Row[] };
    expect(out.outstanding_due_before_cutoff_inr).toBe(477000);
    expect(out.outstanding_due_before_cutoff_inr_fmt).toBe("₹4,77,000 (₹4.77L)");
    expect(out.overdue.inr_fmt).toBe("₹1,08,000 (₹1.08L)");
    expect(out.rows[0].value_inr_fmt).toBe("₹75,000");
    expect(out.rows[0].pct_fmt).toBeUndefined();
  });
});
