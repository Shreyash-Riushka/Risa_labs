import type { INR } from "./types";

const enIN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ₹1,10,000 (Indian digit grouping). */
export function inr(n: INR | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = n < 0 ? "−" : "";
  return `${sign}₹${enIN.format(Math.abs(Math.round(n)))}`;
}

/**
 * Compact rupees in the house style used across the strategy docs:
 * ≥ ₹1 lakh -> "₹9.44L" (always two decimals), otherwise "₹75k" / "₹7.5k".
 */
export function inrc(n: INR | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const a = Math.abs(n);
  if (a >= 100_000) return `${sign}₹${(a / 100_000).toFixed(2)}L`;
  if (a >= 1_000) {
    const k = a / 1_000;
    const s = Number.isInteger(Math.round(k * 10) / 10) ? Math.round(k).toString() : (Math.round(k * 10) / 10).toString();
    return `${sign}₹${s}k`;
  }
  return `${sign}₹${Math.round(a)}`;
}

/** Lakh number without currency, e.g. 9.44 */
export const lakh = (n: INR) => Math.round((n / 100_000) * 100) / 100;

export function pct(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(digits)}%`;
}

export function num(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** Signed delta for change chips: "+₹50k", "−₹26k". */
export function deltaInr(n: INR): string {
  if (!n) return "₹0";
  return `${n > 0 ? "+" : "−"}${inrc(Math.abs(n)).replace("−", "")}`;
}

/** Round half to even at the given decimals (matches the score table in the Step 5 doc). */
export function roundHalfEven(x: number, decimals = 1): number {
  const f = 10 ** decimals;
  const v = x * f;
  const r = Math.round(v);
  const isHalf = Math.abs(v % 1) === 0.5;
  return (isHalf ? (r % 2 === 0 ? r : r - 1) : r) / f;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
