"use client";
import { useEffect } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Ban, Boxes, CircleCheck, CircleX, Flag, Layers, ListOrdered, Route, Target } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useTeam } from "@/lib/hooks";
import { useQueryParam } from "@/lib/useQuery";
import { inr, inrc, pct } from "@/lib/format";
import { fmtDay } from "@/lib/time";
import { CASE_SHORT, DECISION } from "@/lib/labels";
import { BETS, PLANNING_CASES, REJECTED_IDEAS } from "@/lib/plan";
import { STAGE_LABEL, type StageKey } from "@/lib/engine/funnel";
import type { CampaignStatus } from "@/lib/types";
import { Avatar, Badge, Bar, Button, Card, CardHeader, Select, cn } from "@/components/ui/primitives";

export default function BetsPage() {
  const m = useModel();
  const db = useStore((s) => s.db);
  const updateCampaign = useStore((s) => s.updateCampaign);
  const updateInventory = useStore((s) => s.updateInventory);
  const team = useTeam();
  const focus = useQueryParam("focus");

  useEffect(() => {
    if (focus) document.getElementById(`bet-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus]);

  const ranked = [...m.bets].sort((a, b) => b.liveScore - a.liveScore);

  return (
    <div className="space-y-5">
      {/* Target ladder & gates */}
      <Card data-tour="ladder">
        <CardHeader icon={<Target />} tone="accent" title="Target ladder" description="A higher target is adopted only when its checks pass. Checks use live data at the simulated date." actions={<Badge tone="good" dot>Evidence supports {CASE_SHORT[m.gates.supported]}</Badge>} />
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
          {PLANNING_CASES.map((c, i) => {
            const supported = PLANNING_CASES.findIndex((x) => x.id === m.gates.supported) >= i;
            const gate = m.gates.gates.find((g) => g.supports === c.id && g.id !== "G4");
            const forecastGap = c.preOpeningInr - m.forecast.forecastInr;
            return (
              <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className={cn("bg-panel px-4 py-4", c.id === db.settings.focusTarget && "bg-accent-soft")}>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-ink-2">{c.short}</span>
                  {supported ? <Badge tone="good" dot>Supported</Badge> : <Badge>Not yet</Badge>}
                </div>
                <div className="num mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink">{inrc(c.preOpeningInr)}</div>
                <div className="text-[11.5px] text-ink-3">{c.deals} deals · signed {inrc(c.signedInr)} · {c.cold} cold + {c.warm} warm</div>
                <div className={cn("mt-2 text-[11.5px]", forecastGap > 0 ? "text-warn" : "text-good")}>{forecastGap > 0 ? `Forecast ${inrc(forecastGap)} short` : `Forecast ${inrc(-forecastGap)} ahead`}</div>
                {gate && (
                  <div className="mt-3 space-y-1 border-t border-line pt-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{gate.label}</div>
                    {gate.checks.map((ch) => (
                      <div key={ch.label} className="flex items-center gap-1.5 text-[11.5px]">
                        {ch.met ? <CircleCheck className="size-3 shrink-0 text-good" /> : <CircleX className="size-3 shrink-0 text-bad" />}
                        <span className="flex-1 text-ink-2">{ch.label}</span>
                        <span className={cn("num", ch.met ? "text-ink-2" : "text-bad")}>{ch.value}/{ch.need}</span>
                      </div>
                    ))}
                  </div>
                )}
                {c.id === "fallback" && <div className="mt-3 border-t border-line pt-2.5 text-[11.5px] leading-snug text-ink-3">{c.needs}</div>}
              </motion.div>
            );
          })}
        </div>
        {(() => {
          const g4 = m.gates.gates.find((g) => g.id === "G4")!;
          return (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
              <Flag className="size-3.5" />
              <span className="font-medium text-ink-2">{g4.label}</span>
              {g4.checks.map((ch) => <span key={ch.label}>{ch.label}: <span className={cn("num", ch.met ? "text-good" : "text-warn")}>{ch.value} of {ch.need}</span></span>)}
              <span>· {g4.dueYet ? "checkpoint passed" : `checkpoint ${fmtDay(g4.date)}`}</span>
            </div>
          );
        })()}
      </Card>

      {/* Bets */}
      <div className="space-y-4">
        {m.bets.map((b, idx) => {
          const plan = BETS.find((x) => x.campaignId === b.campaign.id)!;
          const d = DECISION[b.decision];
          return (
            <motion.div key={b.campaign.id} id={`bet-${b.campaign.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * idx }}>
              <Card data-tour={idx === 0 ? "bet-card" : undefined} className={cn("overflow-hidden scroll-mt-24", focus === b.campaign.id && "ring-1 ring-accent/50")}>
                <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="num flex size-8 shrink-0 items-center justify-center rounded-lg border border-line-2 bg-panel-2 text-[13px] font-semibold text-ink">{b.campaign.betRank}</span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{plan.name}</h3>
                        <Badge tone={d.tone} dot>{b.decisionLabel}</Badge>
                      </div>
                      <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-ink-3">{plan.concept}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Avatar name={team.name(b.campaign.ownerId)} size="sm" />
                    <span className="text-[12px] text-ink-2">{team.name(b.campaign.ownerId)}</span>
                    <Select value={b.campaign.status} onChange={(e) => { updateCampaign(b.campaign.id, { status: e.target.value as CampaignStatus }); toast.success(`${b.campaign.shortName} marked ${e.target.value}`); }} className="h-7 w-[120px] text-[12px]" aria-label="Campaign status">
                      {["active", "scaled", "changed", "paused", "stopped", "completed"].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                    </Select>
                  </div>
                </div>

                <div className="mt-3 grid gap-px border-t border-line bg-line lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                  <div className="bg-panel px-4 py-3">
                    <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Leading indicators</div>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full min-w-[460px] text-[12.5px]">
                        <thead>
                          <tr className="text-left text-[11px] text-ink-3">
                            <th className="pb-1.5 font-medium">Signal</th>
                            <th className="pb-1.5 font-medium">Checkpoint</th>
                            <th className="pb-1.5 text-right font-medium">At checkpoint</th>
                            <th className="pb-1.5 text-right font-medium">Now</th>
                            <th className="pb-1.5 text-right font-medium">Scale at</th>
                            <th className="pb-1.5 pl-3 font-medium">Read</th>
                          </tr>
                        </thead>
                        <tbody>
                          {b.thresholds.map((t) => (
                            <tr key={t.threshold.id} className="border-t border-line">
                              <td className="py-1.5 pr-2 text-ink-2">{t.threshold.label}{t.threshold.context ? <span className="text-ink-3"> · {t.threshold.context}</span> : null}</td>
                              <td className="py-1.5 text-ink-3">{fmtDay(t.threshold.checkpoint)}</td>
                              <td className="num py-1.5 text-right text-ink">{t.valueAtCheckpoint ?? "—"}</td>
                              <td className="num py-1.5 text-right text-ink-2">{t.valueNow}</td>
                              <td className="num py-1.5 text-right text-ink-3">≥{t.threshold.scaleAt}</td>
                              <td className="py-1.5 pl-3">
                                <Badge tone={DECISION[t.decision].tone}>{DECISION[t.decision].label}</Badge>
                                {t.recoveredAfterCheckpoint && <span className="ml-1 text-[10.5px] text-ink-3">(recovered)</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-3 rounded-lg border border-line bg-inset px-3 py-2 text-[12.5px] leading-relaxed">
                      <span className="font-medium text-ink">Action: </span>
                      <span className="text-ink-2">{b.action}</span>
                    </div>
                    <div className="mt-2 grid gap-1 text-[11.5px] leading-snug text-ink-3 sm:grid-cols-3">
                      <div><span className="font-medium text-good">Scale</span> · {b.campaign.decisionRules.scale}</div>
                      <div><span className="font-medium text-warn">Change</span> · {b.campaign.decisionRules.change}</div>
                      <div><span className="font-medium text-bad">Stop</span> · {b.campaign.decisionRules.stop}</div>
                    </div>
                  </div>
                  <div className="space-y-3 bg-panel px-4 py-3 text-[12.5px]">
                    <div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-ink-3">Expected pre-opening cash</span>
                        <span><span className="num font-semibold text-ink">{inr(b.expectedInr)}</span> <span className="text-ink-3">/ plan {inrc(b.planCashInr)}</span></span>
                      </div>
                      <Bar className="mt-1.5" value={b.expectedInr} max={Math.max(b.planCashInr, b.expectedInr, 1)} tone={b.expectedInr >= b.planCashInr ? "good" : b.decision === "stop" ? "bad" : "accent"} />
                      <div className="mt-1 text-[11.5px] text-ink-3">Cleared so far {inrc(b.clearedInr)} · {b.campaign.id === "B4" ? "upgrade increments only" : b.campaign.id === "B3" ? "only balances moved across the cutoff" : "deals attributed to this bet"}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Mini label="Planned cost" value={inrc(b.plannedCostInr)} />
                      <Mini label="Spent + committed" value={inrc(b.spentInr)} />
                      <Mini label="Cash / ₹ cost" value={`${(b.expectedInr / Math.max(1, b.plannedCostInr)).toFixed(1)}×`} />
                      <Mini label="Feasibility" value={`${b.feasibility}/5`} />
                      <Mini label="Plan score" value={b.planScore.toFixed(1)} />
                      <Mini label="Live score" value={b.liveScore.toFixed(1)} tone={b.liveScore >= b.planScore ? "good" : "warn"} />
                    </div>
                    <div className="text-[11.5px] leading-snug text-ink-3">{plan.why}</div>
                  </div>
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <Card data-tour="prioritisation">
        <CardHeader icon={<ListOrdered />} title="Prioritisation · plan vs live" description="Score = 60% expected cash before the cutoff (scaled to the largest campaign) + 25% feasibility + 15% cash per rupee spent." />
        <div className="grid border-t border-line lg:grid-cols-2">
          <div className="overflow-x-auto border-line" style={{ borderRightWidth: 1 }}>
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
                  <th className="px-4 py-2 font-medium">Live rank</th>
                  <th className="px-4 py-2 font-medium">Bet</th>
                  <th className="px-4 py-2 text-right font-medium">Plan score</th>
                  <th className="px-4 py-2 text-right font-medium">Live score</th>
                  <th className="px-4 py-2 text-right font-medium">Expected cash</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((b, i) => (
                  <tr key={b.campaign.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <span className="num font-semibold text-ink">{i + 1}</span>
                      {b.campaign.betRank !== i + 1 && <span className={cn("ml-1.5 text-[11px]", (b.campaign.betRank ?? 0) > i + 1 ? "text-good" : "text-bad")}>{(b.campaign.betRank ?? 0) > i + 1 ? "▲" : "▼"} was {b.campaign.betRank}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{b.campaign.shortName}</td>
                    <td className="num px-4 py-2.5 text-right text-ink-3">{b.planScore.toFixed(1)}</td>
                    <td className="num px-4 py-2.5 text-right font-medium text-ink">{b.liveScore.toFixed(1)}</td>
                    <td className="num px-4 py-2.5 text-right text-ink-2">{inrc(b.expectedInr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3"><Ban className="size-3.5" />Deprioritised or rejected</div>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-snug">
              {REJECTED_IDEAS.map((r) => (
                <li key={r.idea}><span className="text-ink-2">{r.idea}.</span> <span className="text-ink-3">{r.reason}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card data-tour="lanes">
        <CardHeader icon={<Route />} title="Lane performance vs plan" description={`Conversion at each step against the planned rates · compared with the ${CASE_SHORT[db.settings.focusTarget].toLowerCase()} target.`} />
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
                <th className="px-4 py-2 font-medium">Lane</th>
                {(["approached", "positives", "meetings", "proposals", "signed"] as StageKey[]).map((s) => <th key={s} className="px-2 py-2 text-right font-medium">{({ approached: "Approached", positives: "Positive", meetings: "Meetings", proposals: "Proposals", signed: "Signed" } as Record<StageKey, string>)[s]}</th>)}
                <th className="px-4 py-2 font-medium">Bottleneck</th>
              </tr>
            </thead>
            <tbody>
              {m.lanes.map((l) => (
                <tr key={l.lane.id} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{l.lane.label}</td>
                  {(["approached", "positives", "meetings", "proposals", "signed"] as StageKey[]).map((s) => (
                    <td key={s} className="px-2 py-2.5 text-right">
                      <div className="num font-medium text-ink">{l.actual[s]}</div>
                      <div className="num text-[10.5px] text-ink-3">/{Math.round(l.plan[s] * 10) / 10}</div>
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-[12px]">
                    {l.bottleneck ? <Badge tone={l.bottleneck.ratio < 0.7 ? "warn" : "neutral"}>{STAGE_LABEL[l.bottleneck.stage]} · {pct(l.bottleneck.ratio)} of plan rate</Badge> : <span className="text-ink-3">On plan</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card data-tour="inventory">
        <CardHeader icon={<Boxes />} title="Inventory vs caps" description="Committed = signed deals. Pipeline = open deals if they all sign (one winner per exclusive slot). Approving extra inventory is one of the target checks." />
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
          {m.inventory.map((u) => (
            <div key={u.key} className="bg-panel px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-ink">{u.label}</span>
                <Badge tone={u.status === "over" ? "bad" : u.status === "over_if_all_sign" ? "warn" : u.status === "tight" ? "info" : "good"}>{u.status === "over_if_all_sign" ? "over if all sign" : u.status === "tight" ? "at capacity" : "available"}</Badge>
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="num text-[20px] font-semibold text-ink">{u.committed}</span>
                <span className="text-[12px] text-ink-3">+{u.pipeline} pipeline / {u.capacity} available</span>
              </div>
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-track">
                <div className="h-full bg-good" style={{ width: `${Math.min(100, (u.committed / Math.max(u.capacity, u.ifAllSign, 1)) * 100)}%` }} />
                <div className="h-full bg-accent/50" style={{ width: `${Math.min(100, (u.pipeline / Math.max(u.capacity, u.ifAllSign, 1)) * 100)}%` }} />
              </div>
              <div className="mt-1.5 text-[11.5px] text-ink-3">Cap {u.cap}{u.approvedExtra ? ` + ${u.approvedExtra} approved` : ""}{u.requestedExtra ? ` · ${u.requestedExtra} requested` : ""}{u.holder ? ` · held by ${u.holder}` : ""}</div>
              {u.requestedExtra > 0 && (
                <Button size="xs" variant="secondary" className="mt-2" icon={<Layers className="size-3" />} onClick={() => { updateInventory(u.key, { approvedExtra: u.approvedExtra + u.requestedExtra, requestedExtra: 0 }); toast.success(`${u.label}: +${u.requestedExtra} approved`, { description: "Gate checks and inventory alerts recompute." }); }}>
                  Approve +{u.requestedExtra}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" }) {
  return (
    <div className="rounded-lg border border-line bg-inset px-2.5 py-1.5">
      <div className="text-[10.5px] text-ink-3">{label}</div>
      <div className={cn("num text-[13px] font-semibold", tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : "text-ink")}>{value}</div>
    </div>
  );
}
