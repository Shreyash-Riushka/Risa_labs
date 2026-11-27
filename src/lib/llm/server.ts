import "server-only";
/**
 * Server-side model router for the copilot. Holds the API keys, applies the frozen system prompt
 * and tool declarations, streams text deltas to the browser and returns the model turn in one
 * format (Gemini-style parts) so the browser can run tools and continue the loop.
 *
 * Order: OpenRouter models first, then every Gemini model × key pair. Each (provider, model, key)
 * is a "route" with its own quota. A new question starts at the top of the chain; the steps of one
 * answer stay on the route that started it. Routes that hit a quota (429), run out of credit
 * (402) or are overloaded (5xx / timeout) are cooled down so later requests skip them.
 */
import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { SYSTEM_PROMPT, geminiFunctionDeclarations } from "../copilot/spec";
import type { GeminiContent, GeminiPart, StreamEvent } from "../copilot/types";
import { HttpError, streamOpenRouter } from "./openrouter";

/** Function calling on the 2.x Gemini models is only served by v1beta; the SDK's default is v1. */
const API_VERSION = "v1beta";
/** Whole-request budget (the route allows 60 s), the cap for one attempt, and the floor for starting one. */
const BUDGET_MS = 56_000;
const ATTEMPT_MS = 40_000;
const MIN_ATTEMPT_MS = 6_000;
const MAX_ATTEMPTS = 10;
const OVERLOAD_COOLDOWN_MS = 30_000;
const QUOTA_COOLDOWN_MS = 60_000;
const LONG_COOLDOWN_MS = 30 * 60_000;

const DEFAULT_OPENROUTER_MODELS = "nvidia/nemotron-3.5-super-vl:free,nvidia/nemotron-3-ultra-550b-a55b:free,inclusionai/ling-3.2-flash:free";
const DEFAULT_GEMINI_FALLBACKS = "gemini-3-flash-preview,gemini-4-hydrogen,gemini-2.5-flash";

type Provider = "openrouter" | "gemini";

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");
const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Keys from <PREFIX>S (comma-separated), the named single variables, then numbered ones (…KEY2, …KEY_3). */
function keysFor(prefix: string, singles: string[]): string[] {
  const numbered = Object.keys(process.env)
    .map((name) => ({ name, n: name.match(new RegExp(`^${prefix}_?(\\d+)$`))?.[1] }))
    .filter((x): x is { name: string; n: string } => !!x.n)
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map((x) => process.env[x.name]);
  const all = [...list(process.env[`${prefix}S`]), ...singles.map((s) => process.env[s]), ...numbered].map(clean).filter(Boolean);
  return [...new Set(all)];
}

const openRouterKeys = () => keysFor("OPENROUTER_API_KEY", ["OPENROUTER_API_KEY", "OPENROUTER_KEY"]);
const geminiKeys = () => keysFor("GEMINI_API_KEY", ["GEMINI_API_KEY"]);
const openRouterModels = () => list(process.env.OPENROUTER_MODELS ?? DEFAULT_OPENROUTER_MODELS);

export function primaryModel(): string {
  return (process.env.GEMINI_MODEL || "gemini-3.5-flash").trim();
}

export function fallbackModels(): string[] {
  return list(process.env.GEMINI_FALLBACK_MODELS ?? DEFAULT_GEMINI_FALLBACKS);
}

interface Route {
  /** "or:<model>#n" or "<gemini-model>#n" — n is the 1-based key slot, never the key itself. */
  id: string;
  provider: Provider;
  model: string;
  key: number;
}

function allRoutes(): Route[] {
  const or: Route[] = openRouterKeys().length
    ? openRouterModels().flatMap((model) => openRouterKeys().map((_, key) => ({ id: `or:${model}#${key + 1}`, provider: "openrouter" as const, model, key })))
    : [];
  const gm: Route[] = [...new Set([primaryModel(), ...fallbackModels()])].flatMap((model) =>
    geminiKeys().map((_, key) => ({ id: `${model}#${key + 1}`, provider: "gemini" as const, model, key })),
  );
  const order = list(process.env.COPILOT_PROVIDER_ORDER ?? "openrouter,gemini");
  return order.flatMap((p) => (p === "openrouter" ? or : p === "gemini" ? gm : []));
}

/** Short name for the UI: "nvidia/nemotron-3.5-super-vl:free" → "nemotron-3.5-super-vl". */
function label(r: Route): string {
  return r.provider === "openrouter" ? r.model.replace(/^[^/]+\//, "").replace(/:free$/, "") : r.model;
}

export function copilotStatus() {
  const routes = allRoutes();
  const first = routes[0];
  return {
    configured: routes.length > 0,
    model: first ? label(first) : primaryModel(),
    provider: first?.provider ?? null,
    fallbacks: [...new Set(routes.slice(1).map(label))],
  };
}

/** Cooldowns persist across requests on a warm server: a route id, "model@provider" for every key, or "key@provider#n". */
const cooling = new Map<string, number>();
const modelKey = (r: Route) => `${r.model}@${r.provider}`;
const keyKey = (r: Route) => `key@${r.provider}#${r.key}`;
const coolUntil = (r: Route) => Math.max(cooling.get(r.id) ?? 0, cooling.get(modelKey(r)) ?? 0, cooling.get(keyKey(r)) ?? 0);

/**
 * Mid-answer (the last turn holds tool results) the route that started the answer goes first.
 * A new question always starts at the top of the chain. Cooling routes go last, soonest first.
 */
function planAttempts(contents: GeminiContent[], pinned: string | null | undefined): Route[] {
  const all = allRoutes();
  const now = Date.now();
  const last = contents[contents.length - 1];
  const midAnswer = last?.role === "user" && last.parts.some((p) => p.functionResponse);
  // Pins are route ids; conversations saved before key rotation pinned a bare model name.
  const pin = midAnswer ? (all.find((r) => r.id === pinned) ?? all.find((r) => r.model === pinned)) : undefined;
  const ordered = pin ? [pin, ...all.filter((r) => r !== pin)] : all;
  const ready = ordered.filter((r) => coolUntil(r) <= now);
  const waiting = ordered.filter((r) => coolUntil(r) > now).sort((a, b) => coolUntil(a) - coolUntil(b));
  return [...ready, ...waiting].slice(0, MAX_ATTEMPTS);
}

/* ------------------------------------------------------------------ */
/* Gemini                                                              */
/* ------------------------------------------------------------------ */

const clients = new Map<string, GoogleGenAI>();
function gemini(keyIndex: number): GoogleGenAI {
  const apiKey = geminiKeys()[keyIndex];
  let c = clients.get(apiKey);
  if (!c) {
    c = new GoogleGenAI({ apiKey, apiVersion: API_VERSION, httpOptions: { retryOptions: { attempts: 1 } } });
    clients.set(apiKey, c);
  }
  return c;
}

const LEVELS: Record<string, ThinkingLevel> = { minimal: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };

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
const PART_FIELDS = ["text", "thought", "thoughtSignature", "functionCall", "functionResponse"] as const;

/**
 * Strip client-side tags and unknown fields, and keep thought signatures only on turns produced by
 * this same route. Function calls from another model, key or provider get the documented skip value.
 */
function geminiContents(contents: GeminiContent[], route: Route): GeminiContent[] {
  return contents.map(({ route: producedBy, role, parts }) => {
    const same = role === "model" && producedBy === route.id;
    return {
      role,
      parts: parts.map((p) => {
        const out: GeminiPart = {};
        for (const f of PART_FIELDS) if (p[f] !== undefined) (out as Record<string, unknown>)[f] = p[f];
        if (role === "model" && !same) {
          delete out.thoughtSignature;
          if (out.functionCall) out.thoughtSignature = SKIP_SIGNATURE;
        }
        return out;
      }),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

interface Failure {
  code: string;
  message: string;
  retryable: boolean;
}

function classify(e: unknown, provider: Provider): Failure {
  const status = e instanceof ApiError ? e.status : e instanceof HttpError ? e.status : null;
  const raw = e instanceof ApiError ? shortMsg(e.message) : (e as Error)?.message ?? String(e);
  if (status !== null) {
    if (status === 429) return { code: "rate_limited", message: "The AI provider's rate limit was reached. Wait a moment and try again.", retryable: true };
    if (status === 402) return { code: "no_credit", message: "The OpenRouter account has no credit for this model.", retryable: true };
    if (status >= 500) return { code: "unavailable", message: "The AI provider is temporarily overloaded. Try again in a moment.", retryable: true };
    if (status === 401 || status === 403) return { code: "auth", message: "An AI provider key was rejected. Check the API keys on the server.", retryable: true };
    if (status === 404) return { code: "model_not_found", message: `Model not available: ${raw}`, retryable: true };
    if (status === 408) return { code: "timeout", message: "The AI provider took too long to respond.", retryable: true };
    // OpenRouter 400s are usually one upstream model's limitation; another route can still answer.
    if (status === 400) return { code: "bad_request", message: `The AI provider rejected the request: ${raw}`, retryable: provider === "openrouter" };
    return { code: String(status), message: raw, retryable: false };
  }
  if (/abort|timeout|timed out/i.test(raw)) return { code: "timeout", message: "The AI provider took too long to respond.", retryable: true };
  return { code: "network", message: raw.slice(0, 300), retryable: true };
}

/** The suggested wait: OpenRouter's reset header, or Gemini's "retryDelay": "83866s". */
function retryDelayMs(e: unknown): number | null {
  if (e instanceof HttpError && e.retryAfterMs) return e.retryAfterMs;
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

function coolDown(route: Route, f: Failure, e: unknown) {
  const now = Date.now();
  const hint = retryDelayMs(e);
  if (f.code === "rate_limited") {
    // OpenRouter's free tier has an account-wide daily cap: skip every OpenRouter model on that key.
    if (route.provider === "openrouter" && /per[- ]day|daily/i.test((e as Error)?.message ?? "")) cooling.set(keyKey(route), now + (hint ?? LONG_COOLDOWN_MS));
    else cooling.set(route.id, now + (hint ?? QUOTA_COOLDOWN_MS));
  } else if (f.code === "auth") cooling.set(keyKey(route), now + LONG_COOLDOWN_MS);
  else if (f.code === "no_credit" || f.code === "model_not_found" || f.code === "bad_request") cooling.set(modelKey(route), now + LONG_COOLDOWN_MS);
  else cooling.set(modelKey(route), now + OVERLOAD_COOLDOWN_MS);
}

const WHY: Record<string, string> = { rate_limited: "hit its rate limit", timeout: "timed out", unavailable: "is overloaded", model_not_found: "is unavailable", auth: "was refused", no_credit: "needs credit", bad_request: "couldn't take this request" };

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

export interface StreamOptions {
  /** Last step of the agent loop: tools are disabled so the model must answer with what it has. */
  final?: boolean;
  signal?: AbortSignal;
}

export async function streamChat(contents: GeminiContent[], pinned: string | null | undefined, write: (ev: StreamEvent) => void, opts: StreamOptions = {}): Promise<void> {
  const { final = false, signal } = opts;
  const attempts = planAttempts(contents, pinned);
  if (!attempts.length) {
    write({ t: "error", code: "not_configured", message: "No AI provider key is set on the server (OPENROUTER_KEY or GEMINI_API_KEY).", retryable: false });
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
    if (last && label(last.route) !== label(route)) write({ t: "status", d: `${label(last.route)} ${WHY[last.failure.code] ?? "failed"} — using ${label(route)}` });

    let emitted = false;
    const onText = (d: string) => {
      emitted = true;
      write({ t: "text", d });
    };
    const timeoutMs = Math.min(ATTEMPT_MS, remaining);
    const thinkingConfig = route.provider === "gemini" && thinking ? thinkingFor(route.model) : undefined;
    tried++;
    try {
      let parts: GeminiPart[];
      let finishReason: string | undefined;
      let usage: Record<string, unknown> | undefined;

      if (route.provider === "openrouter") {
        const r = await streamOpenRouter({
          apiKey: openRouterKeys()[route.key],
          model: route.model,
          contents,
          final,
          timeoutMs,
          signal,
          reasoning: process.env.OPENROUTER_REASONING_EFFORT ?? "low",
          onText,
        });
        ({ parts, finishReason, usage } = r);
      } else {
        const mode = final ? FunctionCallingConfigMode.NONE : validated ? FunctionCallingConfigMode.VALIDATED : FunctionCallingConfigMode.AUTO;
        const stream = await gemini(route.key).models.generateContentStream({
          model: route.model,
          contents: geminiContents(contents, route),
          config: {
            systemInstruction: SYSTEM_PROMPT,
            tools: [{ functionDeclarations: geminiFunctionDeclarations() }],
            toolConfig: { functionCallingConfig: { mode } },
            ...(thinkingConfig ? { thinkingConfig } : {}),
            maxOutputTokens: 8192,
            abortSignal: signal,
            httpOptions: { timeout: timeoutMs },
          },
        });
        parts = [];
        for await (const chunk of stream) {
          const cand = chunk.candidates?.[0];
          for (const p of (cand?.content?.parts ?? []) as GeminiPart[]) {
            parts.push(p);
            if (typeof p.text === "string" && p.text && !p.thought) onText(p.text);
          }
          if (cand?.finishReason) finishReason = String(cand.finishReason);
          if (chunk.usageMetadata) usage = chunk.usageMetadata as unknown as Record<string, unknown>;
        }
      }
      write({ t: "done", content: { role: "model", parts }, finishReason, model: label(route), route: route.id, usage });
      return;
    } catch (e) {
      const f = classify(e, route.provider);
      if (signal?.aborted) {
        write({ t: "error", code: "aborted", message: "Stopped.", retryable: true });
        return;
      }
      if (route.provider === "gemini") {
        // Older Gemini models may not support VALIDATED function calling: retry the same route with AUTO.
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
      }
      // Text already reached the user, or the request itself is invalid: don't replay it elsewhere.
      if (emitted || !f.retryable) {
        write({ t: "error", code: f.code, message: f.message, retryable: f.retryable });
        return;
      }
      if (f.code === "rate_limited" || f.code === "no_credit") quotaHits++;
      coolDown(route, f, e);
      last = { route, failure: f };
    }
  }

  const allQuota = tried > 0 && quotaHits === tried;
  write({
    t: "error",
    code: allQuota ? "quota_exhausted" : (last?.failure.code ?? "unavailable"),
    message: allQuota
      ? "Every configured AI model has used its free quota for now. Add another key or enable billing, or try again later."
      : (last?.failure.message ?? "The AI provider didn't respond in time. Try again in a moment."),
    retryable: true,
  });
}
