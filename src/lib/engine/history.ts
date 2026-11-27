/**
 * 2025 benchmark analytics with the workbook's snapshot rules:
 *  - interactions count only when occurred_at <= snapshot (or < when strict),
 *  - qualification and opportunity history use the latest version per entity at the snapshot,
 *  - later responses or outcomes never leak into earlier snapshots,
 *  - joins use stable IDs, never display names.
 */
import type { HistoryDataset, HOpportunity, HOpportunityVersion, ISODate } from "../types";
import { toMs } from "../time";
import { median, quantile, type Rec } from "./query";

export interface SnapshotOptions {
  asOf: ISODate;
  /** true: records strictly before asOf (used for "at opening"). */
  strict?: boolean;
}

const PROPOSAL_STAGES = new Set(["proposal_sent", "negotiating", "partner_confirmed"]);

function inWindow(ts: ISODate | null | undefined, o: SnapshotOptions): boolean {
  if (!ts) return false;
  const t = toMs(ts);
  const a = toMs(o.asOf);
  return o.strict ? t < a : t <= a;
}

export function openingSnapshot(ds: HistoryDataset): SnapshotOptions {
  return { asOf: ds.event.event_starts_at, strict: true };
}

/** Latest version per key at the snapshot. */
function latestBy<T extends Rec>(rows: T[], key: keyof T, tsField: keyof T, o: SnapshotOptions, tie: keyof T): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) {
    if (!inWindow(r[tsField] as string, o)) continue;
    const k = String(r[key]);
    const cur = out.get(k);
    if (!cur) {
      out.set(k, r);
      continue;
    }
    const dt = toMs(r[tsField] as string) - toMs(cur[tsField] as string);
    if (dt > 0 || (dt === 0 && String(r[tie]) > String(cur[tie]))) out.set(k, r);
  }
  return out;
}

export interface CampaignRow {
  sponsor_campaign_id: string;
  campaign_name: string;
  channel: string;
  owner_name: string;
  route: "warm/inbound" | "direct";
  outreachSent: number;
  brandsTouched: number;
  brandsReplied: number;
  brandsPositive: number;
  brandsMeetingHeld: number;
  qualifiedBrands: number;
  opportunities: number;
  cashProposals: number;
  cashConfirmed: number;
  confirmedCashInr: number;
  proposalWinRate: number | null;
}

export interface HistorySnapshot {
  asOf: ISODate;
  strict: boolean;
  totals: { brands: number; contacts: number; campaigns: number; brandsCreated: number };
  reach: {
    outreachAttempts: number;
    brandsContacted: number;
    introductions: number;
    inboundForms: number;
    brandsWithAnyTouch: number;
  };
  replies: { brandsReplied: number; brandsPositive: number; outcomes: Record<string, number> };
  meetings: { brandsBooked: number; brandsHeld: number };
  optOutBrands: number;
  qualification: { latest: Record<string, number>; qualifiedBrands: number; qualifiedSameAsMeetingHeld: boolean };
  opportunities: {
    total: number;
    cash: number;
    inKind: number;
    reachedProposal: number;
    reachedProposalCash: number;
    latestStage: Record<string, number>;
    confirmed: { count: number; cash: number; inKind: number; cashValueInr: number; inKindValueInr: number };
    openCash: { negotiating: { n: number; valueInr: number }; proposal_sent: { n: number; valueInr: number } };
  };
  byCampaign: CampaignRow[];
  byIndustry: { industry: string; brands: number; cashConfirmed: number; confirmedCashInr: number }[];
  dealStats: {
    n: number;
    meanInr: number | null;
    medianInr: number | null;
    minInr: number | null;
    maxInr: number | null;
    q1Inr: number | null;
    q3Inr: number | null;
    top5Share: number | null;
    values: { opportunity_id: string; brand_name: string; valueInr: number; campaign: string; confirmedAt: ISODate }[];
  };
  timing: {
    medianFirstToConfirmDays: number | null;
    medianProposalToConfirmDays: number | null;
    confirmationsByMonth: Record<string, number>;
    confirmedAtLeastDaysBefore: Record<"14" | "21" | "30", { n: number; valueInr: number }>;
    /** Model: 60% due 7 days after confirmation, 40% after 21 days. Not an observed receipt. */
    dueByOpeningAt6040Inr: number;
  };
  targets: { version: string | null; qualifiedGoal: number | null; confirmedGoal: number | null; qualifiedActual: number; confirmedActual: number };
  dataGaps: string[];
}

const WARM_CHANNELS = new Set(["introduction", "web_inbound"]);

export function historySnapshot(ds: HistoryDataset, o: SnapshotOptions = openingSnapshot(ds)): HistorySnapshot {
  const strict = !!o.strict;
  const brandIndustry = new Map(ds.brands.map((b) => [b.brand_id, b.industry]));
  const brandName = new Map(ds.brands.map((b) => [b.brand_id, b.brand_name]));
  const inter = ds.interactions.filter((i) => inWindow(i.occurred_at, o));

  const outreach = inter.filter((i) => i.event_type === "outreach_sent");
  const intros = inter.filter((i) => i.event_type === "introduction_received");
  const inbound = inter.filter((i) => i.event_type === "web_inbound");
  const replied = inter.filter((i) => i.event_type === "replied");
  const positive = replied.filter((i) => i.outcome === "positive");
  const booked = inter.filter((i) => i.event_type === "meeting_booked");
  const held = inter.filter((i) => i.event_type === "meeting_held");
  const optOut = inter.filter((i) => i.event_type === "opt_out");

  const outcomes: Record<string, number> = {};
  for (const r of replied) outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;

  const distinct = (xs: { brand_id: string }[]) => new Set(xs.map((x) => x.brand_id));

  // Qualification (latest per brand)
  const qLatest = latestBy(ds.qualification as unknown as Rec[], "brand_id", "effective_at", o, "history_id");
  const qCounts: Record<string, number> = {};
  const qualifiedSet = new Set<string>();
  for (const [bid, q] of qLatest) {
    const s = String(q.qualification_status);
    qCounts[s] = (qCounts[s] ?? 0) + 1;
    if (s === "qualified") qualifiedSet.add(bid);
  }
  const heldSet = distinct(held);
  const sameSets = qualifiedSet.size === heldSet.size && [...qualifiedSet].every((b) => heldSet.has(b));

  // Opportunities
  const opps = ds.opportunities.filter((op) => inWindow(op.created_at, o) || ds.opportunityHistory.some((h) => h.opportunity_id === op.opportunity_id && inWindow(h.effective_at, o)));
  const oppById = new Map<string, HOpportunity>(ds.opportunities.map((op) => [op.opportunity_id, op]));
  const versions = ds.opportunityHistory.filter((h) => inWindow(h.effective_at, o));
  const latest = latestBy(versions as unknown as Rec[], "opportunity_id", "effective_at", { asOf: o.asOf, strict }, "history_id") as unknown as Map<string, HOpportunityVersion>;
  const reached = new Set(versions.filter((v) => PROPOSAL_STAGES.has(v.stage)).map((v) => v.opportunity_id));
  const isCash = (oid: string) => oppById.get(oid)?.support_type === "cash";
  const stageCounts: Record<string, number> = {};
  for (const v of latest.values()) stageCounts[v.stage] = (stageCounts[v.stage] ?? 0) + 1;
  const confirmed = [...latest.values()].filter((v) => v.stage === "partner_confirmed");
  const confCash = confirmed.filter((v) => isCash(v.opportunity_id));
  const confKind = confirmed.filter((v) => !isCash(v.opportunity_id));
  const openOf = (stage: string) => {
    const xs = [...latest.values()].filter((v) => v.stage === stage && isCash(v.opportunity_id));
    return { n: xs.length, valueInr: xs.reduce((a, v) => a + (v.proposed_value_inr ?? 0), 0) };
  };

  // Timing for confirmed cash winners
  const firstTs = new Map<string, number>();
  const proposalTs = new Map<string, number>();
  const confirmTs = new Map<string, number>();
  for (const v of versions) {
    const t = toMs(v.effective_at);
    firstTs.set(v.opportunity_id, Math.min(firstTs.get(v.opportunity_id) ?? Infinity, t));
    if (v.stage === "proposal_sent") proposalTs.set(v.opportunity_id, Math.min(proposalTs.get(v.opportunity_id) ?? Infinity, t));
    if (v.stage === "partner_confirmed") confirmTs.set(v.opportunity_id, Math.min(confirmTs.get(v.opportunity_id) ?? Infinity, t));
  }
  const DAY = 86_400_000;
  const openMs = toMs(o.asOf);
  const firstToConf: number[] = [];
  const propToConf: number[] = [];
  const byMonth: Record<string, number> = {};
  const before = { "14": { n: 0, valueInr: 0 }, "21": { n: 0, valueInr: 0 }, "30": { n: 0, valueInr: 0 } };
  let due6040 = 0;
  const values: HistorySnapshot["dealStats"]["values"] = [];
  for (const v of confCash) {
    const c = confirmTs.get(v.opportunity_id)!;
    const val = v.confirmed_value_inr ?? 0;
    firstToConf.push((c - firstTs.get(v.opportunity_id)!) / DAY);
    if (proposalTs.has(v.opportunity_id)) propToConf.push((c - proposalTs.get(v.opportunity_id)!) / DAY);
    const month = new Date(c + 5.5 * 3_600_000).toISOString().slice(0, 7);
    byMonth[month] = (byMonth[month] ?? 0) + 1;
    for (const d of [14, 21, 30] as const) {
      if ((openMs - c) / DAY >= d) {
        before[String(d) as "14"].n++;
        before[String(d) as "14"].valueInr += val;
      }
    }
    if (c + 7 * DAY < openMs) due6040 += 0.6 * val;
    if (c + 21 * DAY < openMs) due6040 += 0.4 * val;
    values.push({
      opportunity_id: v.opportunity_id,
      brand_name: brandName.get(v.brand_id) ?? v.brand_name,
      valueInr: val,
      campaign: oppById.get(v.opportunity_id)?.originating_campaign_name ?? "",
      confirmedAt: new Date(c).toISOString(),
    });
  }
  const vals = values.map((x) => x.valueInr).sort((a, b) => b - a);
  const total = vals.reduce((a, b) => a + b, 0);

  // Campaign table
  const byCampaign: CampaignRow[] = ds.campaigns.map((c) => {
    const ci = inter.filter((i) => i.sponsor_campaign_id === c.sponsor_campaign_id);
    const cOpps = opps.filter((op) => op.sponsor_campaign_id === c.sponsor_campaign_id);
    const cashOpps = cOpps.filter((op) => op.support_type === "cash");
    const cashProposals = cashOpps.filter((op) => reached.has(op.opportunity_id)).length;
    const cashConf = confCash.filter((v) => oppById.get(v.opportunity_id)?.sponsor_campaign_id === c.sponsor_campaign_id);
    const qualifiedHere = [...qLatest.values()].filter((q) => q.qualification_status === "qualified" && q.sponsor_campaign_id === c.sponsor_campaign_id).length;
    return {
      sponsor_campaign_id: c.sponsor_campaign_id,
      campaign_name: c.campaign_name,
      channel: c.channel,
      owner_name: c.owner_name,
      route: WARM_CHANNELS.has(c.channel) ? "warm/inbound" : "direct",
      outreachSent: ci.filter((i) => i.event_type === "outreach_sent").length,
      brandsTouched: distinct(ci).size,
      brandsReplied: distinct(ci.filter((i) => i.event_type === "replied")).size,
      brandsPositive: distinct(ci.filter((i) => i.event_type === "replied" && i.outcome === "positive")).size,
      brandsMeetingHeld: distinct(ci.filter((i) => i.event_type === "meeting_held")).size,
      qualifiedBrands: qualifiedHere,
      opportunities: cOpps.length,
      cashProposals,
      cashConfirmed: cashConf.length,
      confirmedCashInr: cashConf.reduce((a, v) => a + (v.confirmed_value_inr ?? 0), 0),
      proposalWinRate: cashProposals ? cashConf.length / cashProposals : null,
    };
  });

  // Industry table
  const industries = new Map<string, { brands: number; cashConfirmed: number; confirmedCashInr: number }>();
  for (const b of ds.brands) {
    const cur = industries.get(b.industry) ?? { brands: 0, cashConfirmed: 0, confirmedCashInr: 0 };
    cur.brands++;
    industries.set(b.industry, cur);
  }
  for (const v of confCash) {
    const ind = brandIndustry.get(v.brand_id) ?? "Unknown";
    const cur = industries.get(ind) ?? { brands: 0, cashConfirmed: 0, confirmedCashInr: 0 };
    cur.cashConfirmed++;
    cur.confirmedCashInr += v.confirmed_value_inr ?? 0;
    industries.set(ind, cur);
  }

  // Targets in effect at the snapshot
  const tgt = [...ds.targets].filter((t) => inWindow(t.effective_at, { asOf: o.asOf, strict: false })).sort((a, b) => toMs(a.effective_at) - toMs(b.effective_at)).pop();

  return {
    asOf: o.asOf,
    strict,
    totals: {
      brands: ds.brands.length,
      contacts: ds.contacts.length,
      campaigns: ds.campaigns.length,
      brandsCreated: ds.brands.filter((b) => inWindow(b.created_at, o)).length,
    },
    reach: {
      outreachAttempts: outreach.length,
      brandsContacted: distinct(outreach).size,
      introductions: intros.length,
      inboundForms: inbound.length,
      brandsWithAnyTouch: distinct([...outreach, ...intros, ...inbound]).size,
    },
    replies: { brandsReplied: distinct(replied).size, brandsPositive: distinct(positive).size, outcomes },
    meetings: { brandsBooked: distinct(booked).size, brandsHeld: heldSet.size },
    optOutBrands: distinct(optOut).size,
    qualification: { latest: qCounts, qualifiedBrands: qualifiedSet.size, qualifiedSameAsMeetingHeld: sameSets },
    opportunities: {
      total: opps.length,
      cash: opps.filter((x) => x.support_type === "cash").length,
      inKind: opps.filter((x) => x.support_type !== "cash").length,
      reachedProposal: reached.size,
      reachedProposalCash: [...reached].filter(isCash).length,
      latestStage: stageCounts,
      confirmed: {
        count: confirmed.length,
        cash: confCash.length,
        inKind: confKind.length,
        cashValueInr: confCash.reduce((a, v) => a + (v.confirmed_value_inr ?? 0), 0),
        inKindValueInr: confKind.reduce((a, v) => a + (v.confirmed_value_inr ?? 0), 0),
      },
      openCash: { negotiating: openOf("negotiating"), proposal_sent: openOf("proposal_sent") },
    },
    byCampaign,
    byIndustry: [...industries.entries()].map(([industry, v]) => ({ industry, ...v })).sort((a, b) => b.confirmedCashInr - a.confirmedCashInr),
    dealStats: {
      n: vals.length,
      meanInr: vals.length ? total / vals.length : null,
      medianInr: median(vals),
      minInr: vals.length ? Math.min(...vals) : null,
      maxInr: vals.length ? Math.max(...vals) : null,
      q1Inr: quantile(vals, 0.25),
      q3Inr: quantile(vals, 0.75),
      top5Share: total ? vals.slice(0, 5).reduce((a, b) => a + b, 0) / total : null,
      values: values.sort((a, b) => b.valueInr - a.valueInr),
    },
    timing: {
      medianFirstToConfirmDays: median(firstToConf),
      medianProposalToConfirmDays: median(propToConf),
      confirmationsByMonth: byMonth,
      confirmedAtLeastDaysBefore: before,
      dueByOpeningAt6040Inr: Math.round(due6040),
    },
    targets: {
      version: tgt?.target_version ?? null,
      qualifiedGoal: tgt?.qualified_brands_goal ?? null,
      confirmedGoal: tgt?.confirmed_partnerships_goal ?? null,
      qualifiedActual: qualifiedSet.size,
      confirmedActual: confirmed.length,
    },
    dataGaps: [
      "No invoices, payment terms, bank receipts or due dates exist in the workbook, so historical cleared cash is unknown.",
      "Confirmed value is a reported amount, not proof of bank receipt.",
      "Campaign attribution is observational: originating campaign at opportunity creation.",
      "Sponsor activations record an association with attendee campaigns, not incremental impact.",
      "No sponsor budgets, acquisition spend or cost data are recorded.",
    ],
  };
}

/** Tables exposed to the copilot's query_history tool, with snapshot filtering applied. */
export function historyTable(ds: HistoryDataset, table: string, o: SnapshotOptions | null, latestOnly: boolean): Rec[] {
  const win = (ts: string | null | undefined) => (o ? inWindow(ts, o) : true);
  const industry = new Map(ds.brands.map((b) => [b.brand_id, b.industry]));
  const support = new Map(ds.opportunities.map((x) => [x.opportunity_id, x.support_type]));
  const campaign = new Map(ds.opportunities.map((x) => [x.opportunity_id, x.originating_campaign_name]));
  switch (table) {
    case "brands":
      return ds.brands.filter((b) => win(b.created_at)) as unknown as Rec[];
    case "contacts":
      return ds.contacts.filter((c) => win(c.created_at)) as unknown as Rec[];
    case "campaigns":
      return ds.campaigns as unknown as Rec[];
    case "targets":
      return ds.targets as unknown as Rec[];
    case "interactions":
      return ds.interactions.filter((i) => win(i.occurred_at)).map((i) => ({ ...i, industry: industry.get(i.brand_id) ?? null })) as unknown as Rec[];
    case "qualification": {
      const rows = ds.qualification.filter((q) => win(q.effective_at)).map((q) => ({ ...q, industry: industry.get(q.brand_id) ?? null }));
      if (!latestOnly) return rows as unknown as Rec[];
      return [...latestBy(rows as unknown as Rec[], "brand_id", "effective_at", o ?? { asOf: "9999-12-31T00:00:00+05:30" }, "history_id").values()];
    }
    case "opportunities":
      return ds.opportunities.filter((x) => win(x.created_at)).map((x) => ({ ...x, industry: industry.get(x.brand_id) ?? null })) as unknown as Rec[];
    case "opportunity_history": {
      const rows = ds.opportunityHistory
        .filter((h) => win(h.effective_at))
        .map((h) => ({ ...h, support_type: support.get(h.opportunity_id) ?? null, originating_campaign_name: campaign.get(h.opportunity_id) ?? null, industry: industry.get(h.brand_id) ?? null }));
      if (!latestOnly) return rows as unknown as Rec[];
      return [...latestBy(rows as unknown as Rec[], "opportunity_id", "effective_at", o ?? { asOf: "9999-12-31T00:00:00+05:30" }, "history_id").values()];
    }
    case "activations":
      return ds.activations.filter((a) => win(a.linked_at)) as unknown as Rec[];
    default:
      throw new Error(`Unknown history table "${table}". Use one of: brands, contacts, campaigns, targets, interactions, qualification, opportunities, opportunity_history, activations.`);
  }
}
