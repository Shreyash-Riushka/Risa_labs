"use client";
import { useMemo, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowDownUp, Columns3, Plus, Rows3, Search } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useTeam } from "@/lib/hooks";
import { useQueryParam } from "@/lib/useQuery";
import { inr, inrc, pct } from "@/lib/format";
import { diffDays, fmtDay, fmtRelative, isBefore, toMs } from "@/lib/time";
import { STAGE } from "@/lib/labels";
import { SECTORS, PACKAGES } from "@/lib/plan";
import { accountStage } from "@/lib/engine/funnel";
import { LiveFunnel } from "@/components/charts/FunnelChart";
import type { Account, DealStage, SectorCode, SourceType } from "@/lib/types";
import { Badge, Button, Card, Field, Input, Segmented, Select, cn } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlay";

const BOARD: DealStage[] = ["proposal_sent", "negotiating", "signed", "on_hold", "lost"];
const CAMPAIGNS = [
  { id: "all", label: "All lanes" },
  { id: "OW", label: "Warm · operating" },
  { id: "OC", label: "Cold · operating" },
  { id: "B1", label: "Bet 1 · premium" },
  { id: "B2", label: "Bet 2 · social + digital" },
  { id: "B5", label: "Bet 5 · cold wave" },
];

export default function PipelinePage() {
  const tabParam = useQueryParam("tab");
  const [tab, setTab] = useState<"deals" | "accounts">("deals");
  // Follow ?tab= when it changes (adjusting state during render, not in an effect).
  const [seenTab, setSeenTab] = useState<string | null>(null);
  if (tabParam !== seenTab) {
    setSeenTab(tabParam);
    if (tabParam === "accounts") setTab("accounts");
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={tab} onChange={setTab} options={[{ value: "deals", label: "Deals" }, { value: "accounts", label: "Accounts & funnel" }]} />
      </div>
      {tab === "deals" ? <Deals /> : <Accounts />}
    </div>
  );
}

function Deals() {
  const db = useStore((s) => s.db);
  const openDeal = useStore((s) => s.openDeal);
  const m = useModel();
  const team = useTeam();
  const [view, setView] = useState<"board" | "table">("board");
  const [lane, setLane] = useState("all");
  const [owner, setOwner] = useState("all");
  const [q, setQ] = useState("");
  const [riskOnly, setRiskOnly] = useState(false);
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "forecast", dir: -1 });

  const riskIds = useMemo(() => new Set(m.alerts.flatMap((a) => a.evidence.map((e) => e.ref?.id)).filter(Boolean) as string[]), [m.alerts]);
  const rows = useMemo(() => {
    const acc = new Map(db.accounts.map((a) => [a.id, a]));
    return db.deals
      .map((d) => {
        const f = m.forecast.deals.find((x) => x.dealId === d.id);
        const a = acc.get(d.accountId)!;
        const invIds = db.invoices.filter((i) => i.dealId === d.id).map((i) => i.id);
        return { d, a, f, risk: riskIds.has(d.id) || invIds.some((i) => riskIds.has(i)) };
      })
      .filter((r) => (lane === "all" || r.d.campaignId === lane) && (owner === "all" || r.d.ownerId === owner) && (!riskOnly || r.risk) && (!q || r.a.name.toLowerCase().includes(q.toLowerCase()) || r.d.id.toLowerCase().includes(q.toLowerCase())));
  }, [db, m.forecast, lane, owner, q, riskOnly, riskIds]);

  const sorted = useMemo(() => {
    const val = (r: (typeof rows)[number]): number | string => {
      switch (sort.k) {
        case "account": return r.a.name;
        case "value": return r.d.valueInr;
        case "pre": return r.f?.scheduledPreInr ?? 0;
        case "late": return r.f?.lateInr ?? 0;
        case "win": return r.f?.pWin ?? 0;
        case "due": return r.d.nextActionDue ? toMs(r.d.nextActionDue) : Infinity;
        default: return r.f?.forecastInr ?? 0;
      }
    };
    return [...rows].sort((x, y) => {
      const a = val(x);
      const b = val(y);
      return (typeof a === "string" ? a.localeCompare(String(b)) : a - (b as number)) * sort.dir;
    });
  }, [rows, sort]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company or deal ID" className="w-[220px] pl-8" />
        </div>
        <Select value={lane} onChange={(e) => setLane(e.target.value)} className="w-[190px]">
          {CAMPAIGNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-[170px]">
          <option value="all">All owners</option>
          {team.team.filter((t) => db.deals.some((d) => d.ownerId === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-line-2 px-2.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={riskOnly} onChange={(e) => setRiskOnly(e.target.checked)} className="size-3.5 accent-[#7c6cf6]" />
          At risk only
        </label>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[12px] text-ink-3">{rows.length} deals · {inrc(rows.reduce((a, r) => a + (r.d.stage !== "lost" ? r.d.valueInr : 0), 0))} live value</span>
          <Segmented value={view} onChange={setView} options={[{ value: "board", label: <span className="flex items-center gap-1"><Columns3 className="size-3.5" />Board</span> }, { value: "table", label: <span className="flex items-center gap-1"><Rows3 className="size-3.5" />Table</span> }]} />
        </div>
      </div>

      {view === "board" ? (
        <LayoutGroup>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5" data-tour="deal-board">
            {BOARD.map((stage) => {
              const col = sorted.filter((r) => r.d.stage === stage);
              const st = STAGE[stage];
              return (
                <div key={stage} className="flex min-w-0 flex-col rounded-xl border border-line bg-inset">
                  <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Badge tone={st.tone} dot>{st.label}</Badge>
                      <span className="num text-[12px] text-ink-3">{col.length}</span>
                    </div>
                    <span className="num text-[12px] text-ink-2">{inrc(col.reduce((a, r) => a + r.d.valueInr, 0))}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-2">
                    {col.length === 0 && <div className="px-2 py-6 text-center text-[12px] text-ink-3">No deals</div>}
                    {col.map((r) => (
                      <motion.button
                        layout
                        layoutId={`deal-${r.d.id}`}
                        key={r.d.id}
                        onClick={() => openDeal(r.d.id)}
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        className="focus-ring group rounded-lg border border-line bg-panel p-3 text-left transition-colors hover:border-line-2 hover:bg-panel-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-ink">{r.a.name}</div>
                            <div className="truncate text-[11.5px] text-ink-3">{r.d.id} · {PACKAGES[r.d.packageCode].name}</div>
                          </div>
                          <span className="num shrink-0 text-[12.5px] text-ink">{inrc(r.d.valueInr)}</span>
                        </div>
                        {r.d.stage !== "lost" && r.f && (
                          <div className="mt-2.5 flex h-1 w-full overflow-hidden rounded-full bg-track">
                            <div className="h-full bg-good/80" style={{ width: `${(r.f.clearedInr / r.d.valueInr) * 100}%` }} />
                            <div className="h-full bg-info/50" style={{ width: `${((r.f.scheduledPreInr - r.f.clearedInr) / r.d.valueInr) * 100}%` }} />
                            <div className="h-full bg-bad/60" style={{ width: `${(r.f.lateInr / r.d.valueInr) * 100}%` }} />
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap gap-1">
                          {r.d.slotId && <Badge tone="accent">{r.d.slotId}</Badge>}
                          {r.f && r.f.lateInr > 0 && <Badge tone="bad">{inrc(r.f.lateInr)} after cutoff</Badge>}
                          {r.d.stage !== "signed" && r.d.stage !== "lost" && !r.d.fundedBriefAt && <Badge tone="warn">No funded brief</Badge>}
                          {r.d.stage !== "signed" && r.d.stage !== "lost" && diffDays(db.settings.now, r.d.lastActivityAt) > db.settings.model.stallDays && <Badge tone="warn">Stalled</Badge>}
                          {r.d.stage !== "signed" && r.d.stage !== "lost" && r.f && <Badge>{pct(r.f.pWin)} win</Badge>}
                          {r.d.upgrade?.status === "accepted" && <Badge tone="good">Upgraded</Badge>}
                        </div>
                        {r.d.nextAction && r.d.stage !== "lost" && (
                          <div className="mt-2 border-t border-line pt-2 text-[11.5px] leading-snug text-ink-3">
                            <span className="text-ink-2">{r.d.nextAction}</span>
                            {r.d.nextActionDue && <span className={cn("ml-1", isBefore(r.d.nextActionDue, db.settings.now) ? "text-bad" : "")}>· {fmtRelative(r.d.nextActionDue, db.settings.now)}</span>}
                          </div>
                        )}
                        {r.d.stage === "lost" && r.d.lostReason && <div className="mt-2 text-[11.5px] leading-snug text-ink-3">{r.d.lostReason}</div>}
                      </motion.button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </LayoutGroup>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[12.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] text-ink-3">
                {[
                  ["account", "Company"],
                  ["", "Lane"],
                  ["", "Stage"],
                  ["value", "Value"],
                  ["pre", "Before cutoff"],
                  ["late", "After cutoff"],
                  ["forecast", "Forecast"],
                  ["win", "Win %"],
                  ["", "Owner"],
                  ["due", "Next action"],
                ].map(([k, label]) => (
                  <th key={label} className={cn("px-3 py-2.5 font-medium", ["value", "pre", "late", "forecast", "win"].includes(k) && "text-right")}>
                    {k ? (
                      <button className="inline-flex items-center gap-1 hover:text-ink-2" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>
                        {label}
                        <ArrowDownUp className={cn("size-3", sort.k === k ? "text-ink-2" : "opacity-40")} />
                      </button>
                    ) : (
                      label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.d.id} onClick={() => openDeal(r.d.id)} className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-hover">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-ink">{r.a.name}</div>
                    <div className="text-[11px] text-ink-3">{r.d.id} · {r.d.packageCode}</div>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{r.d.campaignId}</td>
                  <td className="px-3 py-2.5"><Badge tone={STAGE[r.d.stage].tone} dot>{STAGE[r.d.stage].label}</Badge></td>
                  <td className="num px-3 py-2.5 text-right text-ink">{inr(r.d.valueInr)}</td>
                  <td className="num px-3 py-2.5 text-right text-ink-2">{r.f ? inr(r.f.scheduledPreInr) : "—"}</td>
                  <td className={cn("num px-3 py-2.5 text-right", r.f?.lateInr ? "text-bad" : "text-ink-3")}>{r.f ? inr(r.f.lateInr) : "—"}</td>
                  <td className="num px-3 py-2.5 text-right text-ink">{r.f ? inr(r.f.forecastInr) : "—"}</td>
                  <td className="num px-3 py-2.5 text-right text-ink-2">{r.f ? pct(r.f.pWin) : "—"}</td>
                  <td className="px-3 py-2.5 text-ink-2">{team.first(r.d.ownerId)}</td>
                  <td className="max-w-[240px] px-3 py-2.5">
                    <div className="truncate text-ink-2">{r.d.nextAction ?? "—"}</div>
                    {r.d.nextActionDue && <div className={cn("text-[11px]", isBefore(r.d.nextActionDue, db.settings.now) ? "text-bad" : "text-ink-3")}>{fmtDay(r.d.nextActionDue)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

const ACCOUNT_STAGES = ["all", "contacted", "positive_reply", "neutral_reply", "declined", "meeting_held", "proposal", "negotiating", "signed", "on_hold", "lost", "disqualified", "opted_out", "targeted"];

function Accounts() {
  const db = useStore((s) => s.db);
  const m = useModel();
  const team = useTeam();
  const focus = useQueryParam("focus");
  const [lane, setLane] = useState("all");
  const [stage, setStage] = useState("all");
  const [q, setQ] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [limit, setLimit] = useState(60);

  const rows = useMemo(
    () =>
      db.accounts
        .map((a) => ({ a, stage: accountStage(db, a.id) }))
        .filter((r) => (lane === "all" || r.a.campaignId === lane) && (stage === "all" || r.stage === stage) && (!q || r.a.name.toLowerCase().includes(q.toLowerCase())))
        .sort((x, y) => (focus && x.a.id === focus ? -1 : focus && y.a.id === focus ? 1 : 0) || stageRank(y.stage) - stageRank(x.stage) || x.a.name.localeCompare(y.a.name)),
    [db, lane, stage, q, focus],
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of db.accounts) {
      const s = accountStage(db, r.id);
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
  }, [db]);

  return (
    <>
      <Card className="px-4 pb-4 pt-4" data-tour="pipeline-funnel">
        <div className="mb-1 text-[13.5px] font-semibold tracking-[-0.01em] text-ink">Growth funnel by lane</div>
        <div className="mb-3 text-[12px] text-ink-3">Pick a lane to see one campaign&apos;s funnel against its plan. The account list below shows every account at its current step.</div>
        <LiveFunnel m={m} />
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search accounts" className="w-[220px] pl-8" />
        </div>
        <Select value={lane} onChange={(e) => setLane(e.target.value)} className="w-[190px]">
          {CAMPAIGNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <Select value={stage} onChange={(e) => setStage(e.target.value)} className="w-[180px]">
          {ACCOUNT_STAGES.map((s) => <option key={s} value={s}>{s === "all" ? "All stages" : `${s.replace(/_/g, " ")} (${counts[s] ?? 0})`}</option>)}
        </Select>
        <span className="text-[12px] text-ink-3">{rows.length} of {db.accounts.length} accounts</span>
        <Button className="ml-auto" size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setAddOpen(true)}>Add account</Button>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-[11.5px] text-ink-3">
              {["Account", "Lane", "Route", "Stage", "Owner", "First touch", "Verified", "Reply", "Meeting", "Next action"].map((h) => (
                <th key={h} className="px-3 py-2.5 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map(({ a, stage: st }) => (
              <tr key={a.id} className={cn("border-b border-line last:border-0", focus === a.id && "bg-accent-soft")}>
                <td className="px-3 py-2">
                  <div className="font-medium text-ink">{a.name}</div>
                  <div className="text-[11px] text-ink-3">{a.id} · {SECTORS[a.sector]}{a.isRealCompany ? " · researched" : ""}</div>
                </td>
                <td className="px-3 py-2 text-ink-2">{a.campaignId}</td>
                <td className="px-3 py-2 text-ink-2">{a.route} · {a.source.replace(/_/g, " ")}</td>
                <td className="px-3 py-2"><StageBadge stage={st} /></td>
                <td className="px-3 py-2 text-ink-2">{team.first(a.ownerId)}</td>
                <td className="px-3 py-2 text-ink-3">{fmtDay(a.firstTouchAt)}</td>
                <td className="px-3 py-2 text-ink-3">{a.route === "cold" ? "n/a" : fmtDay(a.routeVerifiedAt)}</td>
                <td className="px-3 py-2 text-ink-3">{a.repliedAt ? `${fmtDay(a.repliedAt)} · ${a.replySentiment}` : "—"}</td>
                <td className="px-3 py-2 text-ink-3">{fmtDay(a.meetingAt)}</td>
                <td className="max-w-[220px] truncate px-3 py-2 text-ink-2">{a.nextAction ?? a.disqualifiedReason ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > limit && (
          <div className="border-t border-line px-3 py-2 text-center">
            <Button size="xs" variant="ghost" onClick={() => setLimit((l) => l + 100)}>Show more ({rows.length - limit} remaining)</Button>
          </div>
        )}
      </Card>
      <AddAccountDialog open={addOpen} onOpenChange={setAddOpen} />
    </>
  );
}

function stageRank(s: string) {
  return ["targeted", "opted_out", "declined", "contacted", "neutral_reply", "disqualified", "positive_reply", "meeting_held", "lost", "on_hold", "proposal", "negotiating", "signed"].indexOf(s);
}

function StageBadge({ stage }: { stage: string }) {
  const tone = stage === "signed" ? "good" : stage === "negotiating" || stage === "proposal" ? "accent" : stage === "meeting_held" || stage === "positive_reply" ? "info" : stage === "lost" || stage === "declined" || stage === "opted_out" || stage === "disqualified" ? "neutral" : stage === "on_hold" ? "warn" : "neutral";
  return <Badge tone={tone}>{stage.replace(/_/g, " ")}</Badge>;
}

function AddAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const db = useStore((s) => s.db);
  const addAccount = useStore((s) => s.addAccount);
  const [name, setName] = useState("");
  const [sector, setSector] = useState<SectorCode>("S02");
  const [campaign, setCampaign] = useState("OW");
  const [source, setSource] = useState<SourceType>("alumni");
  const [owner, setOwner] = useState("TM3");
  const [touched, setTouched] = useState(true);
  const save = () => {
    if (!name.trim()) return toast.error("Name is required");
    const route: Account["route"] = campaign === "OC" || campaign === "B5" ? "cold" : source === "inbound_form" ? "inbound" : "warm";
    const id = addAccount({ name: name.trim(), sector, isRealCompany: false, campaignId: campaign, route, source, ownerId: owner, targetedAt: db.settings.now, firstTouchAt: touched ? db.settings.now : undefined, routeVerifiedAt: touched && route !== "cold" ? db.settings.now : undefined, evidence: "Added in the Growth Center." });
    toast.success(`${name} added (${id})`, { description: "The funnel and lane metrics include it immediately." });
    setName("");
    onOpenChange(false);
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add account" description="New prospect in a lane. It enters the funnel at the current simulated time." footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" onClick={save}>Add account</Button></>}>
      <div className="space-y-3">
        <Field label="Company name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sector">
            <Select value={sector} onChange={(e) => setSector(e.target.value as SectorCode)}>
              {Object.entries(SECTORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Lane">
            <Select value={campaign} onChange={(e) => setCampaign(e.target.value)}>
              {CAMPAIGNS.filter((c) => c.id !== "all").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Source">
            <Select value={source} onChange={(e) => setSource(e.target.value as SourceType)}>
              {["alumni", "incubator", "ecell_partner", "creator_referral", "inbound_form", "cold_email", "linkedin"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
            </Select>
          </Field>
          <Field label="Owner">
            <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
              {db.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={touched} onChange={(e) => setTouched(e.target.checked)} className="size-3.5 accent-[#7c6cf6]" />
          First touch sent now{campaign !== "OC" && campaign !== "B5" ? " (and route verified)" : ""}
        </label>
      </div>
    </Modal>
  );
}
