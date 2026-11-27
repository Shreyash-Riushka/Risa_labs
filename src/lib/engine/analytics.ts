/** One call computes every derived view from the current records (memoised by the UI). */
import type { LiveDB } from "../types";
import { cashKpis, invoiceViews, receiptLedger } from "./collections";
import { cashRunway, forecastCash, sensitivities } from "./forecast";
import { computeAlerts, workload } from "./alerts";
import { evaluateBets, evaluateGates } from "./bets";
import { funnelByLane, totalFunnel, weeklyTrend } from "./funnel";
import { categoryConflicts, inventoryUsage, slotDecision } from "./slots";

export function computeModel(db: LiveDB) {
  const ledger = receiptLedger(db);
  const invoices = invoiceViews(db, ledger);
  const kpis = cashKpis(db, ledger, invoices);
  const forecast = forecastCash(db, {}, ledger, invoices);
  const alerts = computeAlerts(db, forecast);
  return {
    ledger,
    invoices,
    kpis,
    forecast,
    alerts,
    bets: evaluateBets(db, forecast),
    gates: evaluateGates(db),
    lanes: funnelByLane(db),
    funnel: totalFunnel(db),
    trend: weeklyTrend(db),
    inventory: inventoryUsage(db),
    founderSlot: slotDecision(db, "founder"),
    conflicts: categoryConflicts(db),
    workload: workload(db, alerts),
    runway: cashRunway(db, forecast, ledger),
    sensitivities: sensitivities(db, forecast),
  };
}

export type Model = ReturnType<typeof computeModel>;
