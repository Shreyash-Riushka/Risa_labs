/**
 * Shows what the configured OpenRouter key allows (credits, free tier, rate limit) and which
 * models support tool calling. Never prints the key.
 *
 *   npx tsx scripts/openrouter-probe.ts [--models] [--try=model1,model2]
 */
import { existsSync, readFileSync } from "node:fs";
import { SYSTEM_PROMPT, openAiTools } from "../src/lib/copilot/spec";

const env: Record<string, string> = {};
for (const file of [".env", ".env.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?([^"'\r\n]*)["']?\s*$/);
    if (m) env[m[1]] = m[2];
  }
}
const key = env.OPENROUTER_API_KEY || env.OPENROUTER_KEY;
if (!key) throw new Error("No OPENROUTER_API_KEY / OPENROUTER_KEY in .env or .env.local");
const H = { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "CampusFest Growth Center" };

type Model = { id: string; supported_parameters?: string[]; pricing?: { prompt?: string; completion?: string }; context_length?: number };

async function main() {
  const info = await (await fetch("https://openrouter.ai/api/v1/key", { headers: H })).json();
  const d = info?.data ?? info;
  console.log("key:", JSON.stringify({ label: d?.label ? "(set)" : undefined, limit: d?.limit, limit_remaining: d?.limit_remaining, usage: d?.usage, is_free_tier: d?.is_free_tier, rate_limit: d?.rate_limit }));
  try {
    const cr = await (await fetch("https://openrouter.ai/api/v1/credits", { headers: H })).json();
    console.log("credits:", JSON.stringify(cr?.data ?? cr));
  } catch {
    /* optional endpoint */
  }

  if (process.argv.includes("--models")) {
    const all = ((await (await fetch("https://openrouter.ai/api/v1/models")).json()).data ?? []) as Model[];
    const tools = all.filter((m) => m.supported_parameters?.includes("tools"));
    const free = tools.filter((m) => m.id.endsWith(":free") || (m.pricing?.prompt === "0" && m.pricing?.completion === "0"));
    console.log(`models: ${all.length}, with tools: ${tools.length}, free with tools: ${free.length}`);
    for (const m of free) console.log("  free:", m.id, `ctx ${m.context_length}`);
    const pick = tools.filter((m) => /(gemini|gpt|claude|deepseek|qwen|llama|grok|mistral|glm|kimi)/i.test(m.id)).slice(0, 80);
    for (const m of pick) console.log("  paid:", m.id, `$${Number(m.pricing?.prompt ?? 0) * 1e6}/M in, $${Number(m.pricing?.completion ?? 0) * 1e6}/M out`);
  }

  const tryArg = process.argv.find((a) => a.startsWith("--try="));
  if (tryArg) {
    for (const model of tryArg.slice(6).split(",")) {
      const t0 = Date.now();
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: H,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: "[Context] Simulated now: Mon 15 Mar 2027, 18:00 IST. Page: /.\n\nAre we on track for the stretch target? Show the gap." },
          ],
          tools: openAiTools(),
          tool_choice: "auto",
          max_tokens: 1200,
        }),
      });
      const j = await res.json();
      const msg = j?.choices?.[0]?.message;
      const calls = (msg?.tool_calls ?? []).map((c: { function: { name: string } }) => c.function.name);
      console.log(`${model.padEnd(44)} HTTP ${res.status} ${Date.now() - t0} ms  ${res.ok ? `calls: ${calls.join(", ") || "(text: " + String(msg?.content ?? "").slice(0, 60) + ")"}` : String(j?.error?.message ?? JSON.stringify(j)).slice(0, 160)}`);
    }
  }
}
main();
