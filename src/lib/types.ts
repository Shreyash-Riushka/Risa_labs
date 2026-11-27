/**
 * Domain model for the CampusFest E-Summit 2027 Growth Center (Challenge B: sponsorship cash).
 *
 * Two datasets live side by side:
 *  - HistoryDataset: the supplied 2025 sponsor workbook (synthetic, read-only benchmark, re-importable).
 *  - LiveDB: the 2027 campaign the team runs. Every record is SIMULATED and labelled as such.
 *
 * All timestamps are ISO-8601 strings with an explicit +05:30 offset (Asia/Kolkata).
 * All money is whole Indian rupees (INR).
 */

export type ISODate = string;
export type INR = number;

/* ------------------------------------------------------------------ */
/* Plan vocabulary                                                     */
/* ------------------------------------------------------------------ */

/** Package codes from the Step 3 rate card plus the Step 4 premium outcome package. */
export type PackageCode = "D" | "E" | "X" | "XL" | "F" | "T" | "S" | "A" | "P";

/** Exclusive (capacity-1) rights. */
export type SlotId = "presenting" | "founder" | "student" | "social";

/** The four planning cases from Step 4. */
export type TargetCase = "fallback" | "operating" | "intermediate" | "stretch";

/** The 11 Corporate & Media Relations sector bundles used in Step 2. */
export type SectorCode =
  | "S01" | "S02" | "S03" | "S04" | "S05" | "S06"
  | "S07" | "S08" | "S09" | "S10" | "S11";

export type Lane = "warm" | "cold" | "finance" | "pricing";

export type SourceType =
  | "alumni"
  | "incubator"
  | "ecell_partner"
  | "creator_referral"
  | "inbound_form"
  | "cold_email"
  | "linkedin";

/* ------------------------------------------------------------------ */
/* Live 2027 campaign (simulated)                                      */
/* ------------------------------------------------------------------ */

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  focus: string;
  /** Step 4 workload targets (account owners only). */
  weeklyAccountCapacity?: number;
  weeklyMeetingSlots?: number;
}

export type CampaignStatus = "active" | "scaled" | "changed" | "paused" | "stopped" | "completed";

export type MetricKey =
  | "verified_routes"
  | "meetings_held"
  | "positives"
  | "funded_briefs"
  | "funded_premium_briefs"
  | "funded_digital_buyers"
  | "social_budget_signals"
  | "social_rights_approved"
  | "upgrades_accepted"
  | "written_dates"
  | "invoices_accepted"
  | "funded_proposals"
  | "accounts_contacted";

export interface Threshold {
  id: string;
  label: string;
  metric: MetricKey;
  /** When the signal is judged. */
  checkpoint: ISODate;
  /** value >= scaleAt -> scale */
  scaleAt: number;
  /** value >= changeAt (and < scaleAt) -> change. Below changeAt -> stop. */
  changeAt: number;
  /** Optional denominator for display, e.g. "of first 50". */
  context?: string;
}

export interface CampaignPlan {
  accounts: number;
  positives: number;
  meetings: number;
  proposals: number;
  signed: number;
  signedValueInr: INR;
  preOpeningCashInr: INR;
  addedCostInr: INR;
  feasibility: number; // 1-5, Step 5 judgement
}

export interface Campaign {
  id: string;
  name: string;
  shortName: string;
  kind: "operating" | "bet";
  betRank?: number;
  lane: Lane;
  objective: string;
  audience: string;
  ownerId: string;
  supportOwnerIds: string[];
  startAt: ISODate;
  endAt: ISODate;
  status: CampaignStatus;
  /** Outreach / sales / finance effort allowance (not delivery). */
  effortBudgetInr: INR;
  effortSpentInr: INR;
  plan: CampaignPlan;
  thresholds: Threshold[];
  decisionRules: { scale: string; change: string; stop: string };
  notes: string;
}

export interface Account {
  id: string;
  name: string;
  sector: SectorCode;
  /** True for the 25 researched real companies; deal status is still simulated. */
  isRealCompany: boolean;
  evidence?: string;
  campaignId: string;
  route: "warm" | "cold" | "inbound";
  source: SourceType;
  referrer?: string;
  ownerId: string;
  targetedAt: ISODate;
  firstTouchAt?: ISODate;
  /** Warm only: a referrer reached the budget owner, or the buyer initiated. */
  routeVerifiedAt?: ISODate;
  repliedAt?: ISODate;
  replySentiment?: "positive" | "neutral" | "negative";
  meetingAt?: ISODate;
  disqualifiedAt?: ISODate;
  disqualifiedReason?: string;
  optedOutAt?: ISODate;
  buyerTitle?: string;
  nextAction?: string;
  nextActionDue?: ISODate;
  notes?: string;
}

export type DealStage = "proposal_sent" | "negotiating" | "signed" | "on_hold" | "lost";

export interface ScheduleLine {
  label: "deposit" | "balance" | "full";
  pct: number;
  amountInr: INR;
  dueAt: ISODate;
  /** Original due date before any renegotiation (used for Bet 3 attribution). */
  originalDueAt?: ISODate;
  /** Sponsor confirmed this date in writing (before an invoice exists). */
  writtenDateAt?: ISODate;
}

export interface DealUpgrade {
  campaignId: string; // Bet 4
  fromPackage: PackageCode;
  baseValueInr: INR;
  incrementInr: INR;
  status: "offered" | "accepted" | "declined";
  offeredAt: ISODate;
  decidedAt?: ISODate;
}

export interface Deal {
  id: string;
  accountId: string;
  /** Attribution (operating lane or bet) per the Step 5 attribution rules. */
  campaignId: string;
  name: string;
  packageCode: PackageCode;
  askInr: INR;
  floorInr: INR;
  /** Current agreed or proposed cash value (incl. any accepted upgrade). */
  valueInr: INR;
  inKindValueInr: INR;
  inKindNote?: string;
  upgrade?: DealUpgrade;
  stage: DealStage;
  stageHistory: { stage: DealStage; at: ISODate; note?: string }[];
  proposalAt: ISODate;
  signedAt?: ISODate;
  lostAt?: ISODate;
  lostReason?: string;
  /** Budget owner, fee, buyer outcome and procurement path confirmed in writing. */
  fundedBriefAt?: ISODate;
  expectedSignAt?: ISODate;
  probabilityOverride?: number;
  /** Planned payment schedule (authoritative until invoices exist). */
  schedule: ScheduleLine[];
  slotId?: SlotId;
  /** Inventory consumed if signed. */
  inventory: { expo: number; placements: number; followUps: number };
  category?: string;
  exclusiveCategory?: boolean;
  ownerId: string;
  buyerTitle: string;
  buyerOutcome: string;
  kpi: string;
  procurementNote?: string;
  apContact?: string;
  nextAction?: string;
  nextActionDue?: ISODate;
  lastActivityAt: ISODate;
  notes?: string;
}

export interface Invoice {
  id: string;
  dealId: string;
  tranche: "deposit" | "balance" | "full";
  amountInr: INR;
  issuedAt: ISODate;
  acceptedAt?: ISODate;
  dueAt: ISODate;
  originalDueAt?: ISODate;
  /** Sponsor confirmed the payment date in writing. */
  writtenDateAt?: ISODate;
  status: "issued" | "void";
  notes?: string;
}

export interface Receipt {
  id: string;
  txnId: string;
  invoiceId: string;
  dealId: string;
  /** Positive for credits, negative for reversals. */
  amountInr: INR;
  kind: "credit" | "reversal";
  creditedAt: ISODate;
  method: "NEFT" | "RTGS" | "IMPS" | "UPI" | "Cheque";
  recordedAt: ISODate;
  source: "bank_import" | "manual" | "copilot";
  reversesTxnId?: string;
  note?: string;
}

export type TaskStatus = "open" | "in_progress" | "done" | "cancelled";

export interface Task {
  id: string;
  title: string;
  detail?: string;
  ownerId: string;
  dueAt: ISODate;
  status: TaskStatus;
  priority: "high" | "medium" | "low";
  link?: { type: "deal" | "account" | "campaign" | "invoice"; id: string };
  source: "manual" | "copilot" | "alert" | "seed";
  createdAt: ISODate;
  completedAt?: ISODate;
  cashAtStakeInr?: INR;
}

export type InventoryKey =
  | "presenting"
  | "founder"
  | "student"
  | "social"
  | "expo"
  | "placements"
  | "followUps";

export interface InventoryItem {
  key: InventoryKey;
  label: string;
  cap: number;
  approvedExtra: number;
  /** Extra units requested but not yet approved. */
  requestedExtra: number;
  conditional?: boolean;
  approved: boolean;
  approvedAt?: ISODate;
  extraApprovedAt?: ISODate;
  note?: string;
}

export interface ActivityEntry {
  id: string;
  /** Simulated campaign time. */
  at: ISODate;
  /** Wall-clock time of the edit. */
  realAt: string;
  actor: "user" | "copilot" | "system" | "seed";
  action: string;
  entity: { type: string; id: string };
  summary: string;
}

export interface ModelSettings {
  /** Win probability by open stage. */
  stageProbability: Record<"proposal_sent" | "negotiating" | "on_hold", number>;
  /** Probability an unpaid, due-before-cutoff invoice clears in time. */
  collectProbability: {
    writtenDate: number;
    accepted: number;
    issued: number;
    overdueShort: number;
    overdueLong: number;
    futureSchedule: number;
  };
  stallDays: number;
  tightDueDays: number;
}

export interface Settings {
  now: ISODate;
  cutoff: ISODate;
  internalDeadline: ISODate;
  outreachStart: ISODate;
  eventStart: ISODate;
  eventEnd: ISODate;
  focusTarget: TargetCase;
  model: ModelSettings;
}

export interface LiveDB {
  schemaVersion: number;
  scenario: string;
  settings: Settings;
  team: TeamMember[];
  campaigns: Campaign[];
  accounts: Account[];
  deals: Deal[];
  invoices: Invoice[];
  receipts: Receipt[];
  tasks: Task[];
  inventory: InventoryItem[];
  activity: ActivityEntry[];
}

/* ------------------------------------------------------------------ */
/* 2025 workbook (history)                                             */
/* ------------------------------------------------------------------ */

export interface HEvent {
  event_name: string;
  history_start: ISODate;
  history_end: ISODate;
  event_starts_at: ISODate;
  event_ends_at: ISODate;
  timezone: string;
  currency: string;
  fictional: boolean;
}
export interface HTarget {
  effective_at: ISODate;
  qualified_brands_goal: number;
  confirmed_partnerships_goal: number;
  target_version: string;
}
export interface HBrand {
  brand_name: string;
  industry: string;
  owner_name: string;
  created_at: ISODate;
  brand_id: string;
  owner_id: string;
}
export interface HContact {
  contact_name: string;
  job_title: string;
  brand_name: string;
  created_at: ISODate;
  contact_id: string;
  brand_id: string;
}
export interface HCampaign {
  campaign_name: string;
  channel: string;
  objective: string;
  audience: string;
  owner_name: string;
  planned_start_at: ISODate;
  planned_end_at: ISODate;
  created_at: ISODate;
  sponsor_campaign_id: string;
  owner_id: string;
}
export interface HInteraction {
  brand_name: string;
  contact_name: string;
  campaign_name: string;
  channel: string;
  event_type: string;
  outcome: string;
  summary: string;
  occurred_at: ISODate;
  interaction_id: string;
  attempt_id: string;
  origin_interaction_id: string | null;
  brand_id: string;
  contact_id: string;
  sponsor_campaign_id: string;
  owner_id: string;
}
export interface HQualification {
  brand_name: string;
  qualification_status: string;
  reason: string;
  source_campaign_name: string;
  effective_at: ISODate;
  history_id: string;
  brand_id: string;
  sponsor_campaign_id: string;
}
export interface HOpportunity {
  opportunity_name: string;
  brand_name: string;
  primary_contact_name: string;
  originating_campaign_name: string;
  support_type: string;
  created_at: ISODate;
  opportunity_id: string;
  brand_id: string;
  primary_contact_id: string;
  sponsor_campaign_id: string;
}
export interface HOpportunityVersion {
  opportunity_name: string;
  brand_name: string;
  stage: string;
  proposed_value_inr: number | null;
  confirmed_value_inr: number | null;
  owner_name: string;
  effective_at: ISODate;
  history_id: string;
  opportunity_id: string;
  brand_id: string;
  owner_id: string;
}
export interface HActivation {
  brand_name: string;
  opportunity_name: string;
  attendee_campaign_name: string;
  activation_note: string;
  linked_at: ISODate;
  activation_id: string;
  brand_id: string;
  opportunity_id: string;
  attendee_campaign_id: string;
}

export interface HistoryDataset {
  sourceName: string;
  isOriginal: boolean;
  importedAt: string;
  fingerprint: string;
  readme: { topic: string; description: string }[];
  fieldGuide: { source_table: string; field: string; data_type: string; meaning: string }[];
  event: HEvent;
  targets: HTarget[];
  brands: HBrand[];
  contacts: HContact[];
  campaigns: HCampaign[];
  interactions: HInteraction[];
  qualification: HQualification[];
  opportunities: HOpportunity[];
  opportunityHistory: HOpportunityVersion[];
  activations: HActivation[];
  /** Parser notes: row counts, exact duplicates removed, conflicts, warnings. */
  importNotes: string[];
}
