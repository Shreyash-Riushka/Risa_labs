"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import { ArrowUp, Check, ChevronRight, CircleX, History, LoaderCircle, MessageSquareText, Plus, RotateCcw, Square, X } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useCopilotHealth } from "@/lib/hooks";
import { ask, createChat, isBusy, stop } from "@/lib/copilot/agent";
import { SUGGESTED_PROMPTS } from "@/lib/copilot/spec";
import type { ChatItem } from "@/lib/copilot/types";
import { Badge, Button, Dot, Kbd, cn } from "@/components/ui/primitives";
import { Markdown } from "./Markdown";
import { ActionCard } from "./ActionCard";
import { RefChip } from "@/components/domain/RefChip";

export function CopilotPanel() {
  const open = useStore((s) => s.copilotOpen);
  const close = useStore((s) => s.closeCopilot);
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="copilot"
          initial={{ x: "100%", opacity: 0.6 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "100%", opacity: 0.6 }}
          transition={{ type: "spring", stiffness: 420, damping: 40 }}
          className="fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-l border-line-2 bg-panel shadow-[-24px_0_64px_-20px_rgb(0_0_0/0.8)] sm:w-[460px]"
          aria-label="Copilot"
        >
          <PanelBody onClose={close} />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function PanelBody({ onClose }: { onClose: () => void }) {
  const chats = useStore((s) => s.chats);
  const activeId = useStore((s) => s.activeChatId);
  const setActive = useStore((s) => s.setActiveChat);
  const setChats = useStore((s) => s.setChats);
  const health = useCopilotHealth();
  const pathname = usePathname();
  const chat = chats.find((c) => c.id === activeId) ?? null;
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t) return;
    if (isBusy()) {
      // A question arriving mid-answer waits in the composer instead of being dropped.
      setInput(t);
      return;
    }
    setInput("");
    setBusy(true);
    try {
      await ask(t, { page: pathname, dealId: useStore.getState().dealDrawer });
    } finally {
      setBusy(false);
    }
  };

  // Buttons elsewhere ("Ask", "Ask Copilot about this deal") open the panel with a question.
  // Each question is consumed once: one may already be waiting when this body mounts (the same
  // update opened the panel), and later ones arrive through the store subscription.
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    const take = () => {
      const p = useStore.getState().consumePrefill();
      if (p) void sendRef.current(p);
    };
    const pending = window.setTimeout(take, 0);
    const unsubscribe = useStore.subscribe((s, prev) => {
      if (s.copilotPrefill && s.copilotPrefill !== prev.copilotPrefill) take();
    });
    return () => {
      window.clearTimeout(pending);
      unsubscribe();
    };
  }, []);

  // Keep the newest content in view while streaming.
  const last = chat?.items[chat.items.length - 1];
  const lastLen = last?.kind === "assistant" ? last.text.length + last.tools.length * 100 + last.actions.length : 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (near || busy) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat?.items.length, lastLen, busy]);

  useEffect(() => {
    ta.current?.focus();
  }, [activeId]);

  const newChat = () => {
    const c = createChat();
    setChats((all) => [c, ...all]);
    setActive(c.id);
  };

  const lastUser = useMemo(() => [...(chat?.items ?? [])].reverse().find((i) => i.kind === "user"), [chat]);

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
        <MessageSquareText className="size-4 text-ink-2" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold tracking-tight text-ink">Growth Copilot</div>
          <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
            <Dot tone={health.loading ? "neutral" : health.configured ? "good" : "warn"} />
            {health.loading ? "connecting…" : health.configured ? `${chat?.model ?? health.model} · reads live app data` : "not configured"}
          </div>
        </div>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className="focus-ring rounded-md p-1.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink" aria-label="Conversation history">
              <History className="size-4" strokeWidth={1.75} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={6} className="card-raised z-[80] max-h-[360px] w-[300px] overflow-y-auto p-1 data-[state=open]:animate-enter">
              {chats.length === 0 && <div className="px-2.5 py-2 text-[12px] text-ink-3">No conversations yet.</div>}
              {chats.map((c) => (
                <DropdownMenu.Item key={c.id} onSelect={() => setActive(c.id)} className={cn("flex cursor-pointer flex-col rounded-md px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-track", c.id === activeId && "bg-accent-soft")}>
                  <span className="truncate text-ink">{c.title}</span>
                  <span className="text-[11px] text-ink-3">{new Date(c.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {c.items.filter((i) => i.kind === "user").length} questions</span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <button onClick={newChat} className="focus-ring rounded-md p-1.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink" aria-label="New conversation">
          <Plus className="size-4" strokeWidth={1.75} />
        </button>
        <button onClick={onClose} className="focus-ring rounded-md p-1.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink" aria-label="Close copilot">
          <X className="size-4" strokeWidth={1.75} />
        </button>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!health.loading && !health.configured && (
          <div className="mb-4 rounded-lg border border-warn/25 bg-warn/[0.06] px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
            The server has no <code className="font-mono text-[11.5px]">GEMINI_API_KEY</code>. Add it to <code className="font-mono text-[11.5px]">.env.local</code> (local) or the Vercel project settings, then reload.
          </div>
        )}
        {!chat || chat.items.length === 0 ? (
          <EmptyState onPick={(p) => void send(p)} />
        ) : (
          <div className="space-y-5">
            {chat.items.map((it) => (
              <Message key={it.id} item={it} chatId={chat.id} onRetry={() => lastUser && lastUser.kind === "user" && void send(lastUser.text)} />
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-line px-3 pb-3 pt-2.5">
        <div className="rounded-xl border border-line-2 bg-inset transition-colors focus-within:border-accent/50">
          <textarea
            ref={ta}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={Math.min(6, Math.max(2, input.split("\n").length))}
            placeholder="Ask about cash, deals, bets, collections or the 2025 data…"
            className="block w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-3"
            aria-label="Message the copilot"
          />
          <div className="flex items-center justify-between px-2 pb-2">
            <span className="pl-1 text-[11px] text-ink-3">
              <Kbd>Enter</Kbd> send · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line
            </span>
            {busy ? (
              <Button size="xs" variant="secondary" icon={<Square className="size-3" />} onClick={() => stop()}>
                Stop
              </Button>
            ) : (
              <Button size="xs" variant="primary" icon={<ArrowUp className="size-3" />} disabled={!input.trim()} onClick={() => void send(input)}>
                Send
              </Button>
            )}
          </div>
        </div>
        <p className="mt-1.5 px-1 text-[10.5px] leading-snug text-ink-3">Numbers come from tools over the current records. Changes are only proposed — you confirm each one.</p>
      </div>
    </>
  );
}

function EmptyState({ onPick }: { onPick: (p: string) => void }) {
  return (
    <div className="animate-enter">
      <div className="text-[15px] font-semibold tracking-tight text-ink">What should we look at?</div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
        I work from the same records as the dashboard: deals, invoices, bank credits, tasks, bets and the 2025 workbook. I calculate in code, cite record IDs, say when the data can&apos;t answer, and draft tasks or updates for you to confirm.
      </p>
      <div className="mt-4 space-y-1.5">
        {SUGGESTED_PROMPTS.map((p, i) => (
          <button key={p} onClick={() => onPick(p)} className="focus-ring group flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-panel px-3 py-2 text-left text-[12.5px] text-ink-2 transition-colors hover:border-line-2 hover:bg-panel-2 hover:text-ink animate-enter" style={{ animationDelay: `${60 + i * 40}ms` }}>
            <span>{p}</span>
            <ChevronRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Message({ item, chatId, onRetry }: { item: ChatItem; chatId: string; onRetry: () => void }) {
  const [showTools, setShowTools] = useState(false);
  if (item.kind === "user") {
    return (
      <div className="flex justify-end animate-enter">
        <div className="max-w-[86%] rounded-2xl rounded-br-md border border-line-2 bg-panel-2 px-3.5 py-2 text-[13px] leading-relaxed text-ink">{item.text}</div>
      </div>
    );
  }
  const working = item.streaming;
  return (
    <div className="animate-enter">
      {(item.tools.length > 0 || working) && (
        <div className="mb-2">
          <button onClick={() => setShowTools((v) => !v)} className="focus-ring flex items-center gap-1.5 rounded text-[11.5px] text-ink-3 transition-colors hover:text-ink-2">
            {working ? <LoaderCircle className="size-3 animate-spin text-accent" /> : <Check className="size-3 text-good" />}
            {working ? (item.tools.length ? `Working · ${item.tools.length} step${item.tools.length > 1 ? "s" : ""}` : "Thinking") : `Used ${item.tools.length} tool${item.tools.length === 1 ? "" : "s"}`}
            {item.tools.length > 0 && <ChevronRight className={cn("size-3 transition-transform", (showTools || working) && "rotate-90")} />}
          </button>
          <AnimatePresence initial={false}>
            {(showTools || working) && item.tools.length > 0 && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="mt-1.5 space-y-1 border-l border-line pl-3">
                  {item.tools.map((t) => (
                    <div key={t.id} className="flex items-center gap-1.5 text-[11.5px]" title={JSON.stringify(t.args)}>
                      {t.ok ? <Check className="size-3 shrink-0 text-good" /> : <CircleX className="size-3 shrink-0 text-bad" />}
                      <span className={cn("truncate", t.ok ? "text-ink-2" : "text-bad")}>{t.summary}</span>
                      <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-3">{t.name}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {item.text && (
        <div className="relative">
          <Markdown text={item.text} />
          {working && <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-blink rounded-sm bg-accent/80" />}
        </div>
      )}
      {item.actions.map((a) => (
        <ActionCard key={a.id} chatId={chatId} action={a} />
      ))}
      {item.error && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12.5px] text-ink-2">
          <CircleX className="mt-0.5 size-3.5 shrink-0 text-bad" />
          <span className="flex-1">{item.error}</span>
          <Button size="xs" variant="secondary" icon={<RotateCcw className="size-3" />} onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}
      {!working && item.sources.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[10.5px] uppercase tracking-[0.06em] text-ink-3">Sources</span>
          {item.sources
            .filter((s) => /^(D\d{2}|INV-|RC\d|TK\d|B[1-5]$|OW$|OC$|AC\d)/.test(s))
            .slice(0, 10)
            .map((s) => (
              <RefChip key={s} id={s} />
            ))}
          {item.sources.some((s) => s === "2025 workbook") && <Badge>2025 workbook</Badge>}
          {item.sources.some((s) => s === "plan") && <Badge>Plan &amp; assumptions</Badge>}
        </div>
      )}
      {!working && item.model && <div className="mt-1.5 text-[10.5px] text-ink-3">{item.model}{item.steps ? ` · ${item.steps} model call${item.steps > 1 ? "s" : ""}` : ""}</div>}
    </div>
  );
}
