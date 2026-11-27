import "server-only";
/**
 * Server-side Gemini proxy. Holds the API keys, applies the frozen system prompt and tool
 * declarations, streams text deltas to the browser and returns the verbatim model turn
 * (with thought signatures) so the browser can run tools and continue the loop.
 *
 * Capacity and resilience: every (model, key) pair is a "route" with its own quota. A request
 * tries the conversation's current route first, then the rest of the chain. Routes that hit a
 * quota (429) or overload (503) are cooled down so later requests skip them without a round trip.
 */
import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { SYSTEM_PROMPT, geminiFunctionDeclarations } from "../copilot/spec";
import type { GeminiContent, GeminiPart, StreamEvent } from "../copilot/types";

/** Function calling on the 2.x models is only served by v1beta; the SDK's default is v1. */
const API_VERSION = "v1beta";
/** Whole-request budget (the route allows 60 s), the cap for one attempt, and the floor for starting one. */
const BUDGET_MS = 56_000;
const ATTEMPT_MS = 40_000;
const MIN_ATTEMPT_MS = 6_000;
const MAX_ATTEMPTS = 8;
/** How long to skip a model after an overload or timeout, and a key/model pair after a 429 without a hint. */
const OVERLOAD_COOLDOWN_MS = 30_000;
const QUOTA_COOLDOWN_MS = 60_000;

const DEFAULT_FALLBACKS = "gemini-3-flash-preview,gemini-4-hydrogen,gemini-2.5-flash";

export function primaryModel(): string {
  return (process.env.GEMINI_MODEL || "gemini-3.5-flash").trim();
}

export function fallbackModels(): string[] {
  return (process.env.GEMINI_FALLBACK_MODELS ?? DEFAULT_FALLBACKS)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");

/** Keys from GEMINI_API_KEYS (comma-separated), GEMINI_API_KEY, then GEMINI_API_KEY2, GEMINI_API_KEY_3, … */
function apiKeys(): string[] {
  const numbered = Object.keys(process.env)
    .map((name) => ({ name, n: name.match(/^GEMINI_API_KEY_?(\d+)$/)?.[1] }))
    .filter((x): x is { name: string; n: string } => !!x.n)
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map((x) => process.env[x.name]);
  const all = [...(process.env.GEMINI_API_KEYS ?? "").split(","), process.env.GEMINI_API_KEY, ...numbered].map(clean).filter(Boolean);
  return [...new Set(all)];
}

export function isConfigured(): boolean {
  return apiKeys().length > 0;
}

interface Route {
  /** "model#n" — n is the 1-based key slot, never the key itself. */
  id: string;
  model: string;
  key: number;
}

function allRoutes(): Route[] {
  const keys = apiKeys();
  const models = [...new Set([primaryModel(), ...fallbackModels()])];
  return models.flatMap((model) => keys.map((_, key) => ({ id: `${model}#${key + 1}`, model, key })));
}

/** Cooldowns persist across requests on a warm server: "model#n" for one key, "model#*" for every key. */
const cooling = new Map<string, number>();
const coolUntil = (r: Route) => Math.max(cooling.get(r.id) ?? 0, cooling.get(`${r.model}#*`) ?? 0);

/** Current route first, then the chain; routes on cooldown go last, soonest-available first. */
function planAttempts(pinned: string | null | undefined): Route[] {
  const all = allRoutes();
  const now = Date.now();
  // Pins are route ids; conversations saved before key rotation pinned a bare model name.
  const pin = all.find((r) => r.id === pinned) ?? all.find((r) => r.model === pinned);
  const ordered = pin ? [pin, ...all.filter((r) => r !== pin)] : all;
  const ready = ordered.filter((r) => coolUntil(r) <= now);
  const waiting = ordered.filter((r) => coolUntil(r) > now).sort((a, b) => coolUntil(a) - coolUntil(b));
  return [...ready, ...waiting].slice(0, MAX_ATTEMPTS);
}

const clients = new Map<string, GoogleGenAI>();
function client(keyIndex: number): GoogleGenAI {
  const apiKey = apiKeys()[keyIndex];
  let c = clients.get(apiKey);
  if (!c) {
    c = new GoogleGenAI({ apiKey, apiVersion: API_VERSION, httpOptions: { retryOptions: { attempts: 1 } } });
    clients.set(apiKey, c);
  }
  return c;
}

const LEVELS: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

/**
 * The tools do the heavy computation, so the model mostly plans tool calls and writes up the
 * results. Measured on the copilot's first step: gemini-3.5-flash took 39 s at its default
 * thinking and 2 s at "low", choosing the same tool. Gemini 3+ takes a level; 2.5 keeps its
 * default dynamic budget (a fixed 1024-token budget made it answer without calling tools).
 */
function thinkingFor(model: string): ThinkingConfig | undefined {
  if (/^gemini-2\.5/.test(model)) {
    const budget = process.env.GEMINI_THINKING_BUDGET;
    return budget ? { thinkingBudget: Number(budget) } : undefined;
  }
  if (/^gemini-[3-9]/.test(model)) return { thinkingLevel: LEVELS[(process.env.GEMINI_THINKING_LEVEL ?? "low").toLowerCase()] ?? ThinkingLevel.LOW };
  return undefined;
}

const SKIP_SIGNATURE = "skip_thought_signature_validator";

/**
 * Strip the client-side route tag and keep thought signatures only on turns produced by the same
 * route. Signatures from another model or key are replaced with the documented skip value.
 */
function prepareContents(contents: GeminiContent[], route: Route): GeminiContent[] {
  return contents.map(({ route: producedBy, ...turn }) => {
    if (turn.role !== "model" || producedBy === route.id) return turn;
    return {
      ...turn,
      parts: turn.parts.map(({ thoughtSignature, ...rest }) => {
        void thoughtSignature;
        return rest.functionCall ? { ...rest, thoughtSignature: SKIP_SIGNATURE } : rest;
      }),
    };
  });
}

interface Failure {
  code: string;
  message: string;
  retryable: boolean;
}

function classify(e: unknown): Failure {
  if (e instanceof ApiError) {
    const s = e.status;
    if (s === 429) return { code: "rate_limited", message: "Gemini rate limit reached. Wait a moment and try again.", retryable: true };
    if (s === 503 || s === 502 || s === 500 || s === 504) return { code: "unavailable", message: "Gemini is temporarily overloaded. Try again in a moment.", retryable: true };
    if (s === 401 || s === 403) return { code: "auth", message: "A Gemini API key was rejected. Check the GEMINI_API_KEY values on the server.", retryable: true };
    if (s === 404) return { code: "model_not_found", message: `Gemini model not available: ${shortMsg(e.message)}`, retryable: true };
    if (s === 400) return { code: "bad_request", message: `Gemini rejected the request: ${shortMsg(e.message)}`, retryable: false };
    return { code: String(s), message: shortMsg(e.message), retryable: false };
  }
  const msg = (e as Error)?.message ?? String(e);
  if (/abort|timeout|timed out/i.test(msg)) return { code: "timeout", message: "Gemini took too long to respond.", retryable: true };
  return { code: "network", message: shortMsg(msg), retryable: true };
}

/** The API's suggested wait ("retryDelay": "83866s") from a 429 payload, if present. */
function retryDelayMs(e: unknown): number | null {
  const m = String((e as Error)?.message ?? "").match(/retryDelay\\*"\s*:\s*\\*"(\d+(?:\.\d+)?)s/);
  return m ? Math.ceil(Number(m[1]) * 1000) : null;
}

function shortMsg(m: string) {
  try {
    const j = JSON.parse(m);
    const inner = j?.error?.message;
    if (typeof inner === "string") {
      try {
        return JSON.parse(inner)?.error?.message ?? inner;
      } catch {
        return inner;
      }
    }
  } catch {
    /* not JSON */
  }
  return m.slice(0, 300);
}

const WHY: Record<string, string> = { rate_limited: "hit its quota", timeout: "timed out", unavailable: "is overloaded", model_not_found: "is unavailable", auth: "was refused" };

export interface StreamOptions {
  /** Last step of the agent loop: tools are disabled so the model must answer with what it has. */
  final?: boolean;
  signal?: AbortSignal;
}

export async function streamChat(contents: GeminiContent[], pinned: string | null | undefined, write: (ev: StreamEvent) => void, opts: StreamOptions = {}): Promise<void> {
  const { final = false, signal } = opts;
  const attempts = planAttempts(pinned);
  if (!attempts.length) {
    write({ t: "error", code: "not_configured", message: "GEMINI_API_KEY is not set on the server.", retryable: false });
    return;
  }
  const deadline = Date.now() + BUDGET_MS;
  let validated = true;
  let thinking = true;
  let last: { route: Route; failure: Failure } | null = null;
  let tried = 0;
  let quotaHits = 0;

  for (let i = 0; i < attempts.length; i++) {
    const route = attempts[i];
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS || signal?.aborted) break;
    if (last && last.route.model !== route.model) write({ t: "status", d: `${last.route.model} ${WHY[last.failure.code] ?? "failed"} — using ${route.model}` });

    const thinkingConfig = thinking ? thinkingFor(route.model) : undefined;
    const mode = final ? FunctionCallingConfigMode.NONE : validated ? FunctionCallingConfigMode.VALIDATED : FunctionCallingConfigMode.AUTO;
    let emitted = false;
    tried++;
    try {
      const stream = await client(route.key).models.generateContentStream({
        model: route.model,
        contents: prepareContents(contents, route),
        config: {
          systemInstruction: SYSTEM_PROMPT,
          tools: [{ functionDeclarations: geminiFunctionDeclarations() }],
          toolConfig: { functionCallingConfig: { mode } },
          ...(thinkingConfig ? { thinkingConfig } : {}),
          maxOutputTokens: 8192,
          abortSignal: signal,
          httpOptions: { timeout: Math.min(ATTEMPT_MS, remaining) },
        },
      });
      const parts: GeminiPart[] = [];
      let finishReason: string | undefined;
      let usage: Record<string, unknown> | undefined;
      for await (const chunk of stream) {
        const cand = chunk.candidates?.[0];
        for (const p of (cand?.content?.parts ?? []) as GeminiPart[]) {
          parts.push(p);
          if (typeof p.text === "string" && p.text && !p.thought) {
            emitted = true;
            write({ t: "text", d: p.text });
          }
        }
        if (cand?.finishReason) finishReason = String(cand.finishReason);
        if (chunk.usageMetadata) usage = chunk.usageMetadata as unknown as Record<string, unknown>;
      }
      write({ t: "done", content: { role: "model", parts }, finishReason, model: route.model, route: route.id, usage });
      return;
    } catch (e) {
      const f = classify(e);
      if (signal?.aborted) {
        write({ t: "error", code: "aborted", message: "Stopped.", retryable: true });
        return;
      }
      // Older models may not support VALIDATED function calling: retry the same route with AUTO.
      if (f.code === "bad_request" && validated && !final && /function_calling_config|mode/i.test(f.message)) {
        validated = false;
        i--;
        continue;
      }
      // A model that rejects the thinking setting: retry the same route with its defaults.
      if (f.code === "bad_request" && thinking && thinkingConfig && /thinking/i.test(f.message)) {
        thinking = false;
        i--;
        continue;
      }
      // Text already reached the user, or the request itself is invalid: don't replay it elsewhere.
      if (emitted || !f.retryable) {
        write({ t: "error", code: f.code, message: f.message, retryable: f.retryable });
        return;
      }
      if (f.code === "rate_limited" || f.code === "auth") {
        quotaHits += f.code === "rate_limited" ? 1 : 0;
        cooling.set(route.id, Date.now() + (retryDelayMs(e) ?? QUOTA_COOLDOWN_MS));
      } else {
        cooling.set(`${route.model}#*`, Date.now() + OVERLOAD_COOLDOWN_MS);
      }
      last = { route, failure: f };
    }
  }

  const allQuota = tried > 0 && quotaHits === tried;
  write({
    t: "error",
    code: allQuota ? "quota_exhausted" : (last?.failure.code ?? "unavailable"),
    message: allQuota
      ? "Every configured Gemini key and model has used its quota for now (free tier: 20 requests per model per day). Add another key or enable billing, or try again later."
      : (last?.failure.message ?? "Gemini didn't respond in time. Try again in a moment."),
    retryable: true,
  });
}
