/**
 * Headless copilot evaluation against the real providers (OpenRouter first, then Gemini), using
 * the same server router and the same tool executors the browser uses (over the seed data +
 * original 2025 workbook).
 *
 *   npx tsx --conditions=react-server scripts/copilot-eval.ts [workflow|analysis|ontrack|all]
 *
 * Reads keys and model settings from .env.local and .env (as Next.js does). Prints each answer
 * with its tool trace and the route (provider:model#key-slot) per step. Never prints key values.
 */
import { existsSync, readFileSync } from "node:fs";
import { buildSeed } from "../src/lib/seed/seed";
import { executeTool } from "../src/lib/copilot/tools";
import { streamChat } from "../src/lib/llm/server";
import type { GeminiContent, GeminiPart, StreamEvent } from "../src/lib/copilot/types";
import type { HistoryDataset } from "../src/lib/types";
import { fmtLong } from "../src/lib/time";

// Same precedence as Next.js: .env.local overrides .env.
for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?([^"'\r\n]*)["']?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const MAX_STEPS = 10;
const db = buildSeed();
const history = JSON.parse(readFileSync("public/data/workbook-2025.json", "utf8")) as HistoryDataset;

type Done = Extract<StreamEvent, { t: "done" }>;

async function turn(contents: GeminiContent[], text: string, state: { route: string | null }) {
  contents.push({ role: "user", parts: [{ text: `[Context] Simulated now: ${fmtLong(db.settings.now)}. Page: /.\n\n${text}` }] });
  const trace: string[] = [];
  const routes: string[] = [];
  const t0 = Date.now();
  for (let step = 1; step <= MAX_STEPS; step++) {
    let done: Done | null = null;
    let err: string | null = null;
    await streamChat(
      contents,
      state.route,
      (ev) => {
        if (ev.t === "done") done = ev;
        if (ev.t === "error") err = `${ev.code}: ${ev.message}`;
        if (ev.t === "status") trace.push(`(${ev.d})`);
      },
      { final: step === MAX_STEPS },
    );
    if (err) return { answer: `ERROR ${err}`, trace, routes, ms: Date.now() - t0 };
    const d = done as unknown as Done;
    state.route = d.route ?? null;
    routes.push(d.route ?? d.model);
    contents.push({ role: "model", parts: d.content.parts?.length ? d.content.parts : [{ text: "" }], route: d.route });
    const calls = d.content.parts.filter((p: GeminiPart) => p.functionCall);
    if (!calls.length) {
      const answer = d.content.parts.filter((p: GeminiPart) => p.text && !p.thought).map((p: GeminiPart) => p.text).join("");
      return { answer, trace, routes, ms: Date.now() - t0 };
    }
    const responses: GeminiPart[] = [];
    for (const p of calls) {
      const fc = p.functionCall!;
      const out = executeTool(fc.name ?? "", fc.args ?? {}, { db, history });
      trace.push(`${fc.name}(${JSON.stringify(fc.args ?? {}).slice(0, 140)}) → ${out.ok ? "ok" : "ERR"} ${out.summary.slice(0, 80)}${out.action ? " [ACTION PROPOSED]" : ""}`);
      responses.push({ functionResponse: { id: fc.id, name: fc.name, response: out.ok ? { result: out.result } : { error: out.result.error ?? out.result } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { answer: "ERROR: too many steps", trace, routes, ms: Date.now() - t0 };
}

const SUITES: Record<string, string[][]> = {
  workflow: [
    [
      "Which deal is most at risk of missing the cutoff, and what should we do?",
      "What happens if All In Capital pays its ₹50k balance on 8 Apr instead of 20 Apr? Does the founder-slot recommendation change?",
      "How much sponsorship cash actually cleared the bank in 2025?",
      "OK — create a high-priority task for the All In Capital owner to get the ₹50k balance moved to 8 Apr in writing, due 18 Mar.",
    ],
  ],
  ontrack: [["Are we on track for ₹20.19L? Show the gap and what closes it."]],
  analysis: [
    ["What's our gap to the stretch target, and which three moves would close the most of it before the cutoff?"],
    ["Which 2025 channels converted cash proposals best, and what does that imply for 2027?"],
    ["What is the average and median signed deal value by lane (campaign) right now?"],
    ["What is Utho's customer satisfaction score with our past events?"],
  ],
};

async function main() {
  const which = process.argv[2] ?? "workflow";
  const suites = which === "all" ? Object.keys(SUITES) : [which];
  for (const s of suites) {
    for (const convo of SUITES[s]) {
      const contents: GeminiContent[] = [];
      const state = { route: null as string | null };
      console.log(`\n==================== ${s.toUpperCase()} ====================`);
      for (const q of convo) {
        const r = await turn(contents, q, state);
        console.log(`\n### Q: ${q}\n[${r.ms} ms · ${r.routes.length} model call(s) · ${[...new Set(r.routes)].join(" → ")}]`);
        for (const t of r.trace) console.log(`   · ${t}`);
        console.log(`\n${r.answer}\n`);
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
