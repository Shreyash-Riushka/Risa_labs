/** Prints the headline model outputs for the seed (dev aid): npx tsx scripts/peek.ts */
import { buildSeed } from "../src/lib/seed/seed";
import { computeModel } from "../src/lib/engine/analytics";
import { inrc } from "../src/lib/format";

const db = buildSeed();
const t0 = Date.now();
const m = computeModel(db);
const f = m.forecast;
console.log(`computeModel ${Date.now() - t0}ms`);
console.log("cleared", inrc(f.clearedInr), "committed", inrc(f.committedInr), "forecast", inrc(f.forecastInr), "best", inrc(f.bestCaseInr), "late", inrc(f.lateScheduledInr));
console.log("expected signed", inrc(f.expectedSignedInr), "expected open", inrc(f.expectedOpenInr));
console.log("targets", f.targets.map((t) => `${t.id}:${inrc(t.preOpeningInr)} gap ${inrc(t.gapInr)}`).join(" | "));
console.log("gates supported:", m.gates.supported, "| next gap:", m.gates.nextGap.join("; "));
console.log("bets:", m.bets.map((b) => `${b.campaign.id}=${b.decisionLabel} exp ${inrc(b.expectedInr)} live ${b.liveScore.toFixed(1)} plan ${b.planScore}`).join(" | "));
console.log("founder:", m.founderSlot.recommendation, "|", m.founderSlot.flip, "| if leader", inrc(m.founderSlot.scenarioIfLeader ?? 0), "if runner", inrc(m.founderSlot.scenarioIfRunnerUp ?? 0));
console.log("alerts:", m.alerts.length);
for (const a of m.alerts) console.log(`  [${a.severity}] ${a.type}: ${a.title} — ${inrc(a.cashAtStakeInr)}`);
console.log("inventory:", m.inventory.map((i) => `${i.key} ${i.committed}+${i.pipeline}/${i.capacity} ${i.status}`).join(" | "));
console.log("sens:", m.sensitivities.map((s) => `${s.label} ${inrc(s.deltaInr)}`).join(" | "));
console.log("funnel:", JSON.stringify(m.funnel.actual), "plan", JSON.stringify(m.funnel.plan));
console.log("bottlenecks:", m.lanes.map((l) => `${l.lane.id}:${l.bottleneck ? `${l.bottleneck.stage} ${l.bottleneck.ratio.toFixed(2)}` : "-"}`).join(" "));
console.log("workload:", m.workload.map((w) => `${w.name.split(" ")[0]} new7d ${w.newAccounts7d} mtg7d ${w.meetings7d} open ${w.openDeals} tasks ${w.openTasks}/${w.overdueTasks}od`).join(" | "));
console.log("trend:", m.trend.map((w) => `${w.label} appr ${w.counts.approached} sign ${w.counts.signed} cash ${inrc(w.cashInr)}`).join(" | "));
