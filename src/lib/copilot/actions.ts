"use client";
/**
 * Human-in-the-loop: the copilot only proposes. These handlers apply a proposal after the user
 * clicks Confirm (through the same store actions the UI uses) and queue an [App event] so the
 * model knows the outcome on the next turn.
 */
import { useStore } from "../store/store";
import type { DealStage, ScheduleLine, SlotId, Task } from "../types";
import type { ReceiptDraft } from "../engine/collections";
import type { ActionProposal, ChatItem } from "./types";

function setAction(chatId: string, actionId: string, patch: Partial<ActionProposal>, event: string) {
  useStore.getState().setChats((all) =>
    all.map((c) =>
      c.id !== chatId
        ? c
        : {
            ...c,
            pendingEvents: [...c.pendingEvents, event],
            items: c.items.map((it: ChatItem) => (it.kind === "assistant" ? { ...it, actions: it.actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a)) } : it)),
          },
    ),
  );
}

function apply(a: ActionProposal): string {
  const st = useStore.getState();
  if (a.kind === "task") {
    const p = a.payload as { title: string; detail?: string; ownerId: string; dueAt: string; priority: Task["priority"]; link?: Task["link"]; cashAtStakeInr?: number };
    const id = st.addTask({ title: p.title, detail: p.detail, ownerId: p.ownerId, dueAt: p.dueAt, priority: p.priority, link: p.link, source: "copilot", cashAtStakeInr: p.cashAtStakeInr }, "copilot");
    return `created task ${id}`;
  }
  if (a.kind === "receipt") {
    const r = st.recordReceipt(a.payload as unknown as ReceiptDraft, "copilot");
    if (!r.ok) throw new Error(r.errors.join(" "));
    return `recorded receipt ${r.id}${r.warnings.length ? ` (${r.warnings.join(" ")})` : ""}`;
  }
  const { entity, id, changes } = a.payload as { entity: string; id: string; changes: { field: string; value: unknown }[] };
  const patch = Object.fromEntries(changes.map((c) => [c.field, c.value]));
  switch (entity) {
    case "deal": {
      const { stage, ...rest } = patch as { stage?: DealStage } & Record<string, unknown>;
      if (Object.keys(rest).length) st.updateDeal(id, rest, "copilot");
      if (stage) st.setDealStage(id, stage, { actor: "copilot", note: "Confirmed from copilot" });
      return `updated deal ${id}`;
    }
    case "schedule_line": {
      const [dealId, label] = id.split(":");
      st.updateScheduleLine(dealId, label as ScheduleLine["label"], patch as Partial<ScheduleLine>, "copilot");
      return `updated ${dealId} ${label} line`;
    }
    case "invoice":
      st.updateInvoice(id, patch, "copilot");
      return `updated invoice ${id}`;
    case "task":
      st.updateTask(id, patch, "copilot");
      return `updated task ${id}`;
    case "campaign":
      st.updateCampaign(id, patch, "copilot");
      return `updated campaign ${id}`;
    case "slot":
      st.awardSlot(id as SlotId, String(patch.award_to), "copilot");
      return `awarded the ${id} slot to ${patch.award_to}`;
  }
  throw new Error(`Unsupported entity ${entity}`);
}

export function confirmAction(chatId: string, action: ActionProposal) {
  try {
    const note = apply(action);
    setAction(chatId, action.id, { status: "confirmed", resultNote: note }, `User CONFIRMED action ${action.id} ("${action.title}") — ${note}.`);
    return { ok: true, note };
  } catch (e) {
    const msg = (e as Error).message;
    setAction(chatId, action.id, { status: "failed", resultNote: msg }, `Action ${action.id} ("${action.title}") FAILED when applied: ${msg}`);
    return { ok: false, note: msg };
  }
}

export function rejectAction(chatId: string, action: ActionProposal) {
  setAction(chatId, action.id, { status: "rejected" }, `User REJECTED action ${action.id} ("${action.title}"). Nothing was changed.`);
}
