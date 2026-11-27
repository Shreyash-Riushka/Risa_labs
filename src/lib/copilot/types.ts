/** Gemini-native content kept verbatim (incl. thought signatures) so multi-turn tool use stays valid. */
export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name?: string; response?: Record<string, unknown> };
  [k: string]: unknown;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
  /** Client-side tag on model turns: the route ("model#key-slot") that produced it. Stripped before sending. */
  route?: string;
}

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  ms: number;
}

export type ActionKind = "task" | "update" | "receipt";

export interface ActionProposal {
  id: string;
  kind: ActionKind;
  title: string;
  rationale?: string;
  preview: { label: string; value: string }[];
  payload: Record<string, unknown>;
  status: "pending" | "confirmed" | "rejected" | "failed";
  resultNote?: string;
}

export type ChatItem =
  | { kind: "user"; id: string; text: string; at: string }
  | {
      kind: "assistant";
      id: string;
      at: string;
      text: string;
      streaming?: boolean;
      tools: ToolTrace[];
      sources: string[];
      actions: ActionProposal[];
      error?: string;
      model?: string;
      steps?: number;
    };

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  model?: string;
  /** Route of the latest model turn; requests try it first so thought signatures stay valid. */
  route?: string;
  contents: GeminiContent[];
  items: ChatItem[];
  /** App events (confirmations, data edits) to tell the model on the next user turn. */
  pendingEvents: string[];
}

/** NDJSON events streamed by /api/chat. */
export type StreamEvent =
  | { t: "text"; d: string }
  | { t: "status"; d: string }
  | { t: "done"; content: GeminiContent; finishReason?: string; model: string; route?: string; usage?: Record<string, unknown> }
  | { t: "error"; code: string; message: string; retryable?: boolean };
