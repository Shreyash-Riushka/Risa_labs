/**
 * Cash recognition (Step 1 charter):
 *  - Count eligible funds credited strictly before the cutoff (17 Apr 2027 09:30 IST).
 *  - Deduplicate receipts by transaction ID; credit the eligible amount once.
 *  - Net reversals recorded before the cutoff.
 *  - Promises, sent invoices and unsettled payments contribute no cleared cash.
 *  - Snapshot semantics: a receipt credited after the simulated "now" has not happened yet.
 */
import type { Invoice, ISODate, LiveDB, Receipt } from "../types";
import { diffDays, isBefore, toMs } from "../time";

export interface ReceiptView extends Receipt {
  duplicateOfTxn: boolean;
  duplicateOfId?: string;
  counted: boolean;
  beforeCutoff: boolean;
  futureDated: boolean;
}

export function receiptLedger(db: LiveDB): ReceiptView[] {
  const now = toMs(db.settings.now);
  const cutoff = toMs(db.settings.cutoff);
  const firstByTxn = new Map<string, string>();
  const ordered = [...db.receipts].sort((a, b) => toMs(a.recordedAt) - toMs(b.recordedAt) || a.id.localeCompare(b.id));
  const views = new Map<string, ReceiptView>();
  for (const r of ordered) {
    const key = r.txnId.trim().toUpperCase();
    const dupOf = firstByTxn.get(key);
    if (!dupOf) firstByTxn.set(key, r.id);
    const futureDated = toMs(r.creditedAt) > now;
    views.set(r.id, {
      ...r,
      duplicateOfTxn: !!dupOf,
      duplicateOfId: dupOf,
      counted: !dupOf && !futureDated,
      beforeCutoff: toMs(r.creditedAt) < cutoff,
      futureDated,
    });
  }
  return db.receipts.map((r) => views.get(r.id)!);
}

export type InvoicePayState = "paid" | "partial" | "unpaid" | "overpaid" | "void";
export type InvoiceRisk = "after_cutoff" | "overdue" | "tight" | "not_accepted" | "ok" | "settled";

export interface InvoiceView extends Invoice {
  dealName: string;
  accountName: string;
  ownerId: string;
  paidInr: number;
  paidBeforeCutoffInr: number;
  outstandingInr: number;
  payState: InvoicePayState;
  overdueDays: number;
  dueBeforeCutoff: boolean;
  risk: InvoiceRisk;
  collectProbability: number;
  expectedInr: number;
  isBet3Target: boolean;
}

export function collectProbability(db: LiveDB, inv: Pick<Invoice, "dueAt" | "acceptedAt" | "writtenDateAt">, outstanding: number): number {
  const m = db.settings.model.collectProbability;
  if (outstanding <= 0) return 1;
  if (!isBefore(inv.dueAt, db.settings.cutoff)) return 0;
  const overdue = diffDays(db.settings.now, inv.dueAt);
  if (overdue > 0) return overdue > 7 ? m.overdueLong : m.overdueShort;
  if (inv.writtenDateAt && toMs(inv.writtenDateAt) <= toMs(db.settings.now)) return m.writtenDate;
  if (inv.acceptedAt && toMs(inv.acceptedAt) <= toMs(db.settings.now)) return m.accepted;
  return m.issued;
}

export function invoiceViews(db: LiveDB, ledger = receiptLedger(db)): InvoiceView[] {
  const deals = new Map(db.deals.map((d) => [d.id, d]));
  const accounts = new Map(db.accounts.map((a) => [a.id, a]));
  const cutoff = db.settings.cutoff;
  const now = db.settings.now;
  return db.invoices.map((inv) => {
    const deal = deals.get(inv.dealId);
    const rs = ledger.filter((r) => r.invoiceId === inv.id && r.counted);
    const paid = rs.reduce((a, r) => a + r.amountInr, 0);
    const paidBefore = rs.filter((r) => r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0);
    const isVoid = inv.status === "void";
    const outstanding = isVoid ? 0 : Math.max(0, inv.amountInr - paid);
    const payState: InvoicePayState = isVoid ? "void" : paid > inv.amountInr ? "overpaid" : paid === inv.amountInr ? "paid" : paid > 0 ? "partial" : "unpaid";
    const overdueDays = outstanding > 0 && isBefore(inv.dueAt, now) ? Math.floor(diffDays(now, inv.dueAt)) : 0;
    const dueBeforeCutoff = isBefore(inv.dueAt, cutoff);
    const tight = dueBeforeCutoff && diffDays(cutoff, inv.dueAt) <= db.settings.model.tightDueDays;
    const accepted = !!inv.acceptedAt && toMs(inv.acceptedAt) <= toMs(now);
    const risk: InvoiceRisk =
      isVoid || outstanding <= 0 ? "settled" : !dueBeforeCutoff ? "after_cutoff" : overdueDays > 0 ? "overdue" : tight ? "tight" : !accepted ? "not_accepted" : "ok";
    const p = isVoid ? 0 : collectProbability(db, inv, outstanding);
    const original = inv.originalDueAt ?? inv.dueAt;
    return {
      ...inv,
      dealName: deal?.name ?? inv.dealId,
      accountName: accounts.get(deal?.accountId ?? "")?.name ?? "",
      ownerId: deal?.ownerId ?? "",
      paidInr: paid,
      paidBeforeCutoffInr: paidBefore,
      outstandingInr: outstanding,
      payState,
      overdueDays,
      dueBeforeCutoff,
      risk,
      collectProbability: p,
      expectedInr: Math.round(outstanding * p),
      isBet3Target: !isVoid && !isBefore(original, cutoff),
    };
  });
}

export interface CashKpis {
  clearedInr: number;
  lateCashInr: number;
  receiptsCounted: number;
  duplicates: { count: number; amountInr: number; ids: string[] };
  reversalsInr: number;
  futureDatedInr: number;
  invoicedInr: number;
  outstandingDueBeforeCutoffInr: number;
  overdueInr: number;
  overdueCount: number;
  scheduledAfterCutoffInr: number;
  signedValueInr: number;
  signedCount: number;
  inKindSignedInr: number;
}

export function cashKpis(db: LiveDB, ledger = receiptLedger(db), invs = invoiceViews(db, ledger)): CashKpis {
  const counted = ledger.filter((r) => r.counted);
  const dups = ledger.filter((r) => r.duplicateOfTxn);
  const signed = db.deals.filter((d) => d.stage === "signed" && d.signedAt && toMs(d.signedAt) <= toMs(db.settings.now));
  const live = invs.filter((i) => i.status !== "void" && toMs(i.issuedAt) <= toMs(db.settings.now));
  return {
    clearedInr: counted.filter((r) => r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0),
    lateCashInr: counted.filter((r) => !r.beforeCutoff).reduce((a, r) => a + r.amountInr, 0),
    receiptsCounted: counted.length,
    duplicates: { count: dups.length, amountInr: dups.reduce((a, r) => a + r.amountInr, 0), ids: dups.map((r) => r.id) },
    reversalsInr: counted.filter((r) => r.kind === "reversal").reduce((a, r) => a + r.amountInr, 0),
    futureDatedInr: ledger.filter((r) => r.futureDated && !r.duplicateOfTxn).reduce((a, r) => a + r.amountInr, 0),
    invoicedInr: live.reduce((a, i) => a + i.amountInr, 0),
    outstandingDueBeforeCutoffInr: live.filter((i) => i.dueBeforeCutoff).reduce((a, i) => a + i.outstandingInr, 0),
    overdueInr: live.filter((i) => i.overdueDays > 0).reduce((a, i) => a + i.outstandingInr, 0),
    overdueCount: live.filter((i) => i.overdueDays > 0).length,
    scheduledAfterCutoffInr: live.filter((i) => !i.dueBeforeCutoff).reduce((a, i) => a + i.outstandingInr, 0),
    signedValueInr: signed.reduce((a, d) => a + d.valueInr, 0),
    signedCount: signed.length,
    inKindSignedInr: signed.reduce((a, d) => a + d.inKindValueInr, 0),
  };
}

export interface ReceiptDraft {
  invoiceId: string;
  amountInr: number;
  txnId: string;
  creditedAt: ISODate;
  method: Receipt["method"];
  kind?: Receipt["kind"];
  reversesTxnId?: string;
  note?: string;
}

export interface ReceiptCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
  effect: { beforeCutoff: boolean; outstandingAfterInr: number; kpiDeltaInr: number };
}

/** Validation used by the UI form and the copilot's receipt proposals. */
export function validateReceipt(db: LiveDB, draft: ReceiptDraft): ReceiptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const inv = db.invoices.find((i) => i.id === draft.invoiceId);
  const kind = draft.kind ?? "credit";
  if (!inv) errors.push(`Invoice ${draft.invoiceId} does not exist.`);
  else if (inv.status === "void") errors.push(`Invoice ${inv.id} is void; record the payment against the live invoice.`);
  const txn = (draft.txnId ?? "").trim();
  if (!txn) errors.push("A bank transaction ID is required so the credit can be reconciled and deduplicated.");
  const existing = db.receipts.find((r) => r.txnId.trim().toUpperCase() === txn.toUpperCase());
  if (txn && existing) errors.push(`Duplicate transaction ID: ${existing.txnId} is already recorded as ${existing.id} (₹${existing.amountInr.toLocaleString("en-IN")} on ${existing.creditedAt.slice(0, 10)}). Each bank credit counts once.`);
  if (!Number.isFinite(draft.amountInr) || draft.amountInr <= 0) errors.push("Amount must be a positive number of rupees.");
  const credited = toMs(draft.creditedAt);
  if (Number.isNaN(credited)) errors.push("Credit timestamp is invalid.");
  else if (credited > toMs(db.settings.now)) errors.push(`The credit time is after the simulated now (${db.settings.now.slice(0, 16).replace("T", " ")} IST). A bank credit cannot be recorded before it happens — move the simulation clock forward first.`);

  let outstandingAfter = 0;
  let kpiDelta = 0;
  const beforeCutoff = !Number.isNaN(credited) && credited < toMs(db.settings.cutoff);
  if (inv && !errors.length) {
    const ledger = receiptLedger(db);
    const paid = ledger.filter((r) => r.invoiceId === inv.id && r.counted).reduce((a, r) => a + r.amountInr, 0);
    const outstanding = Math.max(0, inv.amountInr - paid);
    const signedAmount = kind === "reversal" ? -Math.abs(draft.amountInr) : draft.amountInr;
    outstandingAfter = Math.max(0, inv.amountInr - paid - signedAmount);
    if (kind === "credit" && draft.amountInr > outstanding) warnings.push(`Overpayment: ₹${(draft.amountInr - outstanding).toLocaleString("en-IN")} more than the ₹${outstanding.toLocaleString("en-IN")} outstanding on ${inv.id}.`);
    if (kind === "credit" && draft.amountInr < outstanding) warnings.push(`Partial payment: ₹${(outstanding - draft.amountInr).toLocaleString("en-IN")} will remain outstanding on ${inv.id}.`);
    if (!beforeCutoff) warnings.push("Credited at or after the 17 Apr 09:30 IST cutoff: recorded as late cash and excluded from the KPI.");
    if (credited < toMs(inv.issuedAt)) warnings.push("Credited before the invoice was issued — check the invoice mapping.");
    kpiDelta = beforeCutoff ? signedAmount : 0;
  }
  return { ok: errors.length === 0, errors, warnings, effect: { beforeCutoff, outstandingAfterInr: outstandingAfter, kpiDeltaInr: kpiDelta } };
}
