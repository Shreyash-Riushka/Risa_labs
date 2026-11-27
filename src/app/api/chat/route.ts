import { connection } from "next/server";
import { fallbackModels, isConfigured, primaryModel, streamChat } from "@/lib/gemini/server";
import type { GeminiContent, StreamEvent } from "@/lib/copilot/types";

export const maxDuration = 60;

const MAX_BODY_BYTES = 1_500_000;
const MAX_CONTENTS = 160;
const WINDOW_MS = 5 * 60_000;
const MAX_REQ_PER_WINDOW = 90;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5_000) hits.clear();
  return recent.length > MAX_REQ_PER_WINDOW;
}

/** Health check used by the UI to show whether the copilot is configured. */
export async function GET() {
  await connection();
  return Response.json({ configured: isConfigured(), model: primaryModel(), fallbacks: fallbackModels() });
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  if (rateLimited(ip)) return Response.json({ error: "Too many requests — slow down for a few minutes." }, { status: 429 });

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "Conversation too long — start a new chat." }, { status: 413 });
  let body: { contents?: GeminiContent[]; route?: string | null; model?: string | null; final?: boolean };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const contents = body.contents;
  const shapeOk =
    Array.isArray(contents) &&
    contents.length > 0 &&
    contents.length <= MAX_CONTENTS &&
    contents.every((c) => (c.role === "user" || c.role === "model") && Array.isArray(c.parts)) &&
    contents[0].role === "user";
  if (!shapeOk) return Response.json({ error: "Invalid conversation format." }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (ev: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
      try {
        await streamChat(contents!, body.route ?? body.model ?? null, write, { final: body.final === true, signal: req.signal });
      } catch (e) {
        write({ t: "error", code: "server", message: (e as Error).message ?? "Server error", retryable: true });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
