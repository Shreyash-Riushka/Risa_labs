/**
 * Deterministic SIMULATED 2027 campaign state, as of Mon 15 Mar 2027 18:00 IST.
 *
 * The story it encodes (consistent with Steps 1–5 and Slide 3):
 *  - Operating lanes (40 warm routes planned / 200 cold) are mostly worked; 9 deals signed (₹9.30L).
 *  - Bet gates at 26 Feb / 5 Mar / 12 Mar have fired: B1 change (2 funded briefs), B2 change (2 digital buyers),
 *    B3 escalate (0 written dates for balances that clear after opening), B4 change (2 of 3 upgrades),
 *    B5 rework (3 positives in the first 50).
 *  - The founder slot (capacity 1) is contested: Utho ₹110k all before opening vs All In Capital ₹125k
 *    with ₹50k due 20 Apr (after the 17 Apr 09:30 cutoff).
 *  - Collections include a partial deposit, an overdue deposit, a duplicate bank import and a balance due after cutoff.
 *
 * Real company names come from the Step 2 research shortlist. Every status, amount and date is simulated.
 */
import type {
  Account,
  Campaign,
  Deal,
  DealStage,
  Invoice,
  InventoryItem,
  LiveDB,
  PackageCode,
  Receipt,
  ScheduleLine,
  SectorCode,
  SourceType,
  Task,
  TeamMember,
} from "../types";
import { addDays, fromMs, ist, istParts, toMs } from "../time";
import { INVENTORY_CAPS, PACKAGES, EVENT } from "../plan";

export const SEED_NOW = ist(2027, 3, 15, 18, 0);
export const SCHEMA_VERSION = 3;

const d = (m: number, day: number, hh = 10, mm = 0) => ist(2027, m, day, hh, mm);

/* ------------------------------------------------------------------ */
/* Team                                                                */
/* ------------------------------------------------------------------ */

const TEAM: TeamMember[] = [
  { id: "TM1", name: "Ananya Verma", role: "Sponsorship lead", focus: "Commercial lead · premium buyers · upgrades" },
  { id: "TM2", name: "Rohan Malhotra", role: "Account owner", focus: "Capital, fintech & founder tools (S04, S05)", weeklyAccountCapacity: 15, weeklyMeetingSlots: 3 },
  { id: "TM3", name: "Ishita Rao", role: "Account owner", focus: "Mobility, cloud & devices (S01–S03)", weeklyAccountCapacity: 15, weeklyMeetingSlots: 3 },
  { id: "TM4", name: "Karan Bhatia", role: "Account owner · consumer lead", focus: "Consumer, travel & social night (S09, S10)", weeklyAccountCapacity: 15, weeklyMeetingSlots: 3 },
  { id: "TM5", name: "Sneha Iyer", role: "Account owner", focus: "Industry, careers & clean tech (S06–S08, S11)", weeklyAccountCapacity: 15, weeklyMeetingSlots: 3 },
  { id: "TM6", name: "Vikram Sethi", role: "Finance owner", focus: "Invoices, AP follow-up, bank reconciliation" },
  { id: "TM7", name: "Meher Khanna", role: "Programme & channels", focus: "Inventory, activations, owned channels" },
];

const SECTOR_OWNER: Record<SectorCode, string> = {
  S01: "TM3", S02: "TM3", S03: "TM3", S04: "TM2", S05: "TM2", S06: "TM5",
  S07: "TM5", S08: "TM5", S09: "TM4", S10: "TM4", S11: "TM5",
};

/* ------------------------------------------------------------------ */
/* Campaigns: operating lanes + five bets                              */
/* ------------------------------------------------------------------ */

const CAMPAIGNS: Campaign[] = [
  {
    id: "OW", name: "Warm introductions · operating", shortName: "Warm (operating)", kind: "operating", lane: "warm",
    objective: "Convert 40 verified warm routes (alumni, incubators, E-Cell partners, creators, inbound) into funded briefs.",
    audience: "Budget owners reached through a referrer, or buyers who initiated", ownerId: "TM1", supportOwnerIds: ["TM2", "TM3", "TM4", "TM5"],
    startAt: d(2, 8, 9), endAt: d(3, 12, 18), status: "active", effortBudgetInr: 15_000, effortSpentInr: 11_400,
    plan: { accounts: 40, positives: 20, meetings: 16, proposals: 12, signed: 8, signedValueInr: 0, preOpeningCashInr: 0, addedCostInr: 0, feasibility: 4 },
    thresholds: [], decisionRules: { scale: "Keep referrers producing distinct budget-owner routes.", change: "Swap referrers that produce titles without budgets.", stop: "—" },
    notes: "Step 4: an account is warm only if a referrer reaches the budget owner or the buyer initiates.",
  },
  {
    id: "OC", name: "Targeted cold outreach · operating", shortName: "Cold (operating)", kind: "operating", lane: "cold",
    objective: "Two 100-account batches with the same follow-up window; test the 100:10:1 assumption.",
    audience: "Evidence-led accounts across the 11 sector bundles", ownerId: "TM3", supportOwnerIds: ["TM2", "TM4", "TM5"],
    startAt: d(2, 10, 9), endAt: d(3, 12, 18), status: "active", effortBudgetInr: 12_000, effortSpentInr: 9_200,
    plan: { accounts: 200, positives: 20, meetings: 12, proposals: 6, signed: 2, signedValueInr: 0, preOpeningCashInr: 0, addedCostInr: 0, feasibility: 3 },
    thresholds: [], decisionRules: { scale: "Keep 1% in the forecast until a better rate repeats.", change: "Narrow targeting to sectors with replies.", stop: "—" },
    notes: "Historical direct channels converted 0 of 21 cash proposals; keep cold volume selective.",
  },
  {
    id: "B1", name: "Bet 1 · Warm intros for premium buyers", shortName: "Bet 1 · Premium warm", kind: "bet", betRank: 1, lane: "warm",
    objective: "Second pool of 20 verified warm routes → four new ₹1.50L category campaigns.",
    audience: "Buyers with adoption, hiring or sourcing goals (founder or customer cohorts)", ownerId: "TM1", supportOwnerIds: ["TM2", "TM3", "TM5"],
    startAt: d(2, 8, 9), endAt: d(3, 12, 18), status: "changed", effortBudgetInr: 20_000, effortSpentInr: 14_500,
    plan: { accounts: 20, positives: 10, meetings: 8, proposals: 6, signed: 4, signedValueInr: 600_000, preOpeningCashInr: 480_000, addedCostInr: 200_000, feasibility: 2 },
    thresholds: [
      { id: "B1-T1", label: "Verified routes by 26 Feb", metric: "verified_routes", checkpoint: d(2, 26, 18), scaleAt: 10, changeAt: 6 },
      { id: "B1-T2", label: "Meetings held by 26 Feb", metric: "meetings_held", checkpoint: d(2, 26, 18), scaleAt: 4, changeAt: 0 },
      { id: "B1-T3", label: "Funded ₹150k briefs by 5 Mar", metric: "funded_briefs", checkpoint: d(3, 5, 18), scaleAt: 3, changeAt: 1 },
    ],
    decisionRules: {
      scale: "Scale the pool to 20 distinct routes when 10 routes, 4 meetings and 3 funded briefs land.",
      change: "Change referrers or the package at 6–9 routes, weak meeting uptake or 1–2 funded briefs.",
      stop: "Drop the uplift from stretch with fewer than 6 routes by 26 Feb or zero funded briefs by 5 Mar.",
    },
    notes: "Cost: ₹20k outreach + 4 × ₹45k direct delivery.",
  },
  {
    id: "B2", name: "Bet 2 · Comedy night + digital placements", shortName: "Bet 2 · Social + digital", kind: "bet", betRank: 2, lane: "warm",
    objective: "One social-night partner (₹110k) and three ₹40k tagged digital placements from a separate 20-route pool.",
    audience: "Consumer brands wanting trackable sampling or acquisition", ownerId: "TM4", supportOwnerIds: ["TM7"],
    startAt: d(2, 8, 9), endAt: d(3, 19, 18), status: "changed", effortBudgetInr: 5_000, effortSpentInr: 3_100,
    plan: { accounts: 20, positives: 10, meetings: 8, proposals: 6, signed: 4, signedValueInr: 230_000, preOpeningCashInr: 230_000, addedCostInr: 56_000, feasibility: 3 },
    thresholds: [
      { id: "B2-T1", label: "Show rights approved by 5 Mar", metric: "social_rights_approved", checkpoint: d(3, 5, 18), scaleAt: 1, changeAt: 1 },
      { id: "B2-T2", label: "Written social budget by 5 Mar", metric: "social_budget_signals", checkpoint: d(3, 5, 18), scaleAt: 1, changeAt: 1 },
      { id: "B2-T3", label: "Funded digital buyers by 5 Mar", metric: "funded_digital_buyers", checkpoint: d(3, 5, 18), scaleAt: 3, changeAt: 1 },
    ],
    decisionRules: {
      scale: "Scale with the approved show, one funded social buyer and three funded digital buyers.",
      change: "With one or two digital buyers, contract those first.",
      stop: "Drop social fees if rights or a cash buyer fail the 5 Mar gate; reprice a daytime alternative.",
    },
    notes: "Cost: ₹27k social execution + 3 × ₹8k digital delivery + ₹5k sales effort.",
  },
  {
    id: "B3", name: "Bet 3 · Bring forward sponsor balances", shortName: "Bet 3 · Earlier cash", kind: "bet", betRank: 3, lane: "finance",
    objective: "Get written dates and accepted invoices early for balances that would otherwise clear after opening.",
    audience: "Finance and AP contacts of signed or about-to-sign sponsors", ownerId: "TM6", supportOwnerIds: ["TM1"],
    startAt: d(2, 8, 9), endAt: d(4, 9, 17), status: "active", effortBudgetInr: 5_000, effortSpentInr: 1_200,
    plan: { accounts: 0, positives: 0, meetings: 0, proposals: 0, signed: 0, signedValueInr: 0, preOpeningCashInr: 146_000, addedCostInr: 5_000, feasibility: 4 },
    thresholds: [
      { id: "B3-T1", label: "Written pre-opening dates by 12 Mar", metric: "written_dates", checkpoint: d(3, 12, 18), scaleAt: 3, changeAt: 1, context: "of balances due after opening" },
      { id: "B3-T2", label: "Invoices accepted by 19 Mar", metric: "invoices_accepted", checkpoint: d(3, 19, 18), scaleAt: 3, changeAt: 1, context: "of balances due after opening" },
    ],
    decisionRules: {
      scale: "Scale the checklist when all three balances have written pre-opening dates.",
      change: "Escalate to the budget owner or change terms (prepayment / earlier tranche) when a date slips.",
      stop: "Remove a balance from the forecast once its verified date misses the cutoff; keep collecting.",
    },
    notes: "Only the portion moved across the cutoff is attributed to this bet.",
  },
  {
    id: "B4", name: "Bet 4 · Premium upgrades", shortName: "Bet 4 · Upgrades", kind: "bet", betRank: 4, lane: "pricing",
    objective: "Lift one ₹110k extended and two ₹80k activations to the ₹150k premium outcome package.",
    audience: "Already-modelled activation buyers", ownerId: "TM1", supportOwnerIds: ["TM7"],
    startAt: d(2, 8, 9), endAt: d(3, 19, 18), status: "changed", effortBudgetInr: 10_000, effortSpentInr: 6_000,
    plan: { accounts: 3, positives: 3, meetings: 3, proposals: 3, signed: 3, signedValueInr: 180_000, preOpeningCashInr: 180_000, addedCostInr: 77_000, feasibility: 3 },
    thresholds: [
      { id: "B4-T1", label: "Accepted ₹150k upgrades by 5 Mar", metric: "upgrades_accepted", checkpoint: d(3, 5, 18), scaleAt: 3, changeAt: 1 },
    ],
    decisionRules: {
      scale: "Scale with three funded acceptances.",
      change: "Book only the accepted upgrades; keep the standard scope for the others.",
      stop: "Drop the uplift for any buyer without an agreed price and outcome by 5 Mar.",
    },
    notes: "Only the incremental fee is attributed to Bet 4.",
  },
  {
    id: "B5", name: "Bet 5 · Extra 100-account cold wave", shortName: "Bet 5 · Cold wave", kind: "bet", betRank: 5, lane: "cold",
    objective: "Test one incremental expo deal from 100 extra cold accounts, in two 50-account batches.",
    audience: "Two sectors with an observable reason to buy", ownerId: "TM2", supportOwnerIds: ["TM3", "TM4", "TM5"],
    startAt: d(2, 10, 9), endAt: d(3, 12, 18), status: "paused", effortBudgetInr: 10_000, effortSpentInr: 5_600,
    plan: { accounts: 100, positives: 10, meetings: 6, proposals: 3, signed: 1, signedValueInr: 65_000, preOpeningCashInr: 39_000, addedCostInr: 26_000, feasibility: 2 },
    thresholds: [
      { id: "B5-T1", label: "Positives in first 50 by 26 Feb", metric: "positives", checkpoint: d(2, 26, 18), scaleAt: 5, changeAt: 3, context: "first 50 accounts" },
      { id: "B5-T2", label: "Funded proposals by 12 Mar", metric: "funded_proposals", checkpoint: d(3, 12, 18), scaleAt: 1, changeAt: 1 },
    ],
    decisionRules: {
      scale: "Send the second 50 after ≥5 positives and ≥1 funded proposal.",
      change: "Rework targeting or scope at 3–4 positives.",
      stop: "Stop below 3 positives, or if 100 accounts yield zero funded proposals by 12 Mar.",
    },
    notes: "Second batch of 50 held pending the rework.",
  },
];

/* ------------------------------------------------------------------ */
/* Named (researched) accounts and their deals                         */
/* ------------------------------------------------------------------ */

interface NamedSpec {
  id: string;
  name: string;
  sector: SectorCode;
  owner: string;
  campaign: string;
  route: "warm" | "cold" | "inbound";
  source: SourceType;
  referrer?: string;
  evidence: string;
  touch: string;
  verified?: string;
  replied?: string;
  sentiment?: "positive" | "neutral" | "negative";
  meeting?: string;
  disq?: [string, string];
  buyer: string;
  nextAction?: [string, string];
}

const NAMED: NamedSpec[] = [
  { id: "AC001", name: "K.P. Energy", sector: "S11", owner: "TM5", campaign: "OW", route: "warm", source: "alumni", referrer: "IIT Delhi alumni (energy)", evidence: "NSE filing: Delhi Capitals sponsorship dated 4 Apr 2026 [21].", touch: d(2, 8, 11), verified: d(2, 9), replied: d(2, 10), sentiment: "positive", meeting: d(2, 12, 15), buyer: "Head of Corporate Communications" },
  { id: "AC002", name: "InterviewBuddy", sector: "S07", owner: "TM5", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "IIT Indore E-Cell", evidence: "Official silver partner, IIT Indore E-Summit Aug 2026 [03][04].", touch: d(2, 9), verified: d(2, 9, 16), replied: d(2, 11), sentiment: "positive", meeting: d(2, 15, 12), buyer: "Campus Partnerships Lead" },
  { id: "AC003", name: "NEWME", sector: "S09", owner: "TM4", campaign: "OW", route: "warm", source: "alumni", referrer: "MDI Gurgaon alumni", evidence: "MDI Gurgaon clothing partner Jan–Feb 2026; 32-store footprint [26][27].", touch: d(2, 9, 12), verified: d(2, 10), replied: d(2, 12), sentiment: "positive", meeting: d(2, 17, 16), buyer: "NCR Retail Marketing Manager" },
  { id: "AC004", name: "EMotorad", sector: "S01", owner: "TM3", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "IIT Madras E-Cell", evidence: "In-kind mobility partner, IIT Madras E-Summit Feb 2026 [01][02].", touch: d(2, 10), verified: d(2, 10, 17), replied: d(2, 12), sentiment: "positive", meeting: d(2, 16, 11), buyer: "Regional Channel Marketing Lead" },
  { id: "AC005", name: "AbhiBus", sector: "S10", owner: "TM4", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "IIT Kanpur Antaragni team", evidence: "IIT Madras in-kind travel partner; IIT Kanpur Antaragni bus partner 2026 [20][25].", touch: d(2, 10, 14), verified: d(2, 11), replied: d(2, 13), sentiment: "positive", meeting: d(2, 18, 15), buyer: "Partnerships & Acquisition Manager" },
  { id: "AC006", name: "Monomark Engineering", sector: "S06", owner: "TM5", campaign: "OW", route: "warm", source: "alumni", referrer: "Mechanical alumni network", evidence: "SEBI DRHP dated 16 Apr 2026 (filing watch) [14].", touch: d(2, 11), verified: d(2, 12), replied: d(2, 15), sentiment: "positive", meeting: d(2, 19, 14), buyer: "Industrial BD Lead" },
  { id: "AC007", name: "Shadowfax", sector: "S10", owner: "TM4", campaign: "OW", route: "warm", source: "incubator", referrer: "IIT Delhi incubator portfolio", evidence: "Jan 2026 prospectus; merchant acquisition angle [19].", touch: d(2, 11, 15), verified: d(2, 12, 12), replied: d(2, 14), sentiment: "positive", meeting: d(2, 18, 11), buyer: "Merchant Acquisition Lead" },
  { id: "AC008", name: "Utho", sector: "S02", owner: "TM3", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "MANIT Bhopal E-Cell", evidence: "Cloud partner at IIT Indore and MANIT Bhopal E-Summits 2026; credits announced [03][24].", touch: d(2, 12), verified: d(2, 12, 18), replied: d(2, 14), sentiment: "positive", meeting: d(2, 19, 16), buyer: "Cloud Partnerships Manager" },
  { id: "AC009", name: "All In Capital", sector: "S04", owner: "TM2", campaign: "OW", route: "warm", source: "alumni", referrer: "IIT Madras Corporate Relations alumnus", evidence: "Venture Partner under monetary deals, IIT Madras E-Summit Feb 2026; Golden Ticket [01][09].", touch: d(2, 10, 12), verified: d(2, 11, 11), replied: d(2, 13, 10), sentiment: "positive", meeting: d(2, 17, 12), buyer: "Platform Lead" },
  { id: "AC010", name: "Boundless Ventures", sector: "S04", owner: "TM2", campaign: "OW", route: "warm", source: "alumni", referrer: "IIT Madras Corporate Relations alumnus", evidence: "Co-title for Elevate and Meetup under monetary deals, IIT Madras Feb 2026 [01][10].", touch: d(2, 10, 15), verified: d(2, 11, 15), replied: d(2, 14), sentiment: "positive", meeting: d(2, 18, 17), buyer: "Fund Partner" },
  { id: "AC011", name: "Portronics", sector: "S03", owner: "TM3", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "IIT Madras E-Cell", evidence: "Electronics partner under in-kind deals, IIT Madras Feb 2026 [01][02].", touch: d(2, 12, 15), verified: d(2, 13), replied: d(2, 16), sentiment: "positive", meeting: d(2, 22, 15), buyer: "Brand & Retail Marketing Lead" },
  { id: "AC012", name: "NLC India Renewables", sector: "S11", owner: "TM5", campaign: "OW", route: "warm", source: "alumni", referrer: "PSU alumni chapter", evidence: "SEBI DRHP 25 Nov 2026 (filing watch) [22].", touch: d(2, 15), verified: d(2, 16), replied: d(2, 19), sentiment: "positive", meeting: d(2, 24, 11), buyer: "Communications Manager" },
  { id: "AC013", name: "Sundaram Steel", sector: "S06", owner: "TM5", campaign: "OW", route: "warm", source: "alumni", referrer: "Metallurgy alumni", evidence: "Ritambhara title sponsor, IIT Kanpur Antaragni Oct–Nov 2026 [25][29].", touch: d(2, 13), verified: d(2, 15), replied: d(2, 17), sentiment: "positive", meeting: d(2, 23, 15), buyer: "Regional Brand Manager" },
  { id: "AC014", name: "Predator Energy", sector: "S09", owner: "TM4", campaign: "OW", route: "warm", source: "creator_referral", referrer: "Campus creator collective", evidence: "Branded on-campus box-cricket event, Ghaziabad college [23].", touch: d(2, 16), verified: d(2, 16, 15), replied: d(2, 18), sentiment: "positive", meeting: d(2, 25, 16), buyer: "NCR Field Marketing Agency" },
  { id: "AC015", name: "Attero", sector: "S06", owner: "TM5", campaign: "OW", route: "warm", source: "incubator", referrer: "Clean-tech incubator", evidence: "Recycling and collection network [15].", touch: d(2, 14), verified: d(2, 15), replied: d(2, 18), sentiment: "neutral", buyer: "E-waste Partnerships Lead", nextAction: ["Send collection-drive one-pager with fixed activation fee", d(3, 17)] },
  { id: "AC016", name: "Talerang", sector: "S07", owner: "TM5", campaign: "OW", route: "warm", source: "ecell_partner", referrer: "IIT Indore E-Cell", evidence: "Title sponsor of Case Chronicles, IIT Indore Aug 2026 [03][04].", touch: d(2, 13, 14), verified: d(2, 14), replied: d(2, 17), sentiment: "positive", meeting: d(2, 24, 15), disq: [d(2, 26), "Student programme slot already going to InterviewBuddy; no budget for a smaller package."], buyer: "Education Partnerships Lead" },
  { id: "AC017", name: "Scimplify", sector: "S08", owner: "TM5", campaign: "OW", route: "warm", source: "incubator", referrer: "Chemicals incubator mentor", evidence: "Sep 2026 job post cites Series B and account expansion [28].", touch: d(2, 17), verified: d(2, 18), replied: d(2, 22), sentiment: "neutral", buyer: "Business Development Lead", nextAction: ["Qualify a funded BD brief before quoting", d(3, 18)] },
  { id: "AC018", name: "IL JIN Electronics", sector: "S03", owner: "TM3", campaign: "OC", route: "cold", source: "cold_email", evidence: "SEBI DRHP 17 Nov 2026 (filing watch) [11].", touch: d(2, 18), replied: d(2, 24), sentiment: "negative", buyer: "Electronics Manufacturing BD" },
  { id: "AC019", name: "Fin Maverick", sector: "S05", owner: "TM2", campaign: "B2", route: "warm", source: "ecell_partner", referrer: "IIT Kanpur Antaragni team", evidence: "Trading Vault title sponsor IIT Indore; campus ambassador partner IIT Kanpur 2026 [03][25].", touch: d(2, 16), verified: d(2, 17), replied: d(2, 19), sentiment: "positive", meeting: d(2, 24, 12), buyer: "Campus Marketing Lead" },
  { id: "AC020", name: "DomAlyn Labs", sector: "S02", owner: "TM3", campaign: "B2", route: "warm", source: "ecell_partner", referrer: "MSIT hackathon organisers", evidence: "Named ₹10,000 cash-prize track at HackMSIT, Delhi, Apr 2026 [05].", touch: d(2, 15), verified: d(2, 15, 14), replied: d(2, 17), sentiment: "positive", meeting: d(2, 22, 11), buyer: "Founder & CEO" },
  { id: "AC021", name: "Internshala", sector: "S07", owner: "TM5", campaign: "B2", route: "warm", source: "alumni", referrer: "Alumni at Internshala", evidence: "Nov 2026 student partner programme listing [16].", touch: d(2, 20), verified: d(2, 22), replied: d(2, 25), sentiment: "positive", meeting: d(3, 3, 15), buyer: "Student Growth Manager" },
  { id: "AC022", name: "Sweet Karam Coffee", sector: "S09", owner: "TM4", campaign: "B2", route: "warm", source: "ecell_partner", referrer: "IIT Madras E-Cell", evidence: "Snacking sponsor under in-kind deals, IIT Madras Feb 2026 [01][02].", touch: d(2, 14), verified: d(2, 15), replied: d(2, 17), sentiment: "positive", meeting: d(2, 21, 15), buyer: "Consumer Growth Lead" },
  { id: "AC023", name: "PhonePe Appstore", sector: "S05", owner: "TM2", campaign: "B1", route: "warm", source: "alumni", referrer: "Alumni in PhonePe developer relations", evidence: "Oct 2026 app-marketplace relaunch; updated draft filing Jan 2026 [12][13].", touch: d(2, 12), verified: d(2, 13), replied: d(2, 15), sentiment: "positive", meeting: d(2, 19, 15), buyer: "Appstore Developer Growth Lead" },
  { id: "AC024", name: "Moglix", sector: "S08", owner: "TM5", campaign: "B1", route: "warm", source: "alumni", referrer: "Alumni in Moglix infrastructure team", evidence: "Noida office; Jul 2025 bitumen facility; manufacturing startup partnership [17][18].", touch: d(2, 13), verified: d(2, 14), replied: d(2, 17), sentiment: "positive", meeting: d(2, 21, 12), buyer: "Infrastructure Partnerships Lead" },
  { id: "AC025", name: "Emergent", sector: "S02", owner: "TM3", campaign: "B1", route: "warm", source: "incubator", referrer: "Founder introduction via incubator", evidence: "Series C Jul 2026; India growth hiring challenge Oct 2026 [06][07].", touch: d(2, 18), verified: d(2, 20), replied: d(2, 23), sentiment: "positive", meeting: d(2, 27, 15), buyer: "India Growth / Developer Community Lead" },
];

/* Synthetic accounts that reached deals (cold and bet-5 wins) */
const SYN_DEAL_ACCOUNTS: NamedSpec[] = [
  { id: "AC101", name: "Kestrel Mobility", sector: "S01", owner: "TM3", campaign: "OC", route: "cold", source: "cold_email", evidence: "Synthetic account (simulated).", touch: d(2, 11, 9), replied: d(2, 17), sentiment: "positive", meeting: d(2, 22, 16), buyer: "Growth Marketing Lead" },
  { id: "AC102", name: "Ridgeway Foods", sector: "S09", owner: "TM4", campaign: "OC", route: "cold", source: "linkedin", evidence: "Synthetic account (simulated).", touch: d(2, 19), replied: d(2, 26), sentiment: "positive", meeting: d(3, 3, 12), buyer: "Brand Activation Manager" },
  { id: "AC103", name: "Halcyon Wear", sector: "S09", owner: "TM4", campaign: "OC", route: "cold", source: "cold_email", evidence: "Synthetic account (simulated).", touch: d(2, 12), replied: d(2, 18), sentiment: "positive", meeting: d(2, 24, 15), buyer: "D2C Marketing Lead" },
  { id: "AC104", name: "Saffron Bytes", sector: "S02", owner: "TM2", campaign: "B5", route: "cold", source: "cold_email", evidence: "Synthetic account (simulated).", touch: d(2, 12, 11), replied: d(2, 18), sentiment: "positive", meeting: d(2, 23, 12), buyer: "Developer Marketing Lead" },
];

/* ------------------------------------------------------------------ */
/* Deals                                                               */
/* ------------------------------------------------------------------ */

function sched(invoiceAt: string, value: number, lines: [ScheduleLine["label"], number, number][]): ScheduleLine[] {
  return lines.map(([label, pct, days]) => ({ label, pct, amountInr: Math.round((value * pct) / 100), dueAt: addDays(invoiceAt, days) }));
}
const std = (invoiceAt: string, value: number) => sched(invoiceAt, value, [["deposit", 60, 7], ["balance", 40, 21]]);
const upfront = (invoiceAt: string, value: number) => sched(invoiceAt, value, [["full", 100, 7]]);

interface DealSpec {
  id: string;
  account: string;
  campaign: string;
  pkg: PackageCode;
  value: number;
  stages: [DealStage, string, string?][];
  funded?: string;
  expectedSign?: string;
  schedule: ScheduleLine[];
  inKind?: [number, string];
  upgrade?: Deal["upgrade"];
  outcome: string;
  kpi: string;
  procurement?: string;
  ap?: string;
  next?: [string, string];
  lastActivity: string;
  lostReason?: string;
  notes?: string;
  category?: string;
  exclusiveCategory?: boolean;
}

const DEALS: DealSpec[] = [
  { id: "D01", account: "AC001", campaign: "OW", pkg: "A", value: 190_000, stages: [["proposal_sent", d(2, 16)], ["negotiating", d(2, 19)], ["signed", d(2, 24, 16)]], funded: d(2, 18), schedule: std(d(2, 25), 190_000), outcome: "Summit-wide visibility plus relevant technical opt-ins through an approved CTA.", kpi: "Delivered placements; verified technical opt-ins", ap: "AP desk, Ahmedabad", lastActivity: d(3, 10), next: ["Approve main-stage branding files", d(3, 25)] },
  { id: "D02", account: "AC002", campaign: "OW", pkg: "T", value: 125_000, stages: [["proposal_sent", d(2, 18)], ["negotiating", d(2, 23)], ["signed", d(3, 1, 15)]], funded: d(2, 22), schedule: std(d(3, 2), 125_000), outcome: "Mock-interview challenge for students; hiring touchpoint for beta founders.", kpi: "Eligible interviews completed", ap: "Finance, Bengaluru", lastActivity: d(3, 9), next: ["Finalise challenge brief and scoring rubric", d(3, 22)] },
  { id: "D03", account: "AC003", campaign: "OW", pkg: "P", value: 150_000, stages: [["proposal_sent", d(2, 20)], ["negotiating", d(2, 24)], ["signed", d(3, 1, 12)]], funded: d(2, 27), schedule: std(d(3, 5), 150_000), upgrade: { campaignId: "B4", fromPackage: "XL", baseValueInr: 110_000, incrementInr: 40_000, status: "accepted", offeredAt: d(3, 2), decidedAt: d(3, 4, 17) }, outcome: "Creator pop-up shifts with retail code and QR tracking, plus a sponsor-run follow-up for opted-in shoppers.", kpi: "Eligible first orders and store redemptions", ap: "Accounts payable, Gurgaon", lastActivity: d(3, 13), next: ["Chase ₹90,000 deposit due 12 Mar", d(3, 16)], notes: "Upgraded XL ₹110k → premium ₹150k on 4 Mar; original XL invoices voided and re-issued 5 Mar." },
  { id: "D04", account: "AC004", campaign: "OW", pkg: "X", value: 80_000, stages: [["proposal_sent", d(2, 19)], ["negotiating", d(2, 22)], ["signed", d(2, 26, 14)]], funded: d(2, 24), schedule: std(d(2, 27), 80_000), upgrade: { campaignId: "B4", fromPackage: "X", baseValueInr: 80_000, incrementInr: 70_000, status: "declined", offeredAt: d(3, 2), decidedAt: d(3, 3, 12) }, outcome: "Stationary e-cycle demo with tracked bookings at an approved nearby dealer.", kpi: "Attended test rides", ap: "Finance, Kolkata", lastActivity: d(3, 12), next: ["Collect remaining ₹18,000 of the deposit", d(3, 17)] },
  { id: "D05", account: "AC005", campaign: "OW", pkg: "P", value: 150_000, stages: [["proposal_sent", d(2, 21)], ["negotiating", d(2, 24)], ["signed", d(2, 26, 17)]], funded: d(2, 25), schedule: std(d(3, 6), 150_000), upgrade: { campaignId: "B4", fromPackage: "X", baseValueInr: 80_000, incrementInr: 70_000, status: "accepted", offeredAt: d(3, 2), decidedAt: d(3, 5, 16) }, outcome: "Outstation travel desk with a consented cohort and a sponsor-run booking follow-up.", kpi: "Eligible completed first bookings", ap: "Accounts, Gurgaon", lastActivity: d(3, 12), next: ["Confirm travel-desk staffing", d(3, 24)], notes: "Upgraded X ₹80k → premium ₹150k on 5 Mar; invoices issued on the upgraded value." },
  { id: "D06", account: "AC006", campaign: "OW", pkg: "E", value: 65_000, stages: [["proposal_sent", d(2, 22)], ["negotiating", d(2, 26)], ["signed", d(3, 4, 15)]], funded: d(3, 1), schedule: sched(d(3, 5), 65_000, [["deposit", 60, 7], ["balance", 40, 45]]), outcome: "Industrial supplier and employer desk.", kpi: "Opted-in engineering or founder follow-ups", procurement: "AP policy pays balances 45 days after invoice; standard 21-day term refused.", ap: "AP desk, Pune", lastActivity: d(3, 11), next: ["Ask AP for an earlier tranche or prepayment on the ₹26k balance", d(3, 18)] },
  { id: "D07", account: "AC007", campaign: "OW", pkg: "E", value: 65_000, stages: [["proposal_sent", d(2, 21)], ["negotiating", d(2, 25)], ["signed", d(3, 2, 14)]], funded: d(2, 27), schedule: std(d(3, 3), 65_000), outcome: "Merchant shipping desk; beta sellers request an integration review.", kpi: "Qualified appointments", ap: "AP, Bengaluru", lastActivity: d(3, 11), next: ["Confirm seller cohort list", d(3, 26)] },
  { id: "D08", account: "AC008", campaign: "OW", pkg: "F", value: 110_000, stages: [["proposal_sent", d(2, 24)], ["negotiating", d(3, 3)]], funded: d(3, 6), expectedSign: d(3, 18), schedule: std(d(3, 19), 110_000), inKind: [50_000, "Cloud credits for participating teams (tracked separately)"], outcome: "Deploy-a-demo clinic for students and alpha teams; migration review for beta teams.", kpi: "Verified deployments and attended reviews", procurement: "Standard 60/40 accepted; invoice can be issued the day after signature.", lastActivity: d(3, 12), next: ["Hold founder-slot decision until All In Capital confirms dates", d(3, 18)], notes: "Negotiated ₹110k (ask ₹125k, floor ₹105k). Competes with All In Capital for the single founder programme slot." },
  { id: "D09", account: "AC009", campaign: "OW", pkg: "F", value: 125_000, stages: [["proposal_sent", d(2, 22)], ["negotiating", d(3, 1)]], funded: d(3, 4), expectedSign: d(3, 26), schedule: std(d(3, 30), 125_000), outcome: "Thesis-matched student and independent founders; beta teams book office hours.", kpi: "Qualified investor meetings held", procurement: "Fund AP runs a month-end cycle: invoice accepted only from 30 Mar, so the 21-day balance lands on 20 Apr.", lastActivity: d(3, 11), next: ["Ask whether the ₹50k balance can be paid by 9 Apr", d(3, 18)], notes: "Competes with Utho for the founder programme slot." },
  { id: "D10", account: "AC010", campaign: "OW", pkg: "F", value: 125_000, stages: [["proposal_sent", d(2, 23)], ["lost", d(3, 8, 12)]], schedule: std(d(3, 10), 125_000), outcome: "Curated founder roundtable.", kpi: "Completed qualified follow-ups", lastActivity: d(3, 8), lostReason: "India entity cannot contract and pay before April; smaller activation offered and declined." },
  { id: "D11", account: "AC011", campaign: "OW", pkg: "X", value: 80_000, stages: [["proposal_sent", d(2, 26)], ["negotiating", d(3, 8)]], expectedSign: d(3, 19), schedule: std(d(3, 20), 80_000), outcome: "Creator accessory station with student and founder demo kits.", kpi: "Assisted trials and code-attributed first orders", lastActivity: d(3, 10), next: ["Send contract with demo-unit annex", d(3, 16)] },
  { id: "D12", account: "AC012", campaign: "OW", pkg: "E", value: 65_000, stages: [["proposal_sent", d(3, 1)]], expectedSign: d(3, 17), schedule: std(d(3, 18), 65_000), outcome: "Clean-tech project and partnership desk.", kpi: "Qualified student projects and founder meetings", procurement: "Filing-watch account: contracting authority and pay dates unconfirmed.", lastActivity: d(3, 3), next: ["Follow up: no reply since 3 Mar", d(3, 14)] },
  { id: "D13", account: "AC013", campaign: "OW", pkg: "X", value: 80_000, stages: [["proposal_sent", d(2, 27)], ["lost", d(3, 11, 15)]], schedule: std(d(3, 12), 80_000), outcome: "Engineering materials desk.", kpi: "Qualified technical meetings", lastActivity: d(3, 11), lostReason: "No funded technical track this quarter." },
  { id: "D14", account: "AC014", campaign: "OW", pkg: "X", value: 80_000, stages: [["proposal_sent", d(3, 2)], ["on_hold", d(3, 9, 12)]], schedule: std(d(3, 23), 80_000), outcome: "Approved student engagement and sampling zone.", kpi: "Unique trials and code redemptions", lastActivity: d(3, 9), next: ["Resolve beverage-category exclusivity before quoting", d(3, 19)], category: "Beverages", notes: "On hold: overlaps with Sweet Karam Coffee's request for beverage exclusivity at the social night." },
  { id: "D15", account: "AC019", campaign: "B2", pkg: "D", value: 40_000, stages: [["proposal_sent", d(3, 2)], ["negotiating", d(3, 9)]], funded: d(3, 4), expectedSign: d(3, 17), schedule: upfront(d(3, 17), 40_000), outcome: "Tagged digital placement for a paper-trading challenge.", kpi: "Unique clicks and eligible sign-ups", lastActivity: d(3, 12), next: ["Send digital placement contract (100% upfront)", d(3, 16)] },
  { id: "D16", account: "AC020", campaign: "B2", pkg: "D", value: 40_000, stages: [["proposal_sent", d(2, 25)], ["signed", d(3, 3, 13)]], funded: d(3, 2), schedule: upfront(d(3, 3), 40_000), outcome: "Sponsored evaluation brief with tracked CTA.", kpi: "Completed eligible evaluations", ap: "Founder pays directly", lastActivity: d(3, 8) },
  { id: "D17", account: "AC021", campaign: "B2", pkg: "D", value: 40_000, stages: [["proposal_sent", d(3, 11)]], expectedSign: d(3, 22), schedule: upfront(d(3, 22), 40_000), outcome: "Application desk placement for students; employer desk for beta startups.", kpi: "Eligible applications and employer enquiries", lastActivity: d(3, 11), next: ["Confirm a funded NCR budget owner", d(3, 18)] },
  { id: "D18", account: "AC022", campaign: "B2", pkg: "S", value: 110_000, stages: [["proposal_sent", d(2, 26)], ["negotiating", d(3, 5)]], funded: d(3, 3), expectedSign: d(3, 19), schedule: std(d(3, 20), 110_000), inKind: [25_000, "Sampling stock"], outcome: "Comedy-night recognition plus a sampling station with an attributable code.", kpi: "Unique trials and eligible first orders", category: "Beverages", exclusiveCategory: true, lastActivity: d(3, 13), next: ["Send contract; agree scope of beverage exclusivity", d(3, 17)] },
  { id: "D19", account: "AC023", campaign: "B1", pkg: "P", value: 150_000, stages: [["proposal_sent", d(2, 25)], ["negotiating", d(3, 8)]], funded: d(3, 4), expectedSign: d(3, 22), schedule: std(d(3, 23), 150_000), outcome: "Merchant and developer trial cohort with a sponsor-run publishing follow-up.", kpi: "Eligible listing submissions", lastActivity: d(3, 12), next: ["Agree conversion report and data owner", d(3, 19)] },
  { id: "D20", account: "AC024", campaign: "B1", pkg: "P", value: 150_000, stages: [["proposal_sent", d(2, 27)]], funded: d(3, 5), expectedSign: d(3, 25), schedule: std(d(3, 26), 150_000), outcome: "Qualified sourcing meetings for hardware founders with a procurement follow-up.", kpi: "Qualified RFQs", procurement: "Vendor onboarding takes ~10 days; balance due 16 Apr is one day before the cutoff.", lastActivity: d(3, 9), next: ["Start vendor onboarding now so the invoice is accepted by 26 Mar", d(3, 19)] },
  { id: "D21", account: "AC025", campaign: "B1", pkg: "P", value: 150_000, stages: [["proposal_sent", d(3, 4)]], expectedSign: d(3, 29), schedule: std(d(3, 30), 150_000), outcome: "Build-and-publish clinic; beta teams test a workflow.", kpi: "Builds published and pilots booked", procurement: "No named budget owner yet.", lastActivity: d(3, 4), next: ["Identify the India growth budget owner", d(3, 15)] },
  { id: "D22", account: "AC101", campaign: "OC", pkg: "E", value: 65_000, stages: [["proposal_sent", d(2, 26)], ["negotiating", d(3, 3)], ["signed", d(3, 9, 16)]], funded: d(3, 6), schedule: std(d(3, 10), 65_000), outcome: "Staffed expo block with test-ride sign-ups.", kpi: "Eligible test-ride bookings", ap: "AP, Noida", lastActivity: d(3, 12), next: ["Confirm deposit lands by 17 Mar", d(3, 17)] },
  { id: "D23", account: "AC102", campaign: "OC", pkg: "E", value: 65_000, stages: [["proposal_sent", d(3, 9)]], expectedSign: d(3, 24), schedule: std(d(3, 25), 65_000), outcome: "Sampling block with attributable code.", kpi: "Unique trials", lastActivity: d(3, 9), next: ["Follow up on proposal", d(3, 16)] },
  { id: "D24", account: "AC103", campaign: "OC", pkg: "X", value: 80_000, stages: [["proposal_sent", d(3, 1)], ["lost", d(3, 10, 11)]], schedule: std(d(3, 12), 80_000), outcome: "Pop-up with first-order code.", kpi: "First orders", lastActivity: d(3, 10), lostReason: "Budget moved to the next financial year." },
  { id: "D25", account: "AC104", campaign: "B5", pkg: "E", value: 65_000, stages: [["proposal_sent", d(3, 2)], ["negotiating", d(3, 12)]], funded: d(3, 11), expectedSign: d(3, 19), schedule: std(d(3, 20), 65_000), outcome: "Developer tooling demo station.", kpi: "Activated trials", lastActivity: d(3, 12), next: ["Send order form", d(3, 17)] },
];

/* ------------------------------------------------------------------ */
/* Invoices and receipts for signed deals                              */
/* ------------------------------------------------------------------ */

interface InvSpec {
  id: string;
  deal: string;
  tranche: Invoice["tranche"];
  amount: number;
  issued: string;
  accepted?: string;
  due: string;
  written?: string;
  status?: Invoice["status"];
  notes?: string;
}

const INVOICES: InvSpec[] = [
  { id: "INV-D01-1", deal: "D01", tranche: "deposit", amount: 114_000, issued: d(2, 25, 11), accepted: d(2, 26), due: d(3, 4, 17), written: d(2, 26) },
  { id: "INV-D01-2", deal: "D01", tranche: "balance", amount: 76_000, issued: d(2, 25, 11), accepted: d(2, 26), due: d(3, 18, 17), written: d(3, 10) },
  { id: "INV-D02-1", deal: "D02", tranche: "deposit", amount: 75_000, issued: d(3, 2, 12), accepted: d(3, 3), due: d(3, 9, 17) },
  { id: "INV-D02-2", deal: "D02", tranche: "balance", amount: 50_000, issued: d(3, 2, 12), accepted: d(3, 3), due: d(3, 23, 17) },
  { id: "INV-D03-0A", deal: "D03", tranche: "deposit", amount: 66_000, issued: d(3, 2, 10), due: d(3, 9, 17), status: "void", notes: "Voided 5 Mar: replaced after the premium upgrade." },
  { id: "INV-D03-0B", deal: "D03", tranche: "balance", amount: 44_000, issued: d(3, 2, 10), due: d(3, 23, 17), status: "void", notes: "Voided 5 Mar: replaced after the premium upgrade." },
  { id: "INV-D03-1", deal: "D03", tranche: "deposit", amount: 90_000, issued: d(3, 5, 12), accepted: d(3, 6), due: d(3, 12, 17) },
  { id: "INV-D03-2", deal: "D03", tranche: "balance", amount: 60_000, issued: d(3, 5, 12), accepted: d(3, 6), due: d(3, 26, 17) },
  { id: "INV-D04-1", deal: "D04", tranche: "deposit", amount: 48_000, issued: d(2, 27, 12), accepted: d(2, 28), due: d(3, 6, 17) },
  { id: "INV-D04-2", deal: "D04", tranche: "balance", amount: 32_000, issued: d(2, 27, 12), accepted: d(2, 28), due: d(3, 20, 17) },
  { id: "INV-D05-1", deal: "D05", tranche: "deposit", amount: 90_000, issued: d(3, 6, 11), accepted: d(3, 7), due: d(3, 13, 17) },
  { id: "INV-D05-2", deal: "D05", tranche: "balance", amount: 60_000, issued: d(3, 6, 11), accepted: d(3, 7), due: d(3, 27, 17), written: d(3, 9) },
  { id: "INV-D06-1", deal: "D06", tranche: "deposit", amount: 39_000, issued: d(3, 5, 15), accepted: d(3, 8), due: d(3, 12, 17) },
  { id: "INV-D06-2", deal: "D06", tranche: "balance", amount: 26_000, issued: d(3, 5, 15), accepted: d(3, 8), due: d(4, 19, 17), written: d(3, 8), notes: "Sponsor AP pays balances 45 days after invoice." },
  { id: "INV-D07-1", deal: "D07", tranche: "deposit", amount: 39_000, issued: d(3, 3, 11), accepted: d(3, 4), due: d(3, 10, 17) },
  { id: "INV-D07-2", deal: "D07", tranche: "balance", amount: 26_000, issued: d(3, 3, 11), accepted: d(3, 4), due: d(3, 24, 17) },
  { id: "INV-D16-1", deal: "D16", tranche: "full", amount: 40_000, issued: d(3, 3, 14), accepted: d(3, 3, 16), due: d(3, 10, 17) },
  { id: "INV-D22-1", deal: "D22", tranche: "deposit", amount: 39_000, issued: d(3, 10, 12), accepted: d(3, 12), due: d(3, 17, 17), written: d(3, 12) },
  { id: "INV-D22-2", deal: "D22", tranche: "balance", amount: 26_000, issued: d(3, 10, 12), accepted: d(3, 12), due: d(3, 31, 17) },
];

const RECEIPTS: Omit<Receipt, "recordedAt">[] = [
  { id: "RC001", txnId: "HDFC-NEFT-27030311422", invoiceId: "INV-D01-1", dealId: "D01", amountInr: 114_000, kind: "credit", creditedAt: d(3, 3, 14, 10), method: "NEFT", source: "bank_import" },
  { id: "RC002", txnId: "ICIC-RTGS-27030811305", invoiceId: "INV-D02-1", dealId: "D02", amountInr: 75_000, kind: "credit", creditedAt: d(3, 8, 11, 30), method: "RTGS", source: "bank_import" },
  { id: "RC003", txnId: "AXIS-NEFT-27030516051", invoiceId: "INV-D04-1", dealId: "D04", amountInr: 30_000, kind: "credit", creditedAt: d(3, 5, 16, 5), method: "NEFT", source: "bank_import", note: "Part-payment: ₹18,000 of the deposit still outstanding." },
  { id: "RC004", txnId: "KOTK-IMPS-27030812455", invoiceId: "INV-D16-1", dealId: "D16", amountInr: 40_000, kind: "credit", creditedAt: d(3, 8, 17, 45), method: "IMPS", source: "bank_import" },
  { id: "RC005", txnId: "SBIN-NEFT-27031010053", invoiceId: "INV-D07-1", dealId: "D07", amountInr: 39_000, kind: "credit", creditedAt: d(3, 10, 10, 5), method: "NEFT", source: "bank_import" },
  { id: "RC006", txnId: "SBIN-NEFT-27031010053", invoiceId: "INV-D07-1", dealId: "D07", amountInr: 39_000, kind: "credit", creditedAt: d(3, 10, 10, 5), method: "NEFT", source: "bank_import", note: "Bank-feed import retry: same transaction ID as RC005." },
  { id: "RC007", txnId: "HDFC-NEFT-27031115204", invoiceId: "INV-D06-1", dealId: "D06", amountInr: 39_000, kind: "credit", creditedAt: d(3, 11, 15, 20), method: "NEFT", source: "bank_import" },
  { id: "RC008", txnId: "YESB-RTGS-27031212408", invoiceId: "INV-D05-1", dealId: "D05", amountInr: 90_000, kind: "credit", creditedAt: d(3, 12, 12, 40), method: "RTGS", source: "bank_import" },
];

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

const TASKS: Omit<Task, "createdAt" | "source">[] = [
  { id: "TK001", title: "Chase NEWME's ₹90,000 deposit (due 12 Mar)", detail: "Invoice INV-D03-1 accepted 6 Mar, still unpaid. Confirm AP batch date with the NCR retail marketing manager.", ownerId: "TM6", dueAt: d(3, 16, 12), status: "open", priority: "high", link: { type: "invoice", id: "INV-D03-1" }, cashAtStakeInr: 90_000 },
  { id: "TK002", title: "Collect EMotorad's remaining ₹18,000 deposit", detail: "₹30,000 of ₹48,000 credited on 5 Mar.", ownerId: "TM6", dueAt: d(3, 17, 17), status: "in_progress", priority: "high", link: { type: "invoice", id: "INV-D04-1" }, cashAtStakeInr: 18_000 },
  { id: "TK003", title: "Ask Monomark AP for an earlier tranche on the ₹26k balance", detail: "Balance due 19 Apr (45-day AP) falls after the cutoff. Ask for prepayment or a split before 9 Apr.", ownerId: "TM6", dueAt: d(3, 12, 17), status: "in_progress", priority: "medium", link: { type: "invoice", id: "INV-D06-2" }, cashAtStakeInr: 26_000 },
  { id: "TK004", title: "Sweet Karam Coffee: contract + beverage exclusivity scope", detail: "Clear the category overlap with Predator Energy before signing the social-night package.", ownerId: "TM4", dueAt: d(3, 17, 17), status: "open", priority: "high", link: { type: "deal", id: "D18" }, cashAtStakeInr: 110_000 },
  { id: "TK005", title: "Moglix: start vendor onboarding this week", detail: "Balance due 16 Apr is one day before the cutoff; onboarding takes ~10 days.", ownerId: "TM5", dueAt: d(3, 19, 17), status: "open", priority: "high", link: { type: "deal", id: "D20" }, cashAtStakeInr: 150_000 },
  { id: "TK006", title: "Emergent: identify the India growth budget owner", ownerId: "TM3", dueAt: d(3, 15, 12), status: "open", priority: "medium", link: { type: "deal", id: "D21" }, cashAtStakeInr: 150_000 },
  { id: "TK007", title: "Approve +3 expo blocks and +4 placements with the venue team", detail: "Needed for the stretch case; current approvals: +2 placements, +3 follow-ups.", ownerId: "TM7", dueAt: d(3, 19, 17), status: "open", priority: "medium", link: { type: "campaign", id: "B1" } },
  { id: "TK008", title: "Rework Bet 5 targeting before the second 50 accounts", detail: "First 50 produced 3 positives (rework band) and 1 funded proposal.", ownerId: "TM2", dueAt: d(3, 17, 17), status: "open", priority: "medium", link: { type: "campaign", id: "B5" } },
  { id: "TK009", title: "Kestrel Mobility: confirm deposit lands by 17 Mar", ownerId: "TM6", dueAt: d(3, 17, 12), status: "open", priority: "medium", link: { type: "invoice", id: "INV-D22-1" }, cashAtStakeInr: 39_000 },
  { id: "TK010", title: "InterviewBuddy: challenge brief and scoring rubric", ownerId: "TM7", dueAt: d(3, 22, 17), status: "open", priority: "low", link: { type: "deal", id: "D02" } },
  { id: "TK011", title: "Fin Maverick: send digital placement contract (100% upfront)", ownerId: "TM2", dueAt: d(3, 16, 17), status: "open", priority: "medium", link: { type: "deal", id: "D15" }, cashAtStakeInr: 40_000 },
  { id: "TK012", title: "NLC India Renewables: follow up (no reply since 3 Mar)", ownerId: "TM5", dueAt: d(3, 14, 17), status: "open", priority: "medium", link: { type: "deal", id: "D12" }, cashAtStakeInr: 65_000 },
  { id: "TK013", title: "Portronics: send contract with demo-unit annex", ownerId: "TM3", dueAt: d(3, 16, 17), status: "open", priority: "medium", link: { type: "deal", id: "D11" }, cashAtStakeInr: 80_000 },
  { id: "TK014", title: "K.P. Energy: approve main-stage branding files", ownerId: "TM7", dueAt: d(3, 25, 17), status: "open", priority: "low", link: { type: "deal", id: "D01" } },
  { id: "TK015", title: "Weekly pipeline and gate review", ownerId: "TM1", dueAt: d(3, 15, 11), status: "done", priority: "medium", link: { type: "campaign", id: "OW" }, completedAt: d(3, 15, 12) },
  { id: "TK016", title: "Reconcile bank feed: drop duplicate Shadowfax import", detail: "RC006 repeats transaction SBIN-NEFT-27031010053; credited once.", ownerId: "TM6", dueAt: d(3, 11, 17), status: "done", priority: "low", link: { type: "invoice", id: "INV-D07-1" }, completedAt: d(3, 11, 16) },
  { id: "TK017", title: "Utho: revised founder-clinic proposal at ₹1.10L", ownerId: "TM3", dueAt: d(3, 12, 17), status: "done", priority: "medium", link: { type: "deal", id: "D08" }, completedAt: d(3, 12, 15) },
  { id: "TK018", title: "Internshala: confirm a funded NCR budget owner", ownerId: "TM5", dueAt: d(3, 18, 17), status: "open", priority: "low", link: { type: "deal", id: "D17" }, cashAtStakeInr: 40_000 },
];

/* ------------------------------------------------------------------ */
/* Synthetic long tail                                                 */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PREFIX = ["Aurora", "Banyan", "Cobalt", "Deccan", "Ember", "Falcon", "Garnet", "Harbor", "Indus", "Jasmine", "Lotus", "Monsoon", "Nimbus", "Orchid", "Peacock", "Quartz", "Tamarind", "Umber", "Vantage", "Willow", "Yamuna", "Zenith", "Amber", "Bodhi", "Cedar", "Dhruv", "Ekam", "Fable", "Ganga", "Ira", "Juniper", "Kavya", "Lumen", "Mango", "Neem", "Oakridge", "Prism", "Raga", "Sitar", "Teal", "Usha", "Vela", "Wren", "Yuva", "Zest", "Arka", "Basil", "Coral", "Dawn", "Echo", "Flint", "Gully", "Hive", "Ion", "Jade", "Kite", "Lark", "Mira", "Nova", "Opal"];
const SUFFIX: Record<SectorCode, string[]> = {
  S01: ["Mobility", "EV", "Motors", "Rides"],
  S02: ["Cloud", "Labs", "AI", "Stack", "Systems"],
  S03: ["Devices", "Electronics", "Audio", "Circuits"],
  S04: ["Capital", "Ventures", "Partners", "Finserv"],
  S05: ["Pay", "Fintech", "Money", "Markets"],
  S06: ["Metals", "Industries", "Steel", "Minerals"],
  S07: ["Learning", "Careers", "Academy", "Skills"],
  S08: ["Chemicals", "Paints", "Build", "Materials"],
  S09: ["Foods", "Wear", "Beverages", "Fitness", "Beauty"],
  S10: ["Logistics", "Travels", "Games", "Air"],
  S11: ["Energy", "Health", "Solar", "Consulting"],
};
const SECTOR_KEYS = Object.keys(SUFFIX) as SectorCode[];
const TITLES = ["Brand Marketing Lead", "Partnerships Manager", "Campus Marketing Manager", "Growth Lead", "Head of Marketing", "Developer Relations Lead", "Talent Acquisition Lead"];

interface LaneSpec {
  campaign: string;
  route: "warm" | "cold";
  count: number;
  contacted: number;
  touchStart: string;
  touchEnd: string;
  verifiedByFeb26?: number;
  verifiedByMar5?: number;
  positives: number;
  positivesByFeb26?: number;
  neutrals: number;
  negatives: number;
  optOuts: number;
  meetings: number;
  meetingsByFeb26?: number;
  sources: SourceType[];
  sectors?: SectorCode[];
}

/** Synthetic accounts per lane, counts chosen so lane totals match the story. */
const LANES: LaneSpec[] = [
  { campaign: "OW", route: "warm", count: 21, contacted: 21, touchStart: d(2, 9), touchEnd: d(3, 8), verifiedByFeb26: 16, verifiedByMar5: 19, positives: 7, neutrals: 6, negatives: 4, optOuts: 0, meetings: 2, sources: ["alumni", "incubator", "ecell_partner", "creator_referral", "inbound_form"] },
  { campaign: "OC", route: "cold", count: 196, contacted: 182, touchStart: d(2, 10), touchEnd: d(3, 12, 16), positives: 14, neutrals: 13, negatives: 9, optOuts: 3, meetings: 6, sources: ["cold_email", "linkedin"] },
  { campaign: "B1", route: "warm", count: 11, contacted: 11, touchStart: d(2, 11), touchEnd: d(3, 5), verifiedByFeb26: 8, verifiedByMar5: 10, positives: 5, neutrals: 3, negatives: 2, optOuts: 0, meetings: 3, meetingsByFeb26: 2, sources: ["alumni", "incubator", "ecell_partner"] },
  { campaign: "B2", route: "warm", count: 8, contacted: 8, touchStart: d(2, 13), touchEnd: d(3, 6), verifiedByFeb26: 5, verifiedByMar5: 7, positives: 3, neutrals: 3, negatives: 1, optOuts: 0, meetings: 1, sources: ["creator_referral", "inbound_form", "alumni"], sectors: ["S09", "S10", "S05", "S07"] },
  { campaign: "B5", route: "cold", count: 99, contacted: 49, touchStart: d(2, 10), touchEnd: d(2, 19, 16), positives: 2, positivesByFeb26: 2, neutrals: 5, negatives: 3, optOuts: 1, meetings: 1, sources: ["cold_email", "linkedin"], sectors: ["S02", "S09"] },
];

/** Interpolate between two dates and snap to working hours (09:00–17:45 IST). */
function lerpDate(a: string, b: string, t: number, jitter: number): string {
  const ms = toMs(a) + (toMs(b) - toMs(a)) * Math.min(1, Math.max(0, t));
  const p = istParts(fromMs(ms));
  return ist(p.y, p.m, p.d, 9 + Math.floor(jitter * 9), Math.floor(jitter * 37) % 4 * 15);
}

/** Touch / verification windows per index bucket so a route is never verified before its first touch. */
function warmTiming(lane: LaneSpec, i: number, jitter: number): { touch: string; verified: string } {
  const a = lane.verifiedByFeb26 ?? 0;
  const b = lane.verifiedByMar5 ?? a;
  if (i < a) {
    const touch = lerpDate(lane.touchStart, d(2, 23), a > 1 ? i / (a - 1) : 0, jitter);
    return { touch, verified: minDate(addDays(touch, 1), d(2, 26, 12)) };
  }
  if (i < b) {
    const touch = lerpDate(d(2, 25), d(3, 3), b - a > 1 ? (i - a) / (b - a - 1) : 0, jitter);
    return { touch, verified: maxDateOf(d(2, 27, 11), minDate(addDays(touch, 1), d(3, 5, 12))) };
  }
  const rest = lane.contacted - b;
  const touch = lerpDate(d(3, 4), lane.touchEnd, rest > 1 ? (i - b) / (rest - 1) : 0, jitter);
  return { touch, verified: clampNow(maxDateOf(d(3, 6, 11), addDays(touch, 1))) };
}

function buildSynthetic(used: Set<string>): Account[] {
  const rnd = mulberry32(20270215);
  const out: Account[] = [];
  let n = 200;
  for (const lane of LANES) {
    for (let i = 0; i < lane.count; i++) {
      const sector = lane.sectors ? lane.sectors[i % lane.sectors.length] : SECTOR_KEYS[Math.floor(rnd() * SECTOR_KEYS.length)];
      let name = "";
      for (let tries = 0; tries < 50; tries++) {
        const p = PREFIX[Math.floor(rnd() * PREFIX.length)];
        const s = SUFFIX[sector][Math.floor(rnd() * SUFFIX[sector].length)];
        name = `${p} ${s}`;
        if (!used.has(name)) break;
      }
      used.add(name);
      const id = `AC${String(n++).padStart(3, "0")}`;
      const contacted = i < lane.contacted;
      const jitter = rnd();
      let touch: string | undefined;
      let verified: string | undefined;
      if (contacted && lane.route === "warm") ({ touch, verified } = warmTiming(lane, i, jitter));
      else if (contacted) touch = lerpDate(lane.touchStart, lane.touchEnd, lane.contacted > 1 ? i / (lane.contacted - 1) : 0, jitter);
      const owner = SECTOR_OWNER[sector];
      const a: Account = {
        id,
        name,
        sector,
        isRealCompany: false,
        evidence: "Synthetic account (simulated).",
        campaignId: lane.campaign,
        route: lane.route,
        source: lane.sources[i % lane.sources.length],
        ownerId: owner,
        targetedAt: addDays(lane.touchStart, -2),
        firstTouchAt: touch,
        buyerTitle: TITLES[Math.floor(rnd() * TITLES.length)],
      };
      if (verified) {
        a.routeVerifiedAt = verified;
        a.referrer = a.source === "inbound_form" ? undefined : "Alumni / partner network";
      }
      if (contacted) {
        // outcome buckets in index order: positives, neutrals, negatives, opt-outs, no reply
        const k = i;
        const replyLag = 2 + Math.floor(rnd() * 5);
        const replyAt = clampNow(addDays(touch!, replyLag));
        if (k < lane.positives) {
          a.repliedAt = lane.positivesByFeb26 ? minDate(replyAt, d(2, 25, 15)) : replyAt;
          a.replySentiment = "positive";
          if (k < lane.meetings) {
            const mAt = clampNow(addDays(a.repliedAt, 3 + Math.floor(rnd() * 4)));
            a.meetingAt = lane.meetingsByFeb26 && k < lane.meetingsByFeb26 ? minDate(mAt, d(2, 25, 16)) : mAt;
            a.nextAction = "Qualify budget owner and procurement path";
            a.nextActionDue = addDays(SEED_NOW, 2 + (k % 4));
          } else {
            a.nextAction = "Book discovery meeting";
            a.nextActionDue = addDays(SEED_NOW, 1 + (k % 3));
          }
        } else if (k < lane.positives + lane.neutrals) {
          a.repliedAt = replyAt;
          a.replySentiment = "neutral";
          a.nextAction = "Send outcome-specific follow-up";
          a.nextActionDue = addDays(SEED_NOW, 2 + (k % 5));
        } else if (k < lane.positives + lane.neutrals + lane.negatives) {
          a.repliedAt = replyAt;
          a.replySentiment = "negative";
        } else if (k < lane.positives + lane.neutrals + lane.negatives + lane.optOuts) {
          a.optedOutAt = replyAt;
        }
      }
      if (!contacted) {
        a.nextAction = lane.campaign === "B5" ? "Held: batch 2 awaits Bet 5 rework" : "Send first touch";
        a.nextActionDue = lane.campaign === "B5" ? undefined : addDays(SEED_NOW, 1);
      }
      out.push(a);
    }
  }
  return out;
}

function clampNow(s: string): string {
  return toMs(s) > toMs(SEED_NOW) ? addDays(SEED_NOW, -0.25) : s;
}
function minDate(a: string, b: string): string {
  return toMs(a) <= toMs(b) ? a : b;
}
function maxDateOf(a: string, b: string): string {
  return toMs(a) >= toMs(b) ? a : b;
}

/* ------------------------------------------------------------------ */
/* Assemble                                                            */
/* ------------------------------------------------------------------ */

export function buildSeed(): LiveDB {
  const used = new Set<string>([...NAMED, ...SYN_DEAL_ACCOUNTS].map((a) => a.name));

  const accounts: Account[] = [...NAMED, ...SYN_DEAL_ACCOUNTS].map((s) => ({
    id: s.id,
    name: s.name,
    sector: s.sector,
    isRealCompany: !s.id.startsWith("AC1"),
    evidence: s.evidence,
    campaignId: s.campaign,
    route: s.route,
    source: s.source,
    referrer: s.referrer,
    ownerId: s.owner,
    targetedAt: addDays(s.touch, -3),
    firstTouchAt: s.touch,
    routeVerifiedAt: s.verified,
    repliedAt: s.replied,
    replySentiment: s.sentiment,
    meetingAt: s.meeting,
    disqualifiedAt: s.disq?.[0],
    disqualifiedReason: s.disq?.[1],
    buyerTitle: s.buyer,
    nextAction: s.nextAction?.[0],
    nextActionDue: s.nextAction?.[1],
  }));
  accounts.push(...buildSynthetic(used));

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const deals: Deal[] = DEALS.map((s) => {
    const acc = accountById.get(s.account)!;
    const pkg = PACKAGES[s.pkg];
    const last = s.stages[s.stages.length - 1];
    const signed = s.stages.find((x) => x[0] === "signed");
    const lost = s.stages.find((x) => x[0] === "lost");
    return {
      id: s.id,
      accountId: s.account,
      campaignId: s.campaign,
      name: `${acc.name} · ${pkg.name}`,
      packageCode: s.pkg,
      askInr: pkg.askInr,
      floorInr: pkg.floorInr,
      valueInr: s.value,
      inKindValueInr: s.inKind?.[0] ?? 0,
      inKindNote: s.inKind?.[1],
      upgrade: s.upgrade,
      stage: last[0],
      stageHistory: s.stages.map(([stage, at, note]) => ({ stage, at, note })),
      proposalAt: s.stages[0][1],
      signedAt: signed?.[1],
      lostAt: lost?.[1],
      lostReason: s.lostReason,
      fundedBriefAt: s.funded,
      expectedSignAt: s.expectedSign,
      schedule: s.schedule,
      slotId: pkg.slot,
      inventory: { ...pkg.inventory },
      category: s.category,
      exclusiveCategory: s.exclusiveCategory,
      ownerId: acc.ownerId,
      buyerTitle: acc.buyerTitle ?? "Budget owner",
      buyerOutcome: s.outcome,
      kpi: s.kpi,
      procurementNote: s.procurement,
      apContact: s.ap,
      nextAction: s.next?.[0],
      nextActionDue: s.next?.[1],
      lastActivityAt: s.lastActivity,
      notes: s.notes,
    };
  });

  // Signed deals: the schedule mirrors live (non-void) invoices.
  const invoices: Invoice[] = INVOICES.map((s) => ({
    id: s.id,
    dealId: s.deal,
    tranche: s.tranche,
    amountInr: s.amount,
    issuedAt: s.issued,
    acceptedAt: s.accepted,
    dueAt: s.due,
    writtenDateAt: s.written,
    status: s.status ?? "issued",
    notes: s.notes,
  }));
  for (const deal of deals.filter((x) => x.stage === "signed")) {
    const inv = invoices.filter((i) => i.dealId === deal.id && i.status !== "void");
    if (inv.length) {
      deal.schedule = inv.map((i) => ({ label: i.tranche, pct: Math.round((i.amountInr / deal.valueInr) * 100), amountInr: i.amountInr, dueAt: i.dueAt }));
    }
  }

  const receipts: Receipt[] = RECEIPTS.map((r) => ({ ...r, recordedAt: r.id === "RC006" ? d(3, 11, 9) : r.creditedAt }));

  const tasks: Task[] = TASKS.map((t) => ({ ...t, createdAt: addDays(t.dueAt, -5), source: "seed" as const }));

  const inventory: InventoryItem[] = (Object.keys(INVENTORY_CAPS) as (keyof typeof INVENTORY_CAPS)[]).map((key) => {
    const c = INVENTORY_CAPS[key];
    const extra: Record<string, [number, number]> = { expo: [0, 3], placements: [2, 4], followUps: [3, 4] };
    const approvedAt: Record<string, string> = { social: d(3, 4, 16) };
    const extraAt: Record<string, string> = { placements: d(3, 4, 15), followUps: d(3, 5, 14) };
    return {
      key,
      label: c.label,
      cap: c.cap,
      approvedExtra: extra[key]?.[0] ?? 0,
      requestedExtra: extra[key]?.[1] ?? 0,
      conditional: c.conditional,
      approved: true,
      approvedAt: approvedAt[key] ?? d(2, 5),
      extraApprovedAt: extraAt[key],
      note:
        key === "social"
          ? "Show rights and performer confirmed in writing on 4 Mar."
          : key === "placements"
            ? "+2 approved 4 Mar; +4 more requested for the stretch."
            : key === "followUps"
              ? "+3 approved 5 Mar (delivery owners named); +4 more requested."
              : key === "expo"
                ? "+3 blocks requested from the venue team; not yet approved."
                : undefined,
    };
  });

  const db: LiveDB = {
    schemaVersion: SCHEMA_VERSION,
    scenario: "CampusFest E-Summit 2027 · simulated campaign state",
    settings: {
      now: SEED_NOW,
      cutoff: EVENT.cutoff,
      internalDeadline: EVENT.internalDeadline,
      outreachStart: EVENT.outreachStart,
      eventStart: EVENT.start,
      eventEnd: EVENT.end,
      focusTarget: "stretch",
      model: {
        stageProbability: { proposal_sent: 0.4, negotiating: 0.65, on_hold: 0.15 },
        collectProbability: { writtenDate: 0.95, accepted: 0.88, issued: 0.75, overdueShort: 0.7, overdueLong: 0.45, futureSchedule: 0.9 },
        stallDays: 7,
        tightDueDays: 2,
      },
    },
    team: TEAM,
    campaigns: CAMPAIGNS,
    accounts,
    deals,
    invoices,
    receipts,
    tasks,
    inventory,
    activity: [],
  };

  db.activity = seedActivity(db);
  return db;
}

function seedActivity(db: LiveDB) {
  const acc = new Map(db.accounts.map((a) => [a.id, a.name]));
  const items: { at: string; summary: string; entity: { type: string; id: string }; action: string }[] = [];
  for (const deal of db.deals) {
    for (const h of deal.stageHistory) {
      items.push({ at: h.at, action: `deal.${h.stage}`, entity: { type: "deal", id: deal.id }, summary: `${acc.get(deal.accountId)} → ${h.stage.replace("_", " ")} (${deal.packageCode}, ₹${deal.valueInr.toLocaleString("en-IN")})` });
    }
    if (deal.fundedBriefAt) items.push({ at: deal.fundedBriefAt, action: "deal.funded_brief", entity: { type: "deal", id: deal.id }, summary: `${acc.get(deal.accountId)}: funded brief confirmed` });
    if (deal.upgrade) items.push({ at: deal.upgrade.decidedAt ?? deal.upgrade.offeredAt, action: `upgrade.${deal.upgrade.status}`, entity: { type: "deal", id: deal.id }, summary: `${acc.get(deal.accountId)}: ₹150k upgrade ${deal.upgrade.status}` });
  }
  for (const r of db.receipts) items.push({ at: r.creditedAt, action: "receipt.credit", entity: { type: "invoice", id: r.invoiceId }, summary: `Bank credit ₹${r.amountInr.toLocaleString("en-IN")} (${r.txnId})${r.id === "RC006" ? " — duplicate import" : ""}` });
  return items
    .filter((x) => toMs(x.at) <= toMs(SEED_NOW))
    .sort((a, b) => toMs(b.at) - toMs(a.at))
    .map((x, i) => ({ id: `EV${String(i + 1).padStart(4, "0")}`, at: x.at, realAt: "2026-11-27T00:00:00.000Z", actor: "seed" as const, action: x.action, entity: x.entity, summary: x.summary }));
}
