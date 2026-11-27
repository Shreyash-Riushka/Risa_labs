/**
 * The strategy, encoded as data. Every number here comes from the Challenge B documents
 * (Steps 1–5 and the 3-slide strategy) unless it is explicitly tagged as an assumption.
 */
import type { INR, InventoryKey, PackageCode, SectorCode, SlotId, TargetCase } from "./types";
import { ist } from "./time";

/* ---------------------------------------------------------------- */
/* Event and cash rules (Step 1 charter)                            */
/* ---------------------------------------------------------------- */

export const EVENT = {
  name: "CampusFest E-Summit 2027",
  city: "Delhi",
  host: "IIT Delhi eDC (hypothetical host)",
  start: ist(2027, 4, 17, 9, 30),
  end: ist(2027, 4, 18, 20, 0),
  /** KPI cutoff: eligible credits strictly before this instant count. */
  cutoff: ist(2027, 4, 17, 9, 30),
  internalDeadline: ist(2027, 4, 9, 17, 0),
  outreachStart: ist(2027, 2, 8, 9, 0),
  proposalWave: ist(2027, 3, 5, 18, 0),
  invoiceGate: ist(2027, 3, 19, 18, 0),
  reconcile: ist(2027, 4, 16, 18, 0),
  standardTerms: "60% within 7 calendar days of invoice, 40% within 21 calendar days",
} as const;

/* ---------------------------------------------------------------- */
/* Rate card (Step 3) + premium package (Step 4)                    */
/* ---------------------------------------------------------------- */

export interface PackageSpec {
  code: PackageCode;
  name: string;
  askInr: INR;
  floorInr: INR;
  costCapInr: INR;
  includes: string;
  inventory: { expo: number; placements: number; followUps: number };
  slot?: SlotId;
  note?: string;
}

export const PACKAGES: Record<PackageCode, PackageSpec> = {
  D: { code: "D", name: "Digital pilot", askInr: 40_000, floorInr: 30_000, costCapInr: 8_000, includes: "1 tagged owned-channel placement and a report. No physical activation.", inventory: { expo: 0, placements: 1, followUps: 0 } },
  E: { code: "E", name: "Expo only", askInr: 65_000, floorInr: 50_000, costCapInr: 16_000, includes: "1 staffed expo block and report.", inventory: { expo: 1, placements: 0, followUps: 0 } },
  X: { code: "X", name: "Activation", askInr: 80_000, floorInr: 65_000, costCapInr: 20_000, includes: "1 expo block, 1 tracked owned placement, approved on-site credit and report.", inventory: { expo: 1, placements: 1, followUps: 0 } },
  XL: { code: "XL", name: "Extended activation", askInr: 110_000, floorInr: 90_000, costCapInr: 28_000, includes: "2 expo blocks or staffed shifts, 1 owned placement and segmented outcomes report.", inventory: { expo: 2, placements: 1, followUps: 0 } },
  F: { code: "F", name: "Founder programme", askInr: 125_000, floorInr: 105_000, costCapInr: 32_000, includes: "1 founder adoption clinic, 1 expo block, 1 owned placement and opt-in follow-up.", inventory: { expo: 1, placements: 1, followUps: 0 }, slot: "founder" },
  T: { code: "T", name: "Student programme", askInr: 125_000, floorInr: 105_000, costCapInr: 32_000, includes: "1 student challenge, 1 expo block, 1 owned placement and scored outcome report.", inventory: { expo: 1, placements: 1, followUps: 0 }, slot: "student" },
  S: { code: "S", name: "Social night", askInr: 110_000, floorInr: 90_000, costCapInr: 27_000, includes: "1 comedy-night association, 1 expo block, 1 owned placement and tracked offer. Conditional on show rights.", inventory: { expo: 1, placements: 1, followUps: 0 }, slot: "social" },
  A: { code: "A", name: "Summit presenting", askInr: 190_000, floorInr: 160_000, costCapInr: 45_000, includes: "Summit presenting credit, main-stage and signage recognition, 1 lead owned placement and delivery report.", inventory: { expo: 0, placements: 1, followUps: 0 }, slot: "presenting" },
  P: { code: "P", name: "Premium outcome campaign", askInr: 150_000, floorInr: 130_000, costCapInr: 45_000, includes: "₹80k activation + ₹70k for a screened consented cohort, a pre-agreed follow-up session run with the sponsor and a conversion report on sponsor-side data.", inventory: { expo: 1, placements: 1, followUps: 1 }, note: "Floor of ₹130k is an assumption (Step 4 gives the ask only)." },
};

/* ---------------------------------------------------------------- */
/* Inventory (Step 1 / Step 4)                                       */
/* ---------------------------------------------------------------- */

export const INVENTORY_CAPS: Record<InventoryKey, { label: string; cap: number; conditional?: boolean }> = {
  presenting: { label: "Summit presenting slot", cap: 1 },
  founder: { label: "Founder programme slot", cap: 1 },
  student: { label: "Student programme slot", cap: 1 },
  social: { label: "Social-night slot (conditional)", cap: 1, conditional: true },
  expo: { label: "Expo activation blocks", cap: 12 },
  placements: { label: "Owned-channel placements", cap: 8 },
  followUps: { label: "Dedicated follow-up campaigns", cap: 0 },
};

/** Step 4: "₹12.95L ceiling at current asks and inventory". */
export const CURRENT_ASSETS_CEILING_INR = 1_295_000;

/* ---------------------------------------------------------------- */
/* Planning cases (Step 4)                                           */
/* ---------------------------------------------------------------- */

export interface PlanningCase {
  id: TargetCase;
  label: string;
  short: string;
  cold: number;
  warm: number;
  deals: number;
  signedInr: INR;
  preOpeningInr: INR;
  mix: string;
  lateNote: string;
  directCostInr?: INR;
  funnel: { approached: number; positives: number; meetings: number; proposals: number; signed: number };
  needs: string;
}

export const PLANNING_CASES: PlanningCase[] = [
  { id: "fallback", label: "Prior stretch (fallback)", short: "Fallback", cold: 200, warm: 20, deals: 6, signedInr: 570_000, preOpeningInr: 544_000, mix: "Six deals on existing inventory.", lateNote: "Reference case if buyer access fails.", funnel: { approached: 220, positives: 30, meetings: 20, proposals: 12, signed: 6 }, needs: "Fallback if the 26 Feb buyer-access gate fails." },
  { id: "operating", label: "Higher target · current assets", short: "Operating", cold: 200, warm: 40, deals: 10, signedInr: 970_000, preOpeningInr: 944_000, mix: "1 presenting × ₹190k + 2 programmes × ₹125k + 1 extended × ₹110k + 2 activations × ₹80k + 4 expo × ₹65k", lateNote: "One ₹26k expo balance clears after opening.", directCostInr: 241_000, funnel: { approached: 240, positives: 40, meetings: 28, proposals: 18, signed: 10 }, needs: "40 verified warm routes and a presenting buyer with a funded objective." },
  { id: "intermediate", label: "Intermediate · redesign", short: "Intermediate", cold: 300, warm: 60, deals: 15, signedInr: 1_445_000, preOpeningInr: 1_333_000, mix: "1 presenting + 2 programmes + 3 category campaigns × ₹150k + 1 social × ₹110k + 5 expo × ₹65k + 3 digital × ₹40k", lateNote: "One ₹60k category balance and two ₹26k expo balances miss opening.", directCostInr: 375_000, funnel: { approached: 360, positives: 60, meetings: 42, proposals: 27, signed: 15 }, needs: "Path to 60 verified routes, three funded ₹1.50L briefs, +2 owned placements and delivery owners for three follow-ups." },
  { id: "stretch", label: "Benchmark-beating stretch", short: "Stretch", cold: 300, warm: 80, deals: 19, signedInr: 2_045_000, preOpeningInr: 2_019_000, mix: "Intermediate mix plus 4 more category campaigns × ₹150k (7 premium in total)", lateNote: "Delay case ₹18.73L. Advance two ₹60k and one ₹26k balance; one ₹26k stays late.", directCostInr: 555_000, funnel: { approached: 380, positives: 70, meetings: 50, proposals: 33, signed: 19 }, needs: "80 verified warm routes, seven funded premium briefs, approval for +3 expo, +6 placements, +7 follow-ups, social rights, and ₹1.46L of balances advanced." },
];

export const caseById = (id: TargetCase) => PLANNING_CASES.find((c) => c.id === id)!;

/* ---------------------------------------------------------------- */
/* Funnel rates (Step 4)                                             */
/* ---------------------------------------------------------------- */

/**
 * Cold: 10% positive, 10% of positives sign (the 100:10:1 E-Cell IIT Kharagpur benchmark).
 * Warm: per 10 accounts, 5 positive, 4 held, 3 proposed, 2 signed.
 * Cold meeting and proposal rates (60% / 50%) are implied by the Step 4 combined funnel
 * (240 → 40 → 28 → 18 → 10) once the warm lane is removed.
 */
export const FUNNEL_RATES = {
  cold: { positive: 0.1, meeting: 0.6, proposal: 0.5, signed: 1 / 3 },
  warm: { positive: 0.5, meeting: 0.8, proposal: 0.75, signed: 2 / 3 },
} as const;

/** When each stage is expected to happen (used for "plan to date"). Assumption. */
export const STAGE_WINDOWS = {
  approached: [ist(2027, 2, 8), ist(2027, 3, 12, 18)],
  positives: [ist(2027, 2, 10), ist(2027, 3, 15, 18)],
  meetings: [ist(2027, 2, 12), ist(2027, 3, 19, 18)],
  proposals: [ist(2027, 2, 15), ist(2027, 3, 19, 18)],
  signed: [ist(2027, 2, 22), ist(2027, 3, 26, 18)],
  cash: [ist(2027, 2, 26), ist(2027, 4, 16, 18)],
} as const;

/* ---------------------------------------------------------------- */
/* Five bets (Step 5) and prioritisation framework                   */
/* ---------------------------------------------------------------- */

export interface BetPlan {
  campaignId: string;
  rank: number;
  name: string;
  concept: string;
  extraCashInr: INR;
  addedCostInr: INR;
  feasibility: number;
  owner: string;
  timing: string;
  scoreDoc: number;
  why: string;
}

export const BETS: BetPlan[] = [
  { campaignId: "B1", rank: 1, name: "Warm introductions for four new premium buyers", concept: "Four new ₹1.50L category campaigns for screened founder or customer cohorts, sourced through a second pool of 20 verified warm routes.", extraCashInr: 480_000, addedCostInr: 200_000, feasibility: 2, owner: "Commercial lead + account owners", timing: "8 Feb – 12 Mar", scoreDoc: 79.0, why: "Largest cash lever. Requires new introductions, price validation and capacity." },
  { campaignId: "B2", rank: 2, name: "Comedy-night rights + three digital placements", concept: "One social-night partner (₹110k) and three tagged ₹40k digital placements from a separate 20-route warm pool. Show rights are a gating dependency.", extraCashInr: 230_000, addedCostInr: 56_000, feasibility: 3, owner: "Consumer lead + programme/channel", timing: "8 Feb – 19 Mar", scoreDoc: 55.8, why: "Adds four wins using assets with measurable buyer outcomes." },
  { campaignId: "B3", rank: 3, name: "Bring forward three sponsor balances", concept: "Advance balances that would clear after opening (two ₹60k category balances and one ₹26k expo balance in the plan) by getting written dates and accepted invoices early.", extraCashInr: 146_000, addedCostInr: 5_000, feasibility: 4, owner: "Finance owner + commercial lead", timing: "8 Feb – 9 Apr", scoreDoc: 53.2, why: "Highest cash per rupee. Finance owns the process; sponsors control approval and settlement." },
  { campaignId: "B4", rank: 4, name: "Upgrade three already-modelled activations", concept: "Lift one ₹110k extended and two ₹80k activations to the ₹150k premium outcome package. Only the incremental fee is attributed here.", extraCashInr: 180_000, addedCostInr: 77_000, feasibility: 3, owner: "Commercial lead + activation owner", timing: "8 Feb – 19 Mar", scoreDoc: 46.5, why: "Adds fee within the planned pipeline. Needs funded demand and follow-up capacity." },
  { campaignId: "B5", rank: 5, name: "One incremental 100-account cold wave", concept: "Two 50-account batches beyond the operating 200 cold accounts; expect one ₹65k expo deal whose ₹39k deposit counts here.", extraCashInr: 39_000, addedCostInr: 26_000, feasibility: 2, owner: "Four account owners", timing: "8 Feb – 12 Mar", scoreDoc: 20.9, why: "Small incremental cash and a weak historical direct channel. Expand only after a test." },
];

export const SCORE_WEIGHTS = { cash: 0.6, feasibility: 0.25, efficiency: 0.15 } as const;

/** Efficiency bands (cash per rupee of added cost): <1×, 1–<2×, 2–<3×, 3–<5×, ≥5×. */
export function efficiencyBand(cashPerRupee: number): number {
  if (!Number.isFinite(cashPerRupee)) return 5;
  if (cashPerRupee < 1) return 1;
  if (cashPerRupee < 2) return 2;
  if (cashPerRupee < 3) return 3;
  if (cashPerRupee < 5) return 4;
  return 5;
}

/** Step 5 score: cash 60% (scaled to the largest bet), feasibility 25%, efficiency band 15%. */
export function betScore(cashInr: INR, costInr: INR, feasibility: number, maxCashInr: INR): number {
  const cash = maxCashInr > 0 ? (Math.max(0, cashInr) / maxCashInr) * 100 : 0;
  const feas = (feasibility / 5) * 100;
  const eff = (efficiencyBand(costInr > 0 ? cashInr / costInr : Infinity) / 5) * 100;
  return SCORE_WEIGHTS.cash * cash + SCORE_WEIGHTS.feasibility * feas + SCORE_WEIGHTS.efficiency * eff;
}

/** Ideas deliberately deprioritised or rejected (Slide 2 trade-offs, README). */
export const REJECTED_IDEAS = [
  { idea: "Scaling broad cold outreach (email/LinkedIn) before the 50-account test passes", reason: "2025 direct and revival campaigns converted 0 of 21 cash proposals; one extra cold signing per 100 accounts at the 1% assumption." },
  { idea: "Selling earned media, broad database access or unconfirmed third-party assets", reason: "Not deliverable or verifiable; excluded from the sellable menu in Step 1." },
  { idea: "Counting in-kind support (credits, samples, prizes) toward the target", reason: "The KPI is cleared cash; in-kind is tracked separately." },
  { idea: "Discounting below the package floor to close a deal", reason: "Floors protect ≥65% contribution at cost caps; remove an asset or offer a smaller package instead (Step 3)." },
  { idea: "Pricing on estimated impressions or unverified reach claims", reason: "Sponsors buy measurable outcomes; reach claims from proposals are unverified (Research baseline)." },
];

/* ---------------------------------------------------------------- */
/* Sectors (Step 2 GBM bundles)                                      */
/* ---------------------------------------------------------------- */

export const SECTORS: Record<SectorCode, string> = {
  S01: "Automobile, EVs & Tyre",
  S02: "IT, SaaS, AI & Anti-virus",
  S03: "Electronics & Semiconductor",
  S04: "Banking, Insurance, AMCs & CVCs",
  S05: "FinTech, Crypto & Trading",
  S06: "PSUs, Oil, Gas, Metal & Mining",
  S07: "Ed-Tech, Hiring Platforms & OTTs",
  S08: "Chemicals, Paints, Construction & Cement",
  S09: "FMCG, Fashion & Sports and Fitness",
  S10: "Travel, Logistics, Aviation & Gaming",
  S11: "Renewable Energy, Clean Tech, Healthcare & Consulting",
};

/* ---------------------------------------------------------------- */
/* Target-promotion gates (Step 4)                                   */
/* ---------------------------------------------------------------- */

export const GATES = [
  { id: "G1", date: ist(2027, 2, 26, 18), label: "26 Feb · buyer access", supports: "operating" as TargetCase, rule: "40 verified warm routes and a presenting buyer with a funded objective; otherwise keep the ₹5.44L fallback." },
  { id: "G2", date: ist(2027, 3, 5, 18), label: "5 Mar · price and delivery", supports: "intermediate" as TargetCase, rule: "Path to 60 verified routes, three funded ₹1.50L premium briefs, two extra owned placements approved and delivery owners for three follow-ups." },
  { id: "G3", date: ist(2027, 3, 12, 18), label: "Benchmark approval gate", supports: "stretch" as TargetCase, rule: "80 verified warm routes, seven funded premium briefs, approval for +3 expo, +6 placements and +7 follow-ups, and social-night rights confirmed." },
  { id: "G4", date: ist(2027, 3, 19, 18), label: "19 Mar · invoices", supports: "stretch" as TargetCase, rule: "Accepted standard invoices and confirmed dates for the 60/40 split; early acceptance for the balances needed to cross ₹20L." },
];

/* ---------------------------------------------------------------- */
/* 2025 benchmark facts (verified against the workbook)              */
/* ---------------------------------------------------------------- */

export const BENCHMARK_2025 = {
  confirmedCashDeals: 20,
  confirmedCashInr: 2_000_000,
  medianDealInr: 95_000,
  q1Inr: 80_000,
  q3Inr: 112_500,
  warmConfirmed: "20 of 21 cash proposals (warm intros, creator referrals, inbound form)",
  coldConfirmed: "0 of 21 cash proposals (cold email, LinkedIn, past-conversation revival)",
  receiptsAvailable: false,
};

/* ---------------------------------------------------------------- */
/* Assumptions register                                              */
/* ---------------------------------------------------------------- */

export type EvidenceKind = "fact" | "assumption" | "simulated" | "open";

export interface RegisterEntry {
  id: string;
  kind: EvidenceKind;
  topic: string;
  statement: string;
  source: string;
}

export const REGISTER: RegisterEntry[] = [
  { id: "F1", kind: "fact", topic: "2025 benchmark", statement: "20 cash-type deals confirmed ₹20.00L before opening; median ₹95k, Q1 ₹80k, Q3 ₹112.5k, range ₹50k–₹2L.", source: "Sponsor Dataset.xlsx, latest opportunity versions strictly before 12 Apr 2025 10:00 IST (recomputed in-app)." },
  { id: "F2", kind: "fact", topic: "2025 channels", statement: "Warm introductions, creator referrals and the partner interest form confirmed 20 of 21 cash proposals; cold email, LinkedIn and revival confirmed 0 of 21.", source: "Sponsor Dataset.xlsx (recomputed in-app)." },
  { id: "F3", kind: "fact", topic: "2025 receipts", statement: "The workbook has no invoices, payment terms or bank receipts. Historical cleared cash is unknown.", source: "Sponsor Dataset.xlsx Read me + field guide." },
  { id: "F4", kind: "fact", topic: "2025 timing", statement: "Median 5 days proposal→confirmation and 10 days first stage→confirmation for winning cash deals; 15 of 20 confirmed ≥21 days before opening.", source: "Sponsor Dataset.xlsx (recomputed in-app)." },
  { id: "A1", kind: "assumption", topic: "Cold conversion", statement: "Cold: 10% positive, 1% sign (100:10:1). Implied 60% positive→meeting and 50% meeting→proposal.", source: "User's E-Cell IIT Kharagpur experience (Step 4)." },
  { id: "A2", kind: "assumption", topic: "Warm conversion", statement: "Warm: per 10 verified routes, 5 positive, 4 meetings, 3 proposals, 2 signed (20% approach-to-sign).", source: "Step 4 scenario assumption, calibrated against 2025 warm results." },
  { id: "A3", kind: "assumption", topic: "Payment terms", statement: "Standard terms 60% within 7 days of invoice, 40% within 21 days; digital pilots 100% upfront within 7 days.", source: "Step 1 charter / Step 3 collection plan (subject to sponsor agreement)." },
  { id: "A4", kind: "assumption", topic: "Prices", statement: "Rate card asks/floors from Step 3; premium outcome package ₹150k (Step 4). Premium floor ₹130k is an app assumption.", source: "Step 3, Step 4." },
  { id: "A5", kind: "assumption", topic: "Win probability", statement: "Open-deal win probability by stage: proposal sent 40%, negotiating 65%, on hold 15%. Exclusive-slot contenders are normalised so the slot is counted once.", source: "Growth Center forecast model (editable in Data & settings)." },
  { id: "A6", kind: "assumption", topic: "Collection probability", statement: "Unpaid invoice due before cutoff clears with 95% (written date), 88% (accepted), 75% (issued), 70% (≤7 days overdue), 45% (>7 days overdue); future scheduled tranches 90%.", source: "Growth Center forecast model (editable)." },
  { id: "A7", kind: "assumption", topic: "Team", statement: "One sponsorship lead, four account owners, one finance owner, shared programme support; 15 new accounts and 3 meeting slots per owner per week.", source: "Step 1, Step 4 capacity check." },
  { id: "A8", kind: "assumption", topic: "Event", statement: "Fictional E-Summit at IIT Delhi (hypothetical host) on 17–18 Apr 2027; cash KPI cutoff strictly before 17 Apr 09:30 IST.", source: "Step 1 charter." },
  { id: "S1", kind: "simulated", topic: "2027 pipeline", statement: "All 2027 accounts, deals, invoices, receipts and tasks are simulated demo records as of the simulated clock. Real company names come from the Step 2 research shortlist; no company has agreed to anything.", source: "Growth Center seed data." },
  { id: "O1", kind: "open", topic: "Sponsor budgets", statement: "Actual April 2027 budgets, buyers and procurement lead times are unverified for every prospect.", source: "Step 2 (all 25 prospects at research stage)." },
  { id: "O2", kind: "open", topic: "Venue & rights", statement: "Host permission, venue capacity, comedy-show rights and extra inventory approvals need confirmation.", source: "Step 1, Step 4." },
  { id: "O3", kind: "open", topic: "Delivery cost", statement: "Direct-cost caps are planning allowances, not supplier quotes.", source: "Step 3." },
];

export const SOURCES = [
  { id: "brief", label: "RISA Growth APM Assignment (pp. 1–4)" },
  { id: "step1", label: "Step 1 · Sponsor case charter" },
  { id: "step2", label: "Step 2 · GBM sponsor pipeline (25 researched accounts)" },
  { id: "step3", label: "Step 3 · Sponsor packages and rate card" },
  { id: "step4", label: "Step 4 · Path to ₹20 lakh" },
  { id: "step5", label: "Step 5 · Growth bets and decision rules" },
  { id: "workbook", label: "Sponsor Dataset.xlsx (2025, synthetic)" },
];
