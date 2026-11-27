/**
 * Measures Gemini latency (time to first chunk, total) and first-step tool choice per model and
 * thinking setting, using the copilot's real system prompt and tool declarations. No secrets printed.
 *
 *   npx tsx scripts/latency-probe.ts --key=GEMINI_API_KEY2 --levels=default,low gemini-3.5-flash
 *   (--levels accepts default | minimal | low | medium | high | <thinking budget tokens>)
 */
import { readFileSync } from "node:fs";
import { FunctionCallingConfigMode, GoogleGenAI, type ThinkingConfig, ThinkingLevel } from "@google/genai";
import { SYSTEM_PROMPT, geminiFunctionDeclarations } from "../src/lib/copilot/spec";

const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?([^"'\r\n]*)["']?\s*$/);
  if (m) env[m[1]] = m[2];
}
const flag = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const keyName = flag("key") ?? "GEMINI_API_KEY";
const ai = new GoogleGenAI({ apiKey: env[keyName], apiVersion: "v1beta", httpOptions: { retryOptions: { attempts: 1 } } });
const prompt = "[Context] Simulated now: Mon 15 Mar 2027, 18:00 IST. Page: /.\n\nAre we on track for the stretch target? Show the gap.";

async function probe(model: string, label: string, thinkingConfig?: ThinkingConfig) {
  const t0 = Date.now();
  let first = 0;
  const calls: string[] = [];
  try {
    const stream = await ai.models.generateContentStream({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        tools: [{ functionDeclarations: geminiFunctionDeclarations() }],
        toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.VALIDATED } },
        ...(thinkingConfig ? { thinkingConfig } : {}),
        httpOptions: { timeout: 60_000 },
      },
    });
    for await (const chunk of stream) {
      if (!first) first = Date.now() - t0;
      for (const p of chunk.candidates?.[0]?.content?.parts ?? []) if (p.functionCall) calls.push(p.functionCall.name ?? "?");
    }
    console.log(`${keyName.padEnd(16)} ${model.padEnd(24)} ${label.padEnd(14)} first ${String(first).padStart(6)} ms  total ${String(Date.now() - t0).padStart(6)} ms  calls: ${calls.join(", ") || "(text, no tool)"}`);
  } catch (e) {
    const msg = String((e as Error).message);
    const code = msg.match(/\\?"code\\?":\s*(\d{3})/)?.[1] ?? "";
    console.log(`${keyName.padEnd(16)} ${model.padEnd(24)} ${label.padEnd(14)} ERROR ${code} after ${Date.now() - t0} ms`);
  }
}

async function main() {
  const models = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const levels = (flag("levels") ?? "default,low").split(",");
  for (const m of models) {
    for (const l of levels) {
      if (l === "default") await probe(m, "default");
      else if (/^\d+$/.test(l)) await probe(m, `budget ${l}`, { thinkingBudget: Number(l) });
      else await probe(m, `level ${l}`, { thinkingLevel: l.toUpperCase() as ThinkingLevel });
    }
  }
}
main();
