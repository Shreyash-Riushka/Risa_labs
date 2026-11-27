"use client";
/**
 * Browser-side agent loop:
 *   user turn → /api/chat (Gemini, streamed) → function calls → run tools locally on current data
 *   → function responses → /api/chat … until the model answers. The last allowed step runs with
 *   tools disabled, so a long investigation still ends in an answer built from what was gathered.
 * The Gemini history is kept verbatim (incl. thought signatures); the UI renders a separate item list.
 */
import { useStore } from "../store/store";
import { fmtLong } from "../time";
import { executeTool, TOOL_LABELS } from "./tools";
import type { ActionProposal, ChatItem, ChatSession, GeminiContent, GeminiPart, StreamEvent, ToolTrace } from "./types";

const MAX_STEPS = 10;
let inFlight: AbortController | null = null;

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function createChat(): ChatSession {
  return { id: uid("C"), title: "New conversation", createdAt: new Date().toISOString(), contents: [], items: [], pendingEvents: [] };
}

function updateChat(chatId: string, fn: (c: ChatSession) => ChatSession) {
  useStore.getState().setChats((all) => all.map((c) => (c.id === chatId ? fn(c) : c)));
}

function updateAssistant(chatId: string, itemId: string, fn: (it: Extract<ChatItem, { kind: "assistant" }>) => Extract<ChatItem, { kind: "assistant" }>) {
  updateChat(chatId, (c) => ({ ...c, items: c.items.map((it) => (it.id === itemId && it.kind === "assistant" ? fn(it) : it)) }));
}

export function isBusy() {
  return inFlight !== null;
}

export function stop() {
  inFlight?.abort();
}

async function callModel(contents: GeminiContent[], route: string | undefined, final: boolean, signal: AbortSignal, onText: (d: string) => void, onStatus: (s: string) => void) {
  const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents, route, final }), signal });
  if (!res.ok || !res.body) {
    let msg = `Copilot service error (HTTP ${res.status}).`;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let done: Extract<StreamEvent, { t: "done" }> | null = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line) as StreamEvent;
      if (ev.t === "text") onText(ev.d);
      else if (ev.t === "status") onStatus(ev.d);
      else if (ev.t === "done") done = ev;
      else if (ev.t === "error") throw new Error(ev.message);
    }
  }
  if (!done) throw new Error("The copilot stream ended unexpectedly.");
  return done;
}

export interface AskContext {
  page?: string;
  dealId?: string | null;
}

export async function ask(text: string, ctx: AskContext = {}): Promise<void> {
  const st = useStore.getState();
  if (inFlight) return;
  let chat = st.chats.find((c) => c.id === st.activeChatId);
  if (!chat) {
    chat = createChat();
    const created = chat;
    st.setChats((all) => [created, ...all]);
    st.setActiveChat(created.id);
  }
  const chatId = chat.id;
  const now = st.db.settings.now;
  const header = [
    ...(chat.pendingEvents.length ? ["[App events since your last reply]", ...chat.pendingEvents.map((e) => `- ${e}`)] : []),
    `[Context] Simulated now: ${fmtLong(now)}. Page: ${ctx.page ?? "unknown"}.${ctx.dealId ? ` Selected deal: ${ctx.dealId}.` : ""}`,
  ].join("\n");
  const userContent: GeminiContent = { role: "user", parts: [{ text: `${header}\n\n${text}` }] };
  const userItem: ChatItem = { kind: "user", id: uid("U"), text, at: new Date().toISOString() };
  const asstId = uid("M");
  const asst: ChatItem = { kind: "assistant", id: asstId, at: new Date().toISOString(), text: "", streaming: true, tools: [], sources: [], actions: [] };
  updateChat(chatId, (c) => ({
    ...c,
    title: c.items.length ? c.title : text.slice(0, 64),
    contents: [...c.contents, userContent],
    items: [...c.items, userItem, asst],
    pendingEvents: [],
  }));

  const ctrl = new AbortController();
  inFlight = ctrl;
  let stepText = "";
  let lastFlush = 0;
  const flush = (force = false) => {
    const t = Date.now();
    if (!force && t - lastFlush < 60) return;
    lastFlush = t;
    const snapshot = stepText;
    updateAssistant(chatId, asstId, (it) => ({ ...it, text: snapshot }));
  };

  try {
    for (let step = 1; step <= MAX_STEPS; step++) {
      stepText = "";
      const current = useStore.getState().chats.find((c) => c.id === chatId)!;
      const done = await callModel(
        current.contents,
        current.route ?? current.model,
        step === MAX_STEPS,
        ctrl.signal,
        (d) => {
          stepText += d;
          flush();
        },
        (s) => updateAssistant(chatId, asstId, (it) => ({ ...it, error: undefined, text: `_${s}_` })),
      );
      const modelTurn: GeminiContent = { role: "model", parts: done.content.parts?.length ? done.content.parts : [{ text: "" }], route: done.route };
      updateChat(chatId, (c) => ({ ...c, model: done.model, route: done.route, contents: [...c.contents, modelTurn] }));
      const calls = modelTurn.parts.filter((p) => p.functionCall);

      if (!calls.length) {
        const finalText = modelTurn.parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("") || stepText;
        if (done.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(done.finishReason) && !finalText) {
          throw new Error(`The model stopped (${done.finishReason}). Try rephrasing.`);
        }
        updateAssistant(chatId, asstId, (it) => ({ ...it, text: finalText || "_(no answer)_", streaming: false, model: done.model, steps: step }));
        return;
      }

      // Run every requested tool against the current data, then return all results in one turn.
      const responses: GeminiPart[] = [];
      const traces: ToolTrace[] = [];
      const actions: ActionProposal[] = [];
      const sources: string[] = [];
      for (const p of calls) {
        const fc = p.functionCall!;
        const t0 = performance.now();
        const s = useStore.getState();
        const outcome = executeTool(fc.name ?? "", fc.args ?? {}, { db: s.db, history: s.history });
        traces.push({ id: fc.id ?? uid("T"), name: fc.name ?? "?", args: fc.args ?? {}, ok: outcome.ok, summary: `${TOOL_LABELS[fc.name ?? ""] ?? fc.name} · ${outcome.summary}`, ms: Math.round(performance.now() - t0) });
        if (outcome.action) actions.push(outcome.action);
        sources.push(...outcome.sources);
        responses.push({ functionResponse: { id: fc.id, name: fc.name, response: outcome.ok ? { result: outcome.result } : { error: outcome.result.error ?? outcome.result } } });
      }
      updateChat(chatId, (c) => ({ ...c, contents: [...c.contents, { role: "user", parts: responses }] }));
      updateAssistant(chatId, asstId, (it) => ({
        ...it,
        text: "",
        tools: [...it.tools, ...traces],
        actions: [...it.actions, ...actions],
        sources: [...new Set([...it.sources, ...sources.filter(Boolean)])],
      }));
    }
    updateAssistant(chatId, asstId, (it) => ({ ...it, streaming: false, error: `Stopped after ${MAX_STEPS} tool steps without a final answer. Try a narrower question.` }));
  } catch (e) {
    const aborted = (e as Error).name === "AbortError";
    // Keep the Gemini history valid: drop a dangling user turn so the next request starts cleanly.
    updateChat(chatId, (c) => {
      const last = c.contents[c.contents.length - 1];
      const contents = last && last.role === "user" ? c.contents.slice(0, -1) : c.contents;
      return { ...c, contents: ensureAlternation(contents) };
    });
    updateAssistant(chatId, asstId, (it) => ({ ...it, streaming: false, error: aborted ? "Stopped." : (e as Error).message }));
  } finally {
    inFlight = null;
  }
}

/** Remove trailing turns until the history ends with a model turn that has no pending function calls. */
function ensureAlternation(contents: GeminiContent[]): GeminiContent[] {
  const out = [...contents];
  while (out.length) {
    const last = out[out.length - 1];
    if (last.role === "model" && !last.parts.some((p) => p.functionCall)) break;
    out.pop();
  }
  return out;
}
