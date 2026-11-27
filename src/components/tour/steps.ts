/**
 * The product tour: five areas in order (Measure, Diagnose, Decide, Execute, AI copilot). Each
 * step opens a page, highlights one panel (elements tagged data-tour="…") and explains it in
 * plain language for someone seeing the product for the first time.
 */
export type TourSection = "Welcome" | "1 · Measure" | "2 · Diagnose" | "3 · Decide" | "4 · Execute" | "5 · AI copilot" | "Done";

export interface TourStep {
  id: string;
  section: TourSection;
  /** Page to open first; omitted = stay on the current page. */
  route?: string;
  /** data-tour value of the element to highlight; none = centred card. */
  target?: string;
  title: string;
  /** A short line naming what the panel covers. */
  covers?: string;
  body: string;
  /** Optional button that performs the action the step describes. */
  action?: { label: string; run: "openCopilot" | "openDemo" };
  /** Opened automatically when the step starts (and closed after, if the tour opened it). */
  onEnter?: "openDemo";
}

export const SECTIONS: TourSection[] = ["1 · Measure", "2 · Diagnose", "3 · Decide", "4 · Execute", "5 · AI copilot"];

/** One-line summary of each area, used on the Start here page. */
export const SECTION_SUMMARY: Record<string, string> = {
  "1 · Measure": "Track the whole funnel, each campaign's results, targets against actuals, conversion rates, budgets and the cash forecast.",
  "2 · Diagnose": "See which campaigns are working and which aren't, where deals get stuck, and what is driving the numbers.",
  "3 · Decide": "Prioritise, allocate people and limited inventory, and decide what to scale, change or stop.",
  "4 · Execute": "Manage deals, tasks, owners, deadlines and payments. Every change updates the numbers straight away.",
  "5 · AI copilot": "Ask questions in plain language and get answers from the live data, with suggested actions you confirm.",
};

export const STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "Welcome to the CampusFest Growth Center",
    body: "A command center for a college-festival sponsorship team, built around one goal: collect as much sponsorship cash as possible before the festival opens (cutoff 17 Apr 2027, 09:30 IST). This tour shows the five things it does — measure, diagnose, decide, execute and an AI copilot — and highlights where each one lives. It takes about three minutes. The 2027 data is a realistic simulation; the 2025 data is a real historical dataset.",
  },

  // 1 · Measure
  {
    id: "kpis",
    section: "1 · Measure",
    route: "/",
    target: "kpis",
    title: "The headline numbers",
    covers: "Targets vs actuals · forecast",
    body: "Cleared cash is the goal: money that has actually reached the bank before the cutoff, with duplicate payments removed. Committed adds signed invoices that fall due before the cutoff. The forecast estimates where cash will end up by weighting each deal by how likely it is to close and pay, and shows the gap to the chosen target. Signed value is shown for context but never counted as cash.",
  },
  {
    id: "path",
    section: "1 · Measure",
    route: "/",
    target: "path",
    title: "Progress against each target level",
    covers: "Targets vs actuals",
    body: "Four target levels, from a safe minimum to an ambitious stretch goal. The bar fills with cash already cleared, then cash committed, then the forecast. The EVIDENCE label marks the highest target that current results justify.",
  },
  {
    id: "funnel",
    section: "1 · Measure",
    route: "/",
    target: "funnel",
    title: "The growth funnel",
    covers: "Full funnel · conversion rates",
    body: "Every sponsor goes through the same steps: approached → positive reply → meeting → proposal → signed → cash collected. The dashed outline shows where each step should be by today. Each step shows its conversion rate against the plan, and the weakest one is flagged as the bottleneck. Pick a lane to see one campaign's own funnel.",
  },
  {
    id: "runway",
    section: "1 · Measure",
    route: "/",
    target: "runway",
    title: "Where cash will land",
    covers: "Projected outcomes",
    body: "A day-by-day view up to the cutoff: cash already received, then money due from signed deals, then the probability-weighted forecast, drawn against each target line.",
  },
  {
    id: "bet-card",
    section: "1 · Measure",
    route: "/bets",
    target: "bet-card",
    title: "Results for each campaign",
    covers: "Campaign KPIs · budgets",
    body: "Each growth campaign has early-warning indicators with targets set in advance. Its card compares them with actual results and shows expected cash against plan, budget against spend, and cash brought in per rupee spent.",
  },

  // 2 · Diagnose
  {
    id: "diagnosis",
    section: "2 · Diagnose",
    route: "/insights",
    target: "diagnosis",
    title: "What needs attention, and why",
    covers: "What's working and what isn't",
    body: "Problems detected automatically from the data: stalled deals, late or partial payments, payments due after the cutoff, campaigns missing their targets and weak funnel steps. They're ranked by how much cash is at risk, linked to the records behind them, with one click to create a task or ask the AI. Scroll inside the list to see them all.",
  },
  {
    id: "lanes",
    section: "2 · Diagnose",
    route: "/bets",
    target: "lanes",
    title: "Where deals get stuck",
    covers: "Bottlenecks",
    body: "Conversion at every funnel step for each outreach channel — warm introductions versus cold outreach — compared with the expected rates. The Bottleneck column names the step where each channel loses the most deals.",
  },
  {
    id: "drivers",
    section: "2 · Diagnose",
    route: "/insights",
    target: "sensitivity",
    title: "What drives the numbers",
    covers: "Drivers of change",
    body: "Which assumptions move the cash forecast the most — for example, if sponsors pay later than expected or fewer deals close. It shows where a change would hurt or help most. Further down the page, a week-by-week table shows what changed and when.",
  },

  // 3 · Decide
  {
    id: "ladder",
    section: "3 · Decide",
    route: "/bets",
    target: "ladder",
    title: "Raise targets only on evidence",
    covers: "Prioritising",
    body: "A higher target is adopted only when its checks pass by a given date — enough warm leads, sponsors with confirmed budgets, approvals and accepted invoices. Checks that aren't met yet are shown in red.",
  },
  {
    id: "prioritisation",
    section: "3 · Decide",
    route: "/bets",
    target: "prioritisation",
    title: "Scale, change or stop",
    covers: "What to scale, change or stop",
    body: "Each campaign gets a verdict — Scale, Change, Stop or Escalate — from its indicators, with the recommended next action. This table ranks the campaigns by expected cash, how achievable they are and cash per rupee, so effort goes where it pays off.",
  },
  {
    id: "slot",
    section: "3 · Decide",
    route: "/",
    target: "slot",
    title: "Choosing between competing sponsors",
    covers: "Allocating limited inventory",
    body: "Some sponsorship slots can only be sold once. When two sponsors want the same slot, the app compares how much cash each brings in before the cutoff — not just the deal size — and recommends one. If a payment date changes, the recommendation updates. Awarding the slot puts the other offer on hold.",
  },
  {
    id: "capacity",
    section: "3 · Decide",
    route: "/tasks",
    target: "capacity",
    title: "Who can take on more",
    covers: "Allocating people",
    body: "Each team member's workload: new accounts contacted and meetings held this week against weekly limits, plus open deals and overdue tasks.",
  },

  // 4 · Execute
  {
    id: "deal-board",
    section: "4 · Execute",
    route: "/pipeline",
    target: "deal-board",
    title: "Every deal, by stage",
    covers: "Deals · owners · deadlines",
    body: "Click any deal to update its stage, payment dates, owner, next step or invoices. Every change instantly updates the numbers across the app and is saved.",
  },
  {
    id: "task-list",
    section: "4 · Execute",
    route: "/tasks",
    target: "task-list",
    title: "The team's to-do list",
    covers: "Tasks · action items",
    body: "Grouped into overdue, today and upcoming. Each task has an owner, a due date and a link to the deal or invoice it concerns. Tasks come from detected problems, from the AI copilot after you confirm, or are added by hand.",
  },
  {
    id: "invoices",
    section: "4 · Execute",
    route: "/collections",
    target: "invoices",
    title: "Invoices and payments",
    covers: "Updates flow into every number",
    body: "Recording a bank payment updates every metric. The app rejects a payment entered twice, keeps the rest open after a partial payment, and does not count money that arrives after the cutoff.",
  },

  // 5 · AI copilot
  {
    id: "copilot",
    section: "5 · AI copilot",
    route: "/",
    target: "copilot-button",
    title: "Ask the AI analyst",
    covers: "Answers from the live data",
    body: "An AI analyst built into the app. It answers from the app's live data rather than general knowledge, uses a calculator for every number, shows which records it used, says clearly when the data can't answer, and turns recommendations into tasks once you confirm. Try: “Which campaigns should we scale, change or stop right now?”",
    action: { label: "Open the copilot", run: "openCopilot" },
  },
  {
    id: "workflow",
    section: "5 · AI copilot",
    route: "/",
    target: "demo-guide",
    onEnter: "openDemo",
    title: "One scenario, end to end",
    covers: "A complete workflow",
    body: "This guided checklist runs one complete scenario: find the deal most at risk, ask a follow-up “what if”, ask something the data can't answer, create a task, change a payment date, record a payment and watch the numbers update, then reload to see everything was saved. It also tries duplicate, partial and late payments. Reopen it any time with Guided demo in the top bar.",
  },
  {
    id: "workbook",
    section: "5 · AI copilot",
    route: "/data",
    target: "workbook",
    title: "The source data",
    covers: "Original data · changed data",
    body: "The original 2025 sponsor dataset stays in the app and can be downloaded. Upload a changed copy to see a before/after comparison — the history page and the AI switch to it — and restore the original at any time. Forecast assumptions can be edited further down.",
  },

  {
    id: "done",
    section: "Done",
    route: "/start",
    title: "That's the tour",
    body: "This Start here page lists every area with a link, so you can jump back to anything. The README explains the research, assumptions, calculations and testing behind the numbers. Use the clock in the top bar to move through the campaign timeline, and the target picker to compare goal levels.",
  },
];

export const stepIndex = (id: string) => Math.max(0, STEPS.findIndex((s) => s.id === id));
