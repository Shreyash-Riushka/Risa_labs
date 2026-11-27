/**
 * Checks every configured Gemini key against a list of models with one tiny request each.
 * On failure prints only the status, quota names/limits and retry delay — never key values.
 *
 *   npx tsx scripts/quota-probe.ts --list                 # model ids visible to each key
 *   npx tsx scripts/quota-probe.ts gemini-3.5-flash ...   # probe models on every key
 */
import { readFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";

const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?([^"'\r\n]*)["']?\s*$/);
  if (m) env[m[1]] = m[2];
}
const keys = Object.entries(env)
  .filter(([k, v]) => /^GEMINI_API_KEY_?\d*$/.test(k) && v)
  .map(([k, v]) => ({ name: k, client: new GoogleGenAI({ apiKey: v, apiVersion: "v1beta", httpOptions: { retryOptions: { attempts: 1 } } }) }));

type Detail = { violations?: { quotaId?: string; quotaValue?: string }[]; retryDelay?: string };

function parse(msg: string): { code?: number; status?: string; details: Detail[]; message?: string } {
  let cur: unknown = msg;
  for (let i = 0; i < 4 && typeof cur === "string"; i++) {
    try {
      const j = JSON.parse(cur) as { error?: { message?: unknown; code?: number; status?: string; details?: Detail[] } };
      if (j?.error?.code) {
        const inner = typeof j.error.message === "string" ? j.error.message : "";
        try {
          const k = JSON.parse(inner) as { error?: { code?: number; status?: string; details?: Detail[]; message?: string } };
          if (k?.error?.code) return { code: k.error.code, status: k.error.status, details: k.error.details ?? [], message: k.error.message };
        } catch {
          /* not nested */
        }
        return { code: j.error.code, status: j.error.status, details: j.error.details ?? [], message: inner };
      }
      cur = j?.error?.message ?? j;
    } catch {
      break;
    }
  }
  return { details: [], message: msg };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--list") {
    for (const k of keys) {
      const names: string[] = [];
      const pager = await k.client.models.list({ config: { pageSize: 200 } });
      for await (const m of pager) names.push(`${(m.name ?? "").replace("models/", "")}${m.supportedActions?.includes("generateContent") ? "" : " (no generateContent)"}`);
      const interesting = names.filter((n) => /gemini|hydrogen/i.test(n) && !/embedding|tts|image|audio|live|veo|imagen/i.test(n));
      console.log(`${k.name}: ${names.length} models; chat-capable gemini/hydrogen:\n  ${interesting.join("\n  ")}`);
    }
    return;
  }
  for (const model of args) {
    for (const k of keys) {
      const t0 = Date.now();
      try {
        const r = await k.client.models.generateContent({ model, contents: "Reply with the single word OK.", config: { httpOptions: { timeout: 30_000 } } });
        console.log(`${model.padEnd(26)} ${k.name.padEnd(16)} OK  ${String(Date.now() - t0).padStart(6)} ms  "${(r.text ?? "").trim().slice(0, 10)}"`);
      } catch (e) {
        const p = parse(String((e as Error).message));
        const v = p.details.flatMap((d) => d.violations ?? []);
        const retry = p.details.find((d) => d.retryDelay)?.retryDelay;
        console.log(`${model.padEnd(26)} ${k.name.padEnd(16)} ERR ${p.code ?? ""} ${p.status ?? ""} ${v.map((x) => `${x.quotaId}=${x.quotaValue}`).join(" ; ") || (p.message ?? "").slice(0, 90)}${retry ? ` | retry ${retry}` : ""}`);
      }
    }
  }
}
main();
