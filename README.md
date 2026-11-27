# CampusFest Growth Center

**RISA Labs Growth APM assignment · Challenge B: Sponsorship Growth**
Maximise sponsorship cash collected before CampusFest E-Summit 2027 opens (Delhi, 17–18 April 2027).

| | |
|---|---|
| Strategy | *CampusFest – RISA Growth Strategy* (3-slide PDF, submitted alongside) |
| Working product | Live link: *add after deployment*. Or run it locally in three commands ([Setup](#11-setup)) |
| Stack | Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · OpenRouter + Gemini APIs |
| Start here | The app opens with a three-minute **product tour** (Measure → Diagnose → Decide → Execute → AI copilot). **Start here → Overview** (top of the sidebar) lists every area with links to its screens |

The Growth Center is the command center the sponsorship team would run the campaign from. It measures cash against the target and diagnoses which bets are working. It recommends what to scale, change or stop, and it manages deals, invoices, receipts and tasks. An embedded AI analyst (Gemini) works only from the app's current data and turns its recommendations into tasks the user confirms.

> **Data provenance.** The 2027 pipeline (accounts' deal status, invoices, receipts, tasks) is **simulated**, as the brief allows. The 2025 history is the **supplied `Sponsor Dataset.xlsx`**, loaded unchanged and downloadable from the app. Company names come from the Step 2 research shortlist; no company has agreed to anything.

## Contents

1. [The goal, the KPI and the number](#1-the-goal-the-kpi-and-the-number)
2. [Where each requirement lives](#2-where-each-requirement-lives)
3. [Research](#3-research)
4. [Assumptions: facts vs assumptions](#4-assumptions-facts-vs-assumptions)
5. [Detailed calculations](#5-detailed-calculations)
6. [Prioritisation framework](#6-prioritisation-framework)
7. [The product](#7-the-product)
8. [The AI copilot](#8-the-ai-copilot)
9. [Demo walkthrough](#9-demo-walkthrough)
10. [Testing and verification](#10-testing-and-verification)
11. [Setup](#11-setup)
12. [Tools, plans, and what was reused, modified and verified](#12-tools-plans-and-what-was-reused-modified-and-verified)
13. [Known limitations](#13-known-limitations)
14. [Sources](#14-sources)

---

## 1. The goal, the KPI and the number

**City: Delhi.** Delhi-NCR gives access to a large student network, the local audience for sponsor trials, opt-ins and campus reach. It also has an existing summit precedent: IIT Delhi's BECon documents founder programming and a stand-up night. Founder outreach is nationwide. IIT Delhi's eDC is a *hypothetical* host. The dates, 17–18 April 2027, fall after the institute's pre-registration week and before May exams.

**KPI: cleared cash before opening.** A rupee counts only when a bank credit with a transaction ID lands **strictly before 17 Apr 2027, 09:30 IST**. Further rules:

- A duplicate transaction ID counts once.
- Reversals net off.
- A partial payment counts only what cleared.
- Signed value, invoices, promises and in-kind support never count.

Internal collection deadline: 9 Apr, 17:00. Standard terms: 60% within 7 days of invoice, 40% within 21 days.

**The number: ₹20.19 lakh, if the gates pass.**

| Case | Approached (cold + warm) | Signed | Signed value | Cleared before opening |
|---|---|---|---|---|
| Fallback (prior stretch) | 200 + 20 | 6 | ₹5.70L | ₹5.44L |
| Operating (current assets) | 200 + 40 | 10 | ₹9.70L | **₹9.44L** |
| Intermediate (redesigned inventory) | 300 + 60 | 15 | ₹14.45L | ₹13.33L |
| Stretch (benchmark-beating) | 300 + 80 | 19 | ₹20.45L | **₹20.19L** |

The stretch case beats the 2025 benchmark of ₹20.00L. That benchmark is *confirmed* value; its receipts are unknown. The stretch case counts *cleared* cash, and it is promoted only when four dated evidence gates pass (§6). The app evaluates those gates live and shows which target today's evidence supports.

---

## 2. Where each requirement lives

| Brief requirement | Where in the product |
|---|---|
| **Measure:** complete funnel | Command center → *Funnel vs plan* (a true funnel chart with the plan-to-date outline and the bottleneck flagged); Pipeline → *Accounts & funnel* (the same funnel per lane); Bets & plan → lane table. Covers approached → positive reply → meeting → proposal → signed → cleared cash, per lane: actual, plan-to-date and full plan |
| Campaign KPIs, targets vs actuals, conversion | Bets & plan: per-bet thresholds, expected vs plan cash, stage conversion. Command center → *Path to target* |
| Budgets | Bets & plan: planned cost, spent + committed (effort + delivery at package cost caps), cash per ₹ of cost, live vs plan score |
| Projected outcomes | Probability-weighted forecast at cutoff, best case, daily cash runway to 17 Apr, Insights → Scenario lab |
| **Diagnose** | Insights: alerts by category, funnel bottlenecks, sensitivity tornado, sponsor category conflicts, *What changed* week by week. Bet decisions with the reason |
| **Support decisions** (scale / change / stop, allocate) | Slide 3 thresholds evaluated per bet. Target ladder with gates. *One slot, two offers* decision card. Team capacity panel |
| **Manage execution** (campaigns, tasks, owners, deadlines) | Pipeline (deal drawer: stage, payment schedule, invoices, owner, next action). Collections (invoices, receipts, reversals). Tasks (owners, due dates, overdue). Inventory approvals |
| Changes update analytics, persistently | Every edit recomputes all analytics from the records. State persists in the browser (IndexedDB) across reloads; JSON export and import |
| **AI copilot** | Panel on every page (**Ctrl/⌘ J**): 20 tools over live data; confirmation cards for tasks, record updates and receipts (§8) |
| Demonstrate one complete workflow | **Guided demo** button in the top bar (§9) |
| Easy for a reviewer to follow | The **Tour** button (and a first-visit tour) walks through the product with each panel highlighted; **Start here → Overview** lists every area with *Show me* links |
| Keep the original data for chatbot testing | Data & settings: download the original workbook, upload a modified one (with a before/after diff), restore the original |
| Duplicate / partial / after-cutoff receipts | Collections → *Record receipt* with live validation; edge-case steps in the guided demo |

---

## 3. Research

### 3.1 The 2025 workbook (supplied, synthetic)

Numbers are recomputed inside the app from `Sponsor Dataset.xlsx`. The method: stable IDs, exact-duplicate removal, and the latest version of each record strictly before opening (12 Apr 2025, 10:00 IST).

| Stage | 2025 |
|---|---|
| Brand accounts / contact records | 180 / 270 |
| Outreach before opening | 321 attempts reaching 141 distinct brands |
| Replies → meetings | 109 brands replied; 60 held a meeting (the same 60 were classified qualified) |
| Opportunities → proposals | 58 opportunities (54 cash-type); 46 reached proposal (42 cash-type) |
| Confirmed at opening | 24 partnerships: **20 cash-type worth ₹20.00L** + 4 in-kind worth ₹2.40L |
| Still open at opening | 8 cash negotiations (₹7.20L) and 6 cash proposals (₹3.30L) |
| Receipts, invoices, due dates | **None supplied.** Historical cleared cash is unknown |

**Channel signal** (cash proposals → confirmations, by recorded source):

| Recorded campaign | Cash proposals | Confirmed | Confirmed value |
|---|---|---|---|
| Creator Network Referrals | 8 | 8 | ₹7.25L |
| Warm Partner Introductions | 7 | 6 | ₹6.40L |
| Partner Interest Form | 6 | 6 | ₹6.35L |
| Brand Discovery Email | 7 | 0 | ₹0 |
| Brand Leader LinkedIn | 8 | 0 | ₹0 |
| Past Conversation Revival | 6 | 0 | ₹0 |

Warm, referral and inbound routes confirmed **20 of 21** cash proposals; cold email, LinkedIn and revival confirmed **0 of 21**. These are small, observational, synthetic cohorts. They justify a warm-first plan with a *tested* cold lane, not a causal claim.

**Deal size and timing.** The 20 cash confirmations have a mean of ₹1.00L and a median of ₹95k. The middle half falls between ₹80k and ₹1.125L, and the full range is ₹50k–₹2L. The five largest deals make up 36% of value. Winners took a median 10 days from first stage to confirmation and 5 days from proposal, and 15 of 20 confirmed at least 21 days before opening. These winner-only timings leave out real procurement and payment lead times. That is why the 2027 plan treats payment dates as the main risk and the app tracks them line by line.

### 3.2 Who buys, and why (Steps 2–3)

- **25 researched prospects across 11 sector bundles.** Each has a public evidence trail: campus activations, hiring challenges, funding rounds and regulator filings. Links are in §14.
- **Two buyer types.**
  - *Founder tools and investors* buy tracked product tests or qualified meetings with early-stage teams.
  - *Consumer and hiring sponsors* buy student trials, first orders or completed skills challenges.
- **Selection criteria:**
  - comparable campus spending;
  - a reachable buyer;
  - a measurable outcome;
  - a payment date that lands before 17 April.
- **Outcome pricing, not impressions.** Nine packages run from a ₹40k digital pilot to the ₹1.90L presenting slot, including the ₹1.50L premium outcome campaign. Each package has an ask, a floor and an inventory footprint. The floor protects ≥65% contribution at the delivery cost cap. Exclusive slots (presenting, founder, student, social) have capacity 1.

---

## 4. Assumptions: facts vs assumptions

The same register is in the app (Data & settings → *Assumptions register*). The win and collection probabilities are editable there, and every analytic updates.

| ID | Type | Statement | Source |
|---|---|---|---|
| F1 | fact | 20 cash-type deals confirmed ₹20.00L before opening; median ₹95k, Q1 ₹80k, Q3 ₹112.5k, range ₹50k–₹2L | Workbook, recomputed in-app |
| F2 | fact | Warm intros, creator referrals and the partner interest form confirmed 20 of 21 cash proposals; cold email, LinkedIn and revival confirmed 0 of 21 | Workbook, recomputed in-app |
| F3 | fact | No invoices, payment terms or bank receipts: historical cleared cash is unknown | Workbook read-me and field guide |
| F4 | fact | Median 5 days proposal→confirmation, 10 days first stage→confirmation; 15 of 20 confirmed ≥21 days before opening | Workbook, recomputed in-app |
| A1 | assumption | Cold lane: 10% positive replies, 1% signed (100:10:1); implies 60% positive→meeting and 50% meeting→proposal | E-Cell IIT Kharagpur experience (Step 4) |
| A2 | assumption | Warm lane: per 10 verified routes, 5 positive, 4 meetings, 3 proposals, 2 signed | Step 4, calibrated against 2025 warm results |
| A3 | assumption | Terms: 60% within 7 days of invoice, 40% within 21 days; digital pilots 100% upfront | Steps 1 and 3 |
| A4 | assumption | Rate-card asks and floors (Step 3); premium package ₹1.50L (Step 4); premium floor ₹1.30L is an app assumption | Steps 3–4 |
| A5 | assumption | Open-deal win probability by stage: proposal sent 40%, negotiating 65%, on hold 15%; exclusive-slot contenders normalised so a slot counts once | Forecast model (editable) |
| A6 | assumption | Collection probability before the cutoff: written date 95%, accepted 88%, issued 75%, ≤7 days overdue 70%, >7 days overdue 45%, future tranche 90% | Forecast model (editable) |
| A7 | assumption | Team: 1 lead, 4 account owners, 1 finance owner, shared programme support; 15 new accounts and 3 meeting slots per owner per week | Steps 1 and 4 |
| A8 | assumption | Fictional E-Summit, hypothetical host, 17–18 Apr 2027; cutoff strictly before 17 Apr 09:30 IST | Step 1 |
| S1 | simulated | All 2027 deal states, invoices, receipts and tasks are demo records as of the simulated clock | Seed data |
| O1 | open | April 2027 budgets, buyers and procurement lead times are unverified for every prospect | Step 2 |
| O2 | open | Host permission, venue capacity, comedy-show rights and extra inventory need confirmation | Steps 1 and 4 |
| O3 | open | Delivery-cost caps are planning allowances, not supplier quotes | Step 3 |

---

## 5. Detailed calculations

### 5.1 Funnel by lane

The rates come from assumptions A1–A2. Cold lane: of every 100 approached, 10 reply positively, 6 meet, 3 get a proposal and 1 signs. Warm lane: of every 10 verified routes, 5 reply positively, 4 meet, 3 get a proposal and 2 sign.

| Case | Cold lane | Warm lane | Total |
|---|---|---|---|
| Fallback | 200 → 20 → 12 → 6 → 2 | 20 → 10 → 8 → 6 → 4 | 220 → 30 → 20 → 12 → **6** |
| Operating | 200 → 20 → 12 → 6 → 2 | 40 → 20 → 16 → 12 → 8 | 240 → 40 → 28 → 18 → **10** |
| Intermediate | 300 → 30 → 18 → 9 → 3 | 60 → 30 → 24 → 18 → 12 | 360 → 60 → 42 → 27 → **15** |
| Stretch | 300 → 30 → 18 → 9 → 3 | 80 → 40 → 32 → 24 → 16 | 380 → 70 → 50 → 33 → **19** |

(approached → positive → meeting → proposal → signed.) The stretch case needs 80 warm routes: 40 referrers × 3 specific asks × ⅔ completed.

### 5.2 From signed deals to cash before opening

| Case | Signed mix | Signed | Lands after opening | Cleared before opening |
|---|---|---|---|---|
| Operating | 1 presenting ₹1.90L + 2 programmes × ₹1.25L + 1 extended ₹1.10L + 2 activations × ₹80k + 4 expo × ₹65k | ₹9.70L | one expo balance, 40% × ₹65k = ₹26k | ₹9.70L − ₹0.26L = **₹9.44L** |
| Intermediate | ₹1.90L + 2 × ₹1.25L + 3 category × ₹1.50L + 1 social ₹1.10L + 5 expo × ₹65k + 3 digital × ₹40k | ₹14.45L | one ₹60k category balance + two ₹26k expo balances | ₹14.45L − ₹0.60L − ₹0.52L = **₹13.33L** |
| Stretch | intermediate + 4 more category campaigns × ₹1.50L | ₹20.45L | with no action, 2 × ₹60k + 2 × ₹26k = ₹1.72L late (delay case ₹18.73L). Bet 3 advances ₹1.46L; one ₹26k stays late | ₹20.45L − ₹0.26L = **₹20.19L** |

The current assets have a ceiling of **₹12.95L** at current asks. Reaching ₹20L therefore needs redesigned premium inventory, not just more of the same.

**Bridge to the stretch** (slide 2):

| Component | Bets | Amount |
|---|---|---|
| Operating case | — | ₹9.44L |
| New deals and upgrades | B1 ₹4.80L + B2 ₹2.30L + B4 ₹1.80L + B5 ₹0.39L | ₹9.29L |
| Collected earlier | B3 | ₹1.46L |
| **Stretch** | | **₹20.19L** |

Added cost: ₹2.00L + ₹56k + ₹5k + ₹77k + ₹26k = **₹3.64L**.

### 5.3 Live forecast (what the app computes)

```
forecast = cleared
         + Σ unpaid signed invoice lines due before the cutoff         × collection probability
         + Σ open-deal schedule lines due before the cutoff × win probability × collection probability
committed = cleared + unpaid signed invoices due before the cutoff (unweighted)
best case = every pre-cutoff line of every signed and open deal clears
```

Probabilities are assumptions A5–A6. Lines due after the cutoff are excluded. The engine keeps them as "scheduled after cutoff", which is Bet 3's working list.

**Seeded state at the default clock** (Mon 15 Mar 2027, 18:00 IST):

| Measure | Value |
|---|---|
| Cleared | ₹4,27,000 (7 credits; 1 duplicate of ₹39,000 ignored) |
| Committed | ₹9,04,000 |
| Forecast | ₹13,37,045 |
| Best case | ₹18,69,000 |
| Signed | ₹9,30,000 across 9 deals |
| Scheduled after the cutoff | ₹1,36,000 |
| Overdue | 2 invoices, ₹1,08,000 |

The gate evidence supports the **intermediate** target. Stretch still needs, among other things, 80 verified warm routes (64 today) and 7 funded premium briefs (4 today).

### 5.4 One slot, two offers (the slide 3 decision)

The founder-programme slot has one seat and two negotiating offers.

| Offer | Value | Schedule | Before opening |
|---|---|---|---|
| Utho (D08) | ₹1.10L | ₹66k due 26 Mar + ₹44k due 9 Apr | **₹1,10,000** |
| All In Capital (D09) | ₹1.25L | ₹75k due 6 Apr + ₹50k due 20 Apr | **₹75,000** |

The smaller deal, Utho, leads by ₹35,000 because more of its cash lands before the cutoff. Now move All In Capital's ₹50k balance to 8 Apr and confirm it in writing. All In Capital then brings **₹1,25,000** before opening and leads by ₹15,000, so the recommendation flips. The portfolio forecast rises by ₹22,500 (₹13,37,045 → ₹13,59,545). Awarding the slot signs the winner, issues its invoices and puts the other offer on hold, so the slot is never sold twice.

### 5.5 Bet scoring (Step 5)

```
score = 0.60 × cash score + 0.25 × feasibility score + 0.15 × efficiency score

cash score        = bet cash ÷ largest bet cash × 100
feasibility score = rating ÷ 5 × 100
efficiency score  = band ÷ 5 × 100
```

Efficiency bands, by cash per ₹ of added cost: <1× → 1, 1–2× → 2, 2–3× → 3, 3–5× → 4, ≥5× → 5.

| Bet | Extra cash | Added cost | Cash / ₹ | Band | Feasibility | Score |
|---|---|---|---|---|---|---|
| B1 Warm introductions (4 premium buyers) | ₹4.80L | ₹2.00L | 2.4× | 3 | 2/5 | 60.0 + 10.0 + 9.0 = **79.0** |
| B2 Comedy night + 3 digital placements | ₹2.30L | ₹56k | 4.1× | 4 | 3/5 | 28.75 + 15.0 + 12.0 = **55.8** |
| B3 Bring three balances forward | ₹1.46L | ₹5k | 29.2× | 5 | 4/5 | 18.25 + 20.0 + 15.0 = **53.2**¹ |
| B4 Upgrade three activations to ₹1.50L | ₹1.80L | ₹77k | 2.3× | 3 | 3/5 | 22.5 + 15.0 + 9.0 = **46.5** |
| B5 One extra 100-account cold wave | ₹39k | ₹26k | 1.5× | 2 | 2/5 | 4.875 + 10.0 + 6.0 = **20.9** |

¹ 53.25 rounded half-to-even, as in the deck. The app recomputes a **live score** per bet from current expected cash and shows it beside the plan score.

---

## 6. Prioritisation framework

**Weights.** Incremental pre-opening cash 60%, feasibility 25%, cash per rupee 15%. Cash dominates because the KPI is cash. Feasibility captures dependencies the team doesn't control: buyer access, show rights, approvals. Efficiency keeps a cheap, certain lever (B3) from being buried by large, uncertain ones.

**Decisions.**

- **Double down:** B1 (the largest lever) and B3 (the highest cash per rupee; it starts on day one because it only moves existing receipts across the cutoff).
- **Conditional:** B2 is gated on comedy-show rights. B4 needs funded demand and follow-up delivery capacity.
- **Test before scaling:** B5. The 2025 cold routes converted 0 of 21, so the first 50 accounts must earn the second 50.
- **Overlap handling:**
  - B4 counts only the *incremental* fee on deals already in the plan.
  - B3 moves existing receipts forward and adds no new revenue.
  - The extra cold deal is counted once.
  - Exclusive-slot contenders are normalised so the forecast never counts a slot twice.

**Rejected or deprioritised.**

| Idea | Why not |
|---|---|
| Scaling broad cold outreach before the 50-account test passes | 0 of 21 cold proposals converted in 2025 |
| Selling earned media, database access or unconfirmed third-party assets | Not deliverable or verifiable |
| Counting in-kind support toward the target | The KPI is cleared cash; in-kind is tracked separately |
| Discounting below package floors | Floors protect contribution; remove an asset instead |
| Pricing on impressions or unverified reach | Sponsors buy measurable outcomes |

**Scale / change / stop rules** (slide 3). These are encoded as thresholds per bet and evaluated at each checkpoint date on the Bets & plan page. The page shows the decision *at the checkpoint*, the decision *now*, and whether a bet recovered after missing a checkpoint.

| Bet | Checkpoint | Scale signal | Change or stop |
|---|---|---|---|
| B1 Warm buyers | 26 Feb / 5 Mar | 10 verified routes, 4 meetings, 3 funded briefs | Change referrers at 6–9 routes. Drop the stretch uplift below 6 routes or at zero funded briefs |
| B2 Social + digital | 5 Mar | Show rights + 1 social budget; 3 funded digital buyers | Sell 1–2 digital slots if funded. Remove social fees if rights or budget fail |
| B3 Earlier cash | 12 / 19 Mar | 3 written dates by 12 Mar; invoices accepted by 19 Mar | Escalate or ask for prepayment. Remove balances due after opening from the forecast |
| B4 Upgrades | 5 Mar | 3 accepted ₹1.50L offers with agreed outcomes | Book only accepted upgrades |
| B5 Cold wave | 26 Feb / 12 Mar | First 50 accounts yield ≥5 positives and ≥1 funded proposal | Rework at 3–4 positives. Stop below 3, or if 100 accounts yield zero funded proposals |

**Target gates.** The target is promoted only on evidence.

| Gate | Date | Promotes to | Condition |
|---|---|---|---|
| G1 | 26 Feb | Operating | 40 verified warm routes and a funded presenting buyer |
| G2 | 5 Mar | Intermediate | Path to 60 routes, 3 funded ₹1.50L briefs, +2 placements, follow-up delivery owners |
| G3 | 12 Mar | Stretch | 80 routes, 7 funded premium briefs, approvals for +3 expo / +6 placements / +7 follow-ups, social rights |
| G4 | 19 Mar | Stretch (confirms) | Accepted invoices and confirmed dates for the 60/40 split |

---

## 7. The product

| Page | What it does |
|---|---|
| **Start here · Overview** | The five areas (Measure, Diagnose, Decide, Execute, AI copilot) with their screens, *Show me* (tour at that step) and *Open* links |
| **Command center** | Live status strip, cash KPIs with trends, path to target against the four cases, daily cash runway to the cutoff, top risks with one-click tasks, the slot decision card, the funnel chart (prospects → cash, plan-to-date outline, bottleneck, lane picker), the five bets, collections due in 14 days, activity log |
| **Pipeline** | Deal board by stage and sortable table; per-lane funnel and account list with filters and *Add account*. Every deal opens a drawer for stage, payment schedule ("confirmed in writing" dates), invoices and credits, owner and AP contact, next action, tasks and history |
| **Collections** | Invoice states (issued, accepted, written date, overdue, partial). The receipt ledger flags duplicates, late credits and reversals. *Record receipt* validates before saving |
| **Tasks** | Overdue / today / next 7 days / later / done; owners, due dates, linked records; team capacity |
| **Bets & plan** | Target ladder with gate checks, each bet's thresholds and current decision, budget vs spend, plan vs live ranking, lane funnel, inventory with approvals, rejected ideas |
| **Insights** | Alerts by category, slot decisions, sensitivity tornado, category conflicts, **Scenario lab** (change probabilities or individual deal dates and amounts on a copy, then ask the copilot to explain), week-by-week *What changed* |
| **2025 benchmark** | The supplied workbook as evidence: snapshot selector, funnel, deal-size distribution, channel table, industry and timing, and what the data cannot say |
| **Data & settings** | Upload a modified workbook (before/after diff) or restore and download the original; export, import or reset 2027 data; edit forecast assumptions; assumptions register; architecture notes |

**How it is built.** All analytics are pure functions of the records: `src/lib/engine/*` covers collections, forecast, funnel, bets, gates, slots, alerts and query. Edits go through one store that recomputes every view and saves to IndexedDB. A **simulated clock** (top bar) moves "now" for the demo. Every metric is computed *as of* that instant, so moving the clock back hides credits that hadn't arrived yet.

**Alert rules** (17 types): stalled deals, passed close dates, unfunded premium proposals, schedule lines after the cutoff, tight due dates, missing or unaccepted invoices, overdue or partial payments, late balances, slot decisions, category conflicts, inventory capacity, bet signals, funnel bottlenecks, overdue owners and data gaps. Each alert carries its evidence (record IDs) and, where useful, a ready-to-confirm task.

**Interface.** Light and dark themes with an animated switch; a sidebar that collapses to icons (**Ctrl/⌘ B**, remembered); a command palette (**Ctrl/⌘ K**) for pages, records and actions; a spotlight tour that follows the brief (opens once on a first visit, then from the **Tour** button); keyboard-accessible dialogs and reduced-motion support.

---

## 8. The AI copilot

### How it works

```
Browser                                                     Server (Next.js route)
┌────────────────────────────────────────────┐   POST /api/chat   ┌──────────────────────────────┐
│ agent loop (src/lib/copilot/agent.ts)       │ ─────────────────► │ holds the API keys            │
│  • sends the conversation                   │   NDJSON stream    │ system prompt + 20 tool specs │
│  • runs the tools the model asks for        │ ◄───────────────── │ OpenRouter first, then Gemini │
│    against the *current* store data         │                    └──────────────┬───────────────┘
│  • returns results, repeats until answered  │                                   │
│  • shows tasks/updates/receipts as cards;   │                                   ▼
│    nothing changes until the user confirms  │                   OpenRouter  ·  Gemini API
└────────────────────────────────────────────┘
```

- **Grounded by construction.** The model sees data only through tools, and tools read the same store the dashboard renders. Edit a deal, record a receipt or upload a new workbook, and the next answer reflects it. Every result carries `as_of` (the simulated clock).
- **Twenty tools:**
  - KPIs, alerts, deals, a single deal, collections, bets and gates, funnel, slot comparison, scenario runs (on a copy, never saved), weekly trend and workload.
  - Generic `query_records` (live) and `query_history` (2025 workbook) with filters, grouping and aggregations, plus `describe_data`.
  - The plan and assumptions register.
  - `calculate`, a safe arithmetic parser with ₹, k/L/cr and `sum / avg / pct`.
  - Three *proposal* tools: task, record update and receipt.
- **Rules in the system prompt:**
  - Every number must come from a tool, with new arithmetic done by `calculate`.
  - Cite record IDs; they render as clickable chips that open the record.
  - Label assumptions vs recorded data.
  - Say "the data can't answer this" and name what is missing.
  - Never claim an action is done until the app confirms it.
- **Formatted money.** Every rupee field returned by a tool comes with a ready-written twin, e.g. `"₹4,77,000 (₹4.77L)"`, which the model copies verbatim. The model does no unit conversion, which is where language models slip.
- **Execution with consent.** Proposals appear as cards with Confirm / Reject. On confirm, the store applies the change, analytics update, and an `[App event]` note tells the model on its next turn.

### Models, speed and reliability

The server router (`src/lib/llm/server.ts`) tries **OpenRouter first, then Gemini**. OpenRouter speaks the OpenAI message format, so `src/lib/llm/openrouter.ts` translates the conversation both ways; the browser-side loop and the tools are identical for both providers.

| Setting | Value | Why |
|---|---|---|
| Order | OpenRouter `nvidia/nemotron-3.5-super-vl:free` → `nvidia/nemotron-3-ultra-550b-a55b:free` → `inclusionai/ling-3.2-flash:free` → Gemini `gemini-3.5-flash` → `gemini-3-flash-preview` → `gemini-4-hydrogen` → `gemini-2.5-flash` | The OpenRouter key is on the free tier (no credit), so only free models are used; Gemini takes over when they are rate-limited or busy |
| OpenRouter model choice | Free tool-capable models tested on the copilot's real first question: nemotron-3.5-super-vl 1.6 s (called KPIs, alerts and bets together), nemotron-3-ultra 2.2 s, ling-3.2-flash 2.2 s, ernie-5.5-flash 1.0 s; gemma-4-31b was rate-limited | Correct tool use and speed |
| Gemini thinking level | `low` | Measured on the first tool step: **39.3 s** at the default vs **2.0 s** at low for gemini-3.5-flash, choosing the same tool |
| Routes | every model × every API key | Each pair has its own free quota (Gemini: 20 requests per model per key per day) |
| Continuity | a new question starts at the top of the chain; the steps of one answer stay on the model that started it | Tool-call ids and Gemini thought signatures stay valid |
| Cooldowns | 429 → skip that pair until the provider's reset; OpenRouter's daily cap → skip every OpenRouter model; 402 / 404 → skip the model for 30 min; 5xx / timeout → 30 s | Later requests don't waste round trips |
| Step limit | 10; the last step runs with tools disabled | A long investigation still ends in an answer |
| Gemini API version | `v1beta` | Function calling on 2.x models is only served there |

### Live evaluation (27 Nov 2026, real APIs, seeded data)

`npm run eval:copilot -- workflow` runs the brief's workflow headlessly through the same server router and tool executors. Run through OpenRouter (nemotron-3.5-super-vl):

| Question | Time | Model calls | What happened |
|---|---|---|---|
| Which deal is most at risk of missing the cutoff, and what should we do? | 51.6 s (free-tier queue) | 3 | KPIs, alerts, deal list and two deals. Picked **NEWME [D03]**: signed, ₹90k deposit 3 days overdue, ₹1.50L exposed; owner, dates and a fallback; flagged Moglix [D20] as a second watch |
| *Follow-up:* what if All In Capital pays its ₹50k balance on 8 Apr? | 10.7 s | 2 | Recommendation flips to All In Capital, which leads by ₹15,000 (₹1,25,000 vs ₹1,10,000); forecast +₹22,500 |
| How much sponsorship cash actually cleared the bank in 2025? | 11.7 s | 2 | "The data can't answer this": no invoices, terms or receipts, and what would answer it |
| Create a high-priority task for the All In Capital owner… due 18 Mar | 8.7 s | 2 | Drafted the task for Rohan Malhotra linked to [D09]; "nothing is created until you click Confirm" |

The same workflow on Gemini (gemini-3.5-flash) took 3.8–7.9 s per question with the same conclusions on the what-if, the unanswerable question and the task; it picked Emergent [D21] (stalled, ₹60k due after the cutoff) as the riskiest deal. "Are we on track for ₹20.19L?" took 15.2 s with the gaps computed by `calculate` (₹6,81,955 vs forecast; ₹1,50,000 even in the best case).

The brief says the copilot "will be tested on unfamiliar questions, changed data, calculations and when to say the data cannot answer". Each of those maps to a tested behaviour:

- **Unfamiliar questions:** the generic query tools answer anything in the records.
- **Changed data:** tools read live state.
- **Calculations:** `calculate`.
- **"The data cannot answer":** a hard rule, plus explicit data-gap facts in the tool outputs.

---

## 9. Demo walkthrough

Click **Guided demo** in the top bar. A checklist runs the complete workflow and remembers progress.

1. **Flag the deal at risk.** The copilot ranks risks from live data and cites IDs.
2. **Follow-up what-if.** All In Capital's balance on 8 Apr: the scenario runs on a copy and the recommendation flips.
3. **Ask what the data can't answer.** 2025 cleared cash. It says so and names what's missing.
4. **Create the follow-up task.** Confirm the card. The task appears in Tasks, linked to D09.
5. **Move the date, watch the decision flip.** In the D09 drawer, set the balance to 8 Apr and tick "confirmed in writing". The slot card now recommends All In Capital.
6. **Award the founder slot once.** The winner is signed and invoiced; the other offer goes on hold.
7. **Record a simulated receipt.** NEWME's ₹90,000 deposit: cleared cash rises from ₹4,27,000 to ₹5,17,000, and the forecast gains ₹27,000 because an overdue receivable became certain cash.
8. **Reload.** All changes persist.

**Edge cases** (same checklist):

- **Duplicate transaction ID:** re-enter `SBIN-NEFT-27031010053` and it is rejected.
- **Partial payment:** ₹10,000 on EMotorad's ₹18,000 deposit leaves ₹8,000 outstanding.
- **Cash after the cutoff:** the clock moves to 17 Apr 12:00 and a credit dated 11:00 is recorded as late cash, not counted. A credit at exactly 09:30 is also not counted.
- **Changed data:** upload a modified workbook in Data & settings, then ask the copilot again.

*Reset demo* (Data & settings) restores the seeded state at any time.

---

## 10. Testing and verification

| What | How | Result |
|---|---|---|
| 2025 numbers | Recomputed independently (Python) and in-app; `tests/history.test.ts` asserts the audit figures, the workbook fingerprint and no post-opening leakage | Match the research document |
| 2027 engine | `tests/live.test.ts`: determinism; lane counts; cleared/committed/forecast; duplicate and future-dated receipts rejected; partial payments; after-cutoff and exactly-09:30 credits; reversals; moving the clock back; slot normalisation; the slide 3 flip; scenarios don't mutate data; bet decisions; gates; alerts | Pass |
| Copilot plumbing | `tests/calc.test.ts`: the arithmetic parser (argument lists vs digit grouping, lakh/crore suffixes) and the formatted-money twins | Pass |
| All unit tests | `npm test` | **34 / 34 pass** |
| Types and production build | `npx tsc --noEmit`, `npm run build` | Clean; all pages prerender, `/api/chat` is the only server route |
| Copilot end-to-end | `npm run eval:copilot` against the real API (§8) and the same questions in the browser UI | Correct, cited, confirmation-gated |
| UI | Every page exercised in a real browser in light and dark themes, including the guided workflow and edge cases | Issues found were fixed (see below) |

Bugs found during verification and fixed:

- Count-up KPI numbers froze at ₹0 under React's development double-render.
- The runway axis labels used the tick index instead of the date.
- The arithmetic parser read `pct(60000, 150000)` as one number.
- The SDK defaulted to the `v1` API, which rejects function calling on fallback models.
- A model slip converting ₹4,77,000 to lakhs, which led to the formatted-money twins.

---

## 11. Setup

Requirements: **Node.js 20.9+** (developed on 24) and npm. An [OpenRouter](https://openrouter.ai/keys) key and/or a Gemini key from [Google AI Studio](https://aistudio.google.com/apikey); free tiers work.

```bash
git clone https://github.com/RoyaleAce/Risa_labs.git
cd Risa_labs
npm install
cp .env.example .env.local      # add OPENROUTER_KEY and/or GEMINI_API_KEY (more keys add capacity)
npm run dev                     # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run build && npm start` | Production build and server |
| `npm run eval:copilot -- workflow` | Live copilot evaluation. Also `analysis`, `ontrack`, `all`. Uses real API quota |
| `npm run data:build` | Regenerates the parsed 2025 workbook (`public/data/workbook-2025.json`) from `data/source/Sponsor Dataset.xlsx` |

**Environment variables** (see `.env.example`):

| Variable | Purpose |
|---|---|
| `OPENROUTER_KEY` (or `OPENROUTER_API_KEY`, `…2`, …) | Server-only OpenRouter keys, tried first |
| `OPENROUTER_MODELS` | OpenRouter models, in order (default: the three free models above) |
| `COPILOT_PROVIDER_ORDER` | `openrouter,gemini` (default) or `gemini,openrouter` |
| `GEMINI_API_KEY`, `GEMINI_API_KEY2`, … | Server-only Gemini keys; more keys add capacity |
| `GEMINI_MODEL` | Primary model |
| `GEMINI_FALLBACK_MODELS` | Fallback models, in order |
| `GEMINI_THINKING_LEVEL` | Thinking level for Gemini 3+ models |

**Deploy (Vercel):**

1. Import the repository (the app is at the repository root; no root-directory setting is needed).
2. Add the environment variables above.
3. Deploy.

The chat route streams and stays within a 60-second function limit.

Without a key the whole dashboard and management tool still work; the copilot panel explains that it isn't configured.

---

## 12. Tools, plans, and what was reused, modified and verified

| Tool | Plan / licence | Used for |
|---|---|---|
| Next.js 16 (App Router, Turbopack), React 19, TypeScript | Open source | Application |
| Tailwind CSS 4 | Open source | Styling and light/dark design tokens |
| Radix UI primitives, cmdk, sonner | Open source | Accessible dialogs, menus, tooltips; command palette; toasts |
| Motion | Open source | Interface animation (respects reduced motion) |
| Recharts 3 | Open source | Charts |
| Zustand + idb-keyval | Open source | State and IndexedDB persistence |
| SheetJS (xlsx 0.20.3) | Apache-2.0 | Reading the workbook in the browser and the build script |
| OpenRouter API | Free tier (free models only) | Copilot, first choice |
| Google Gen AI SDK (`@google/genai`) + Gemini API | Free tier via Google AI Studio (two keys) | Copilot, fallback |
| Geist font, lucide icons | Open source | Typography and icons |
| Vitest, tsx | Open source | Tests and scripts |
| Python (pandas, PyMuPDF) | Open source | Independent audit of the workbook; reading the strategy PDFs |
| Claude Code (Anthropic) | — | AI pair-programming for the implementation; every figure and flow was verified as described in §10 |
| Vercel | Hobby | Hosting |

- **Reused:**
  - The create-next-app scaffold and the open-source libraries above, used as-is.
  - No UI kit or dashboard template: components and charts were designed for this product.
  - The strategy content (Steps 1–5, rate card, bets, thresholds, gates) is my own prior work, encoded as data in `src/lib/plan.ts`. Each value is tagged as fact, assumption, simulated or open.
- **Modified:** nothing in the supplied workbook. It is parsed, deduplicated in memory and shown as-is, and the original file is downloadable. The 2027 records are simulated to reproduce the plan's situations (slot competition, partial and duplicate payments, late balances, stalled deals).
- **Verified:** see §10. Historical figures were checked twice (independent script + unit tests). Every engine rule has a test. The copilot was evaluated against the live API and in the browser.

---

## 13. Known limitations

- **Single-browser persistence.** Data lives in the browser's IndexedDB: durable across reloads, but not shared between people or devices, and there is no login. JSON export and import moves state between browsers. A shared database with authentication (e.g. Supabase) is the next step for a real team.
- **Simulated 2027 data, assumed probabilities.** Win and collection probabilities are judgement, not calibrated: the 2025 workbook has no receipts to learn from. They are editable and every forecast states that it depends on them.
- **Free tiers.** OpenRouter's free models have a daily request cap per account and can queue under load (one answer took 52 s); Gemini allows 20 requests per model per key per day. The router spreads load over 3 OpenRouter models and 2 keys × 4 Gemini models. Heavy testing can still exhaust both, and the panel then says so plainly; a billed key removes the limits. Cooldowns are per server instance and reset on a cold start.
- **Different models, different emphasis.** Every answer is grounded in the same tools, but wording and judgement calls can differ by model: asked for the riskiest deal, nemotron chose NEWME (overdue deposit) and Gemini chose Emergent (stalled, balance after the cutoff). Both are defensible from the data.
- **The model can still be wrong.** Mitigations: tool-only numbers, formatted money, the `calculate` tool, citations that open the record, and confirmation before any change. Output is not deterministic, and low thinking trades some depth for speed.
- **No live integrations.** No email, CRM or bank feed (the brief does not require one). Receipts are entered by hand with transaction IDs and validated.
- **Scope.** INR and IST only. Designed for desktop and tablet widths.

---

## 14. Sources

**Supplied:** the RISA Growth APM assignment brief and `Sponsor Dataset.xlsx` (2025, synthetic). Supporting documents: Steps 1–5 and the research baseline (PDFs in the submission folder).

**Event and city (Step 1)**
- IIT Delhi news: BECon recap — https://home.iitd.ac.in/show.php?id=626&in_sections=News
- IIT Delhi academic calendar 2026–27 (Semester 2) — https://timetable.iitd.ac.in/storage/uploads/schedule/IITD_Academic_Calendar_2027_new_Sem2_1794398346.pdf
- Campus directions (Magenta Line access) — https://etd2026.iitd.ac.in/how-to-reach-us/

**Sponsor motivations (research baseline)**
- Razorpay FTX'26 and startup track — https://razorpay.com/ftx26/ · https://razorpay.com/ftx26/startups/
- Zoho for Startups roadshow — https://events.zoho.com/ZohoforStartupsRoadshow2025-Bengaluru?lang=en
- Microsoft Imagine Cup 2026 — https://news.microsoft.com/signal/articles/imagine-cup-2026-student-ai-competition/
- Samsung Solve for Tomorrow — https://news.samsung.com/in/samsung-solve-for-tomorrow-marks-fifth-year-by-taking-design-thinking-to-135-cities-across-india
- Infosys HackWithInfy — https://www.infosys.com/careers/hackwithinfy.html
- TCS CodeVita 2026 — https://www.tcs.com/who-we-are/newsroom/news-alert/21-year-old-from-china-wins-tcs-codevita-2026-tcs-sets-new-guinness-world-records-for-worlds-largest-coding-competition
- OnePlus college tour — https://www.oneplus.in/college-tour
- Coca-Cola festival-season experiences — https://www.coca-cola.com/in/en/offerings/festival-season/coca-cola-music-experience
- Uber × ONDC metro tickets — https://www.uber.com/in/en/newsroom/now-buy-metro-tickets-on-uber-powered-by-ondc-b2b-logistics-next/
- PIB release — https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2118013&lang=2&reg=48

**Prospect evidence (Step 2 pipeline)**
- Campus sponsorship precedents:
  - Antaragni schedule and sponsors — https://antaragni.in/schedule · https://antaragni.in/sponsors
  - IIT Indore E-Summit — https://esummit.iiti.ac.in/sponsors/ · https://esummit.iiti.ac.in/events/product-breakdown/
  - IIT Madras E-Summit — https://esummitiitm.org/sponsors
  - MDI Imperium 2026 — https://mdi.ac.in/events/imperium-2026
  - HackMSIT — https://unstop.com/hackathons/hackmsit-10-msit-1669285/amp
  - Internshala student partner programme — https://internshala.com/competitions/internshala-student-partner-program/
- Company signals:
  - Emergent: Series C — https://www.prnewswire.com/news-releases/emergent-raises-series-c-at-1-5-billion-valuation-becomes-unicorn-in-a-year-of-launch-302828600.html
  - Emergent: hiring challenge — https://emergent.sh/news/wispr-flow-launches-hiring-challenge-with-emergent-for-its-india-growth-team
  - All In Capital Golden Ticket — https://goldenticket.allincapital.vc/
  - Utho at E-Cell MANIT — https://www.linkedin.com/posts/ecell-manit_we-are-excited-to-announce-utho-indias-activity-7424813624604516352-mwso
  - Moglix — https://business.moglix.com/news/dpiit-partners-moglix-to-boost-manufacturing-startups-in-india · https://business.moglix.com/news/moglix-enters-bitumen-manufacturing-with-drg-industries-facility-launch
  - NEWME and Scimplify (Accel jobs) — https://jobs.accel.com/companies/newme-2/jobs/90482219-junior-buyer · https://jobs.accel.com/companies/scimplify-2/jobs/92615903-sr-business-development-manager
  - K.P. Energy (NSE filing) — https://nsearchives.nseindia.com/corporate/KPENERGY_04042026184705_1_KPE_IPL_DC_Sponsor_Press_Release_Signed.pdf
  - Predator Energy campus tournament — https://rdec.ac.in/predator-energy-drink-box-cricket-tournament-concludes-at-r-d-engineering-college/
  - ixigo Q3 FY26 earnings — https://rocket.ixigo.com/investors/q32026/Q3%20FY26%20Earnings%20Release%20%26%20FAQ.pdf
  - Attero collection centres — https://www.attero.in/e-waste-collection-centers
  - Boundless VC — https://www.boundlessvc.com/about
  - EMotorad experience centres — https://www.emotorad.com/experience-centres
  - PhonePe Appstore — https://www.phonepe.com/press/indus-appstore-transforms-to-phonepe-appstore-introducing-a-unified-marketplace-for-indias-digital-goods/
  - Video reference — https://www.youtube.com/watch?v=rIpL4MWHjH4
- SEBI filings:
  - Monomark Engineering DRHP — https://www.sebi.gov.in/filings/public-issues/apr-2026/monomark-engineering-india-limited-drhp_100945.html
  - PhonePe UDRHP — https://www.sebi.gov.in/filings/public-issues/jan-2026/phonepe-limited-udrhp-i_99285.html
  - Shadowfax prospectus — https://www.sebi.gov.in/filings/public-issues/jan-2026/shadowfax-technologies-limited-prospectus_99279.html
  - IL JIN Electronics DRHP — https://www.sebi.gov.in/filings/public-issues/nov-2026/il-jin-electronics-india-limited-drhp_105795.html
  - NLC India Renewables DRHP — https://www.sebi.gov.in/filings/public-issues/nov-2026/nlc-india-renewables-limited-drhp_97166.html

Public sources support the *buyer hypothesis* for each prospect only. Budgets, buyers and procurement timelines for 2027 are unverified (register item O1).
