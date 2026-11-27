import "server-only";
/**
 * OpenRouter adapter. The copilot keeps one conversation format (Gemini-style contents with
 * functionCall / functionResponse parts); this module translates it to OpenAI-style chat
 * messages, streams the completion, and translates the reply back, so the browser-side agent
 * loop and tool executors don't care which provider answered.
 */
import { SYSTEM_PROMPT, openAiTools } from "../copilot/spec";
import type { GeminiContent, GeminiPart } from "../copilot/types";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

/** HTTP-level failure from OpenRouter, with the status used for failover decisions. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** Gemini-style contents → OpenAI chat messages (system prompt first). */
export function toOpenAiMessages(contents: GeminiContent[]): Message[] {
  const out: Message[] = [{ role: "system", content: SYSTEM_PROMPT }];
  // Calls from the latest assistant turn, so responses without an id can be paired by position.
  let lastCalls: { id: string; name: string }[] = [];
  contents.forEach((turn, ti) => {
    if (turn.role === "model") {
      const text = turn.parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
      lastCalls = [];
      const toolCalls: ToolCall[] = turn.parts
        .filter((p) => p.functionCall)
        .map((p, i) => {
          const fc = p.functionCall!;
          const id = fc.id || `call_${ti}_${i}`;
          lastCalls.push({ id, name: fc.name ?? "" });
          return { id, type: "function", function: { name: fc.name ?? "", arguments: JSON.stringify(fc.args ?? {}) } };
        });
      out.push(toolCalls.length ? { role: "assistant", content: text || null, tool_calls: toolCalls } : { role: "assistant", content: text });
      return;
    }
    const responses = turn.parts.filter((p) => p.functionResponse);
    responses.forEach((p, i) => {
      const fr = p.functionResponse!;
      const id = fr.id || lastCalls[i]?.id || lastCalls.find((c) => c.name === fr.name)?.id || `call_${ti}_${i}`;
      out.push({ role: "tool", tool_call_id: id, content: JSON.stringify(fr.response ?? {}) });
    });
    const text = turn.parts.filter((p) => typeof p.text === "string" && p.text).map((p) => p.text).join("\n");
    if (text) out.push({ role: "user", content: text });
  });
  return out;
}

export interface OpenRouterRequest {
  apiKey: string;
  model: string;
  contents: GeminiContent[];
  /** Last agent step: tools are switched off so the model answers with what it has. */
  final: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Reasoning effort hint (ignored by models that don't reason). */
  reasoning?: string | null;
  onText: (delta: string) => void;
}

export interface OpenRouterResult {
  parts: GeminiPart[];
  finishReason?: string;
  usage?: Record<string, unknown>;
}

function retryAfter(res: Response): number | undefined {
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > Date.now()) return reset - Date.now();
  const ra = Number(res.headers.get("retry-after"));
  return Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined;
}

export async function streamOpenRouter(req: OpenRouterRequest): Promise<OpenRouterResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), req.timeoutMs);
  const relay = () => ctrl.abort(req.signal?.reason);
  req.signal?.addEventListener("abort", relay);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${req.apiKey}`, "Content-Type": "application/json", "X-Title": "CampusFest Growth Center" },
      body: JSON.stringify({
        model: req.model,
        messages: toOpenAiMessages(req.contents),
        tools: openAiTools(),
        tool_choice: req.final ? "none" : "auto",
        stream: true,
        temperature: 0.2,
        max_tokens: 4096,
        ...(req.reasoning ? { reasoning: { effort: req.reasoning } } : {}),
      }),
    });
    if (!res.ok || !res.body) {
      let message = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        message = j?.error?.metadata?.raw ? `${j.error.message}: ${String(j.error.metadata.raw).slice(0, 200)}` : (j?.error?.message ?? message);
      } catch {
        /* not JSON */
      }
      throw new HttpError(res.status, message, retryAfter(res));
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let text = "";
    let finishReason: string | undefined;
    let usage: Record<string, unknown> | undefined;
    const calls = new Map<number, { id?: string; name: string; args: string }>();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        // SSE comments (": OPENROUTER PROCESSING") keep the connection alive; skip them.
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let chunk: {
          error?: { code?: number | string; message?: string };
          usage?: Record<string, unknown>;
          choices?: { finish_reason?: string | null; delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
        };
        try {
          chunk = JSON.parse(data);
        } catch {
          continue;
        }
        if (chunk.error) throw new HttpError(Number(chunk.error.code) || 502, chunk.error.message ?? "OpenRouter stream error");
        const choice = chunk.choices?.[0];
        const delta = choice?.delta;
        if (delta?.content) {
          text += delta.content;
          req.onText(delta.content);
        }
        for (const tc of delta?.tool_calls ?? []) {
          const i = tc.index ?? 0;
          const cur = calls.get(i) ?? { name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name && !cur.name) cur.name = tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          calls.set(i, cur);
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (chunk.usage) usage = chunk.usage;
      }
    }

    const parts: GeminiPart[] = [];
    if (text) parts.push({ text });
    for (const [i, c] of [...calls.entries()].sort(([a], [b]) => a - b)) {
      if (!c.name) continue;
      let args: Record<string, unknown> = {};
      try {
        args = c.args.trim() ? JSON.parse(c.args) : {};
      } catch {
        // Let the tool validator report it, so the model can correct its own arguments.
        args = { _unparsed_arguments: c.args.slice(0, 2000) };
      }
      parts.push({ functionCall: { id: c.id ?? `call_${Date.now().toString(36)}_${i}`, name: c.name, args } });
    }
    if (!parts.length) throw new HttpError(502, "The model returned an empty response.");
    return { parts, finishReason: finishReason === "tool_calls" ? "STOP" : finishReason === "length" ? "MAX_TOKENS" : "STOP", usage };
  } finally {
    clearTimeout(timer);
    req.signal?.removeEventListener("abort", relay);
  }
}
