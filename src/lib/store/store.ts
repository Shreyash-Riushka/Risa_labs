"use client";
/**
 * Application state. LiveDB and chat sessions persist to IndexedDB (per browser), so changes
 * survive reloads. Every mutation appends to the activity log; analytics recompute from records.
 */
import { create } from "zustand";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import type { Deal, DealStage, HistoryDataset, InventoryItem, Invoice, ISODate, LiveDB, Receipt, ScheduleLine, SlotId, Task, Campaign, Account, ModelSettings, TargetCase } from "../types";
import { buildSeed, SCHEMA_VERSION } from "../seed/seed";
import { addDays, fmtDay, normalize, realNow, toMs } from "../time";
import { validateReceipt, type ReceiptDraft } from "../engine/collections";
import { ORIGINAL_URL } from "../workbook/original";
import { inr } from "../format";
import type { ChatSession } from "../copilot/types";

const KEY_DB = "gc:db:v1";
const KEY_HISTORY = "gc:history:v1";
const KEY_CHATS = "gc:chats:v1";

type Actor = "user" | "copilot" | "system";

export interface StoreState {
  ready: boolean;
  db: LiveDB;
  history: HistoryDataset | null;
  historyError: string | null;
  chats: ChatSession[];
  activeChatId: string | null;
  // UI
  copilotOpen: boolean;
  copilotPrefill: string | null;
  dealDrawer: string | null;
  demoOpen: boolean;
  lastSavedAt: string | null;

  hydrate: () => Promise<void>;
  resetDemo: () => void;
  setNow: (iso: ISODate) => void;
  setFocusTarget: (t: TargetCase) => void;
  updateModelSettings: (patch: Partial<ModelSettings>) => void;

  updateDeal: (id: string, patch: Partial<Deal>, actor?: Actor, summary?: string) => void;
  setDealStage: (id: string, stage: DealStage, opts?: { note?: string; lostReason?: string; actor?: Actor; issueInvoices?: boolean }) => void;
  updateScheduleLine: (dealId: string, label: ScheduleLine["label"], patch: Partial<ScheduleLine>, actor?: Actor) => void;
  awardSlot: (slot: SlotId, dealId: string, actor?: Actor) => void;
  issueInvoices: (dealId: string, actor?: Actor) => void;
  updateInvoice: (id: string, patch: Partial<Invoice>, actor?: Actor) => void;
  recordReceipt: (draft: ReceiptDraft, actor?: Actor) => { ok: boolean; errors: string[]; warnings: string[]; id?: string };
  reverseReceipt: (receiptId: string, reversalTxnId: string, creditedAt: ISODate, actor?: Actor) => { ok: boolean; errors: string[]; id?: string };

  addTask: (t: Omit<Task, "id" | "createdAt" | "status"> & { status?: Task["status"] }, actor?: Actor) => string;
  updateTask: (id: string, patch: Partial<Task>, actor?: Actor) => void;
  deleteTask: (id: string, actor?: Actor) => void;

  updateCampaign: (id: string, patch: Partial<Campaign>, actor?: Actor) => void;
  updateInventory: (key: InventoryItem["key"], patch: Partial<InventoryItem>, actor?: Actor) => void;
  updateAccount: (id: string, patch: Partial<Account>, actor?: Actor) => void;
  addAccount: (a: Omit<Account, "id">, actor?: Actor) => string;

  setHistory: (ds: HistoryDataset) => Promise<void>;
  resetHistory: () => Promise<void>;
  exportJson: () => string;
  importJson: (text: string) => { ok: boolean; error?: string };

  // chats
  setChats: (fn: (c: ChatSession[]) => ChatSession[]) => void;
  setActiveChat: (id: string | null) => void;

  // ui
  openCopilot: (prefill?: string) => void;
  closeCopilot: () => void;
  consumePrefill: () => string | null;
  openDeal: (id: string | null) => void;
  setDemoOpen: (v: boolean) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let chatTimer: ReturnType<typeof setTimeout> | null = null;

function nextId(prefix: string, existing: string[], width = 3): string {
  const n = existing
    .map((id) => (id.startsWith(prefix) ? parseInt(id.slice(prefix.length), 10) : NaN))
    .filter((x) => Number.isFinite(x))
    .reduce((m, x) => Math.max(m, x), 0);
  return `${prefix}${String(n + 1).padStart(width, "0")}`;
}

export const useStore = create<StoreState>()((set, get) => {
  /** Clone → mutate → log → save. */
  function mutate(action: string, entity: { type: string; id: string }, summary: string, actor: Actor, fn: (db: LiveDB) => void) {
    const db = structuredClone(get().db);
    fn(db);
    db.activity.unshift({ id: nextId("EV", db.activity.map((a) => a.id), 4), at: db.settings.now, realAt: realNow(), actor, action, entity, summary });
    set({ db });
    persistDb();
  }
  function persistDb() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await idbSet(KEY_DB, get().db);
      set({ lastSavedAt: realNow() });
    }, 250);
  }
  function persistChats() {
    if (chatTimer) clearTimeout(chatTimer);
    chatTimer = setTimeout(() => void idbSet(KEY_CHATS, { chats: get().chats, activeChatId: get().activeChatId }), 400);
  }
  const accName = (db: LiveDB, dealId: string) => db.accounts.find((a) => a.id === db.deals.find((d) => d.id === dealId)?.accountId)?.name ?? dealId;

  return {
    ready: false,
    db: buildSeed(),
    history: null,
    historyError: null,
    chats: [],
    activeChatId: null,
    copilotOpen: false,
    copilotPrefill: null,
    dealDrawer: null,
    demoOpen: false,
    lastSavedAt: null,

    hydrate: async () => {
      if (get().ready) return;
      let db: LiveDB | undefined;
      try {
        db = await idbGet<LiveDB>(KEY_DB);
      } catch {
        db = undefined;
      }
      if (!db || db.schemaVersion !== SCHEMA_VERSION) db = buildSeed();
      let chats: { chats: ChatSession[]; activeChatId: string | null } | undefined;
      try {
        chats = await idbGet(KEY_CHATS);
      } catch {
        chats = undefined;
      }
      set({ db, ready: true, chats: chats?.chats ?? [], activeChatId: chats?.activeChatId ?? null });
      // history: a user-imported workbook wins over the bundled original
      try {
        const stored = await idbGet<HistoryDataset>(KEY_HISTORY);
        if (stored) set({ history: stored });
        else {
          const res = await fetch(ORIGINAL_URL);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          set({ history: (await res.json()) as HistoryDataset });
        }
      } catch (e) {
        set({ historyError: `Could not load the 2025 workbook: ${(e as Error).message}` });
      }
    },

    resetDemo: () => {
      const db = buildSeed();
      set({ db });
      void idbSet(KEY_DB, db);
    },

    setNow: (iso) => mutate("settings.clock", { type: "settings", id: "now" }, `Simulated clock moved to ${normalize(iso).slice(0, 16).replace("T", " ")} IST`, "user", (db) => (db.settings.now = normalize(iso))),
    setFocusTarget: (t) => mutate("settings.focus", { type: "settings", id: "focusTarget" }, `Focus target set to ${t}`, "user", (db) => (db.settings.focusTarget = t)),
    updateModelSettings: (patch) => mutate("settings.model", { type: "settings", id: "model" }, "Forecast model assumptions updated", "user", (db) => (db.settings.model = { ...db.settings.model, ...patch })),

    updateDeal: (id, patch, actor = "user", summary) =>
      mutate("deal.update", { type: "deal", id }, summary ?? `${accName(get().db, id)}: ${Object.keys(patch).join(", ")} updated`, actor, (db) => {
        const d = db.deals.find((x) => x.id === id);
        if (!d) throw new Error(`Unknown deal ${id}`);
        Object.assign(d, patch, { lastActivityAt: db.settings.now });
      }),

    setDealStage: (id, stage, opts = {}) => {
      const db0 = get().db;
      const name = accName(db0, id);
      mutate(`deal.${stage}`, { type: "deal", id }, `${name} → ${stage.replace("_", " ")}${opts.note ? ` (${opts.note})` : ""}`, opts.actor ?? "user", (db) => {
        const d = db.deals.find((x) => x.id === id);
        if (!d) throw new Error(`Unknown deal ${id}`);
        if (d.slotId && stage === "signed") {
          const holder = db.deals.find((x) => x.slotId === d.slotId && x.stage === "signed" && x.id !== id);
          if (holder) throw new Error(`The ${d.slotId} slot is already held by ${holder.id}. Release it first.`);
        }
        d.stage = stage;
        d.stageHistory.push({ stage, at: db.settings.now, note: opts.note });
        d.lastActivityAt = db.settings.now;
        if (stage === "signed") d.signedAt = db.settings.now;
        if (stage === "lost") {
          d.lostAt = db.settings.now;
          d.lostReason = opts.lostReason ?? d.lostReason;
        }
        if (stage === "signed" && opts.issueInvoices !== false && !db.invoices.some((i) => i.dealId === id && i.status !== "void")) {
          createInvoices(db, d);
        }
      });
    },

    updateScheduleLine: (dealId, label, patch, actor = "user") =>
      mutate("deal.schedule", { type: "deal", id: dealId }, `${accName(get().db, dealId)}: ${label} ${patch.dueAt ? `moved to ${fmtDay(patch.dueAt)}` : "updated"}${patch.writtenDateAt ? " (confirmed in writing)" : ""}`, actor, (db) => {
        const d = db.deals.find((x) => x.id === dealId);
        if (!d) throw new Error(`Unknown deal ${dealId}`);
        const line = d.schedule.find((s) => s.label === label);
        if (!line) throw new Error(`${dealId} has no ${label} line`);
        if (patch.dueAt && !line.originalDueAt && patch.dueAt !== line.dueAt) line.originalDueAt = line.dueAt;
        Object.assign(line, patch);
        d.lastActivityAt = db.settings.now;
        // keep linked invoice in sync for signed deals
        const inv = db.invoices.find((i) => i.dealId === dealId && i.tranche === label && i.status !== "void");
        if (inv && patch.dueAt) {
          inv.originalDueAt = inv.originalDueAt ?? inv.dueAt;
          inv.dueAt = patch.dueAt;
        }
        if (inv && patch.writtenDateAt) inv.writtenDateAt = patch.writtenDateAt;
      }),

    awardSlot: (slot, dealId, actor = "user") => {
      const db0 = get().db;
      const others = db0.deals.filter((d) => d.slotId === slot && d.id !== dealId && (d.stage === "proposal_sent" || d.stage === "negotiating" || d.stage === "on_hold"));
      mutate("slot.award", { type: "deal", id: dealId }, `${slot} slot awarded to ${accName(db0, dealId)}; ${others.map((o) => accName(db0, o.id)).join(", ") || "no other contenders"} released`, actor, (db) => {
        const d = db.deals.find((x) => x.id === dealId)!;
        if (db.deals.some((x) => x.slotId === slot && x.stage === "signed" && x.id !== dealId)) throw new Error(`The ${slot} slot is already held.`);
        d.stage = "signed";
        d.signedAt = db.settings.now;
        d.stageHistory.push({ stage: "signed", at: db.settings.now, note: `Awarded the ${slot} slot` });
        d.lastActivityAt = db.settings.now;
        if (!db.invoices.some((i) => i.dealId === d.id && i.status !== "void")) createInvoices(db, d);
        for (const o of db.deals.filter((x) => x.slotId === slot && x.id !== dealId && (x.stage === "proposal_sent" || x.stage === "negotiating" || x.stage === "on_hold"))) {
          o.stage = "on_hold";
          o.stageHistory.push({ stage: "on_hold", at: db.settings.now, note: `${slot} slot awarded to ${d.id}; offer a non-exclusive package` });
          o.nextAction = `Offer a non-exclusive package (slot went to ${accName(db, d.id)})`;
          o.nextActionDue = addDays(db.settings.now, 2);
          o.lastActivityAt = db.settings.now;
        }
      });
    },

    issueInvoices: (dealId, actor = "user") =>
      mutate("invoice.issue", { type: "deal", id: dealId }, `Invoices issued for ${accName(get().db, dealId)}`, actor, (db) => {
        const d = db.deals.find((x) => x.id === dealId)!;
        createInvoices(db, d);
      }),

    updateInvoice: (id, patch, actor = "user") =>
      mutate("invoice.update", { type: "invoice", id }, `${id}: ${Object.entries(patch).map(([k, v]) => `${k} → ${typeof v === "string" && v.includes("T") ? fmtDay(v) : v}`).join(", ")}`, actor, (db) => {
        const inv = db.invoices.find((x) => x.id === id);
        if (!inv) throw new Error(`Unknown invoice ${id}`);
        if (patch.dueAt && patch.dueAt !== inv.dueAt && !inv.originalDueAt) inv.originalDueAt = inv.dueAt;
        Object.assign(inv, patch);
        const d = db.deals.find((x) => x.id === inv.dealId);
        if (d) {
          d.lastActivityAt = db.settings.now;
          const line = d.schedule.find((s) => s.label === inv.tranche);
          if (line && patch.dueAt) {
            line.originalDueAt = line.originalDueAt ?? line.dueAt;
            line.dueAt = patch.dueAt;
          }
        }
      }),

    recordReceipt: (draft, actor = "user") => {
      const db0 = get().db;
      const check = validateReceipt(db0, draft);
      if (!check.ok) return { ok: false, errors: check.errors, warnings: check.warnings };
      const inv = db0.invoices.find((i) => i.id === draft.invoiceId)!;
      const id = nextId("RC", db0.receipts.map((r) => r.id));
      const amount = (draft.kind ?? "credit") === "reversal" ? -Math.abs(draft.amountInr) : Math.abs(draft.amountInr);
      mutate("receipt.record", { type: "invoice", id: inv.id }, `${draft.kind === "reversal" ? "Reversal" : "Bank credit"} ${inr(amount)} on ${inv.id} (${draft.txnId})${check.effect.beforeCutoff ? "" : " — after cutoff, excluded from KPI"}`, actor, (db) => {
        const r: Receipt = { id, txnId: draft.txnId.trim(), invoiceId: inv.id, dealId: inv.dealId, amountInr: amount, kind: draft.kind ?? "credit", creditedAt: normalize(draft.creditedAt), method: draft.method, recordedAt: db.settings.now, source: actor === "copilot" ? "copilot" : "manual", reversesTxnId: draft.reversesTxnId, note: draft.note };
        db.receipts.push(r);
        const d = db.deals.find((x) => x.id === inv.dealId);
        if (d) d.lastActivityAt = db.settings.now;
      });
      return { ok: true, errors: [], warnings: check.warnings, id };
    },

    reverseReceipt: (receiptId, reversalTxnId, creditedAt, actor = "user") => {
      const r = get().db.receipts.find((x) => x.id === receiptId);
      if (!r) return { ok: false, errors: [`Unknown receipt ${receiptId}`] };
      const res = get().recordReceipt({ invoiceId: r.invoiceId, amountInr: Math.abs(r.amountInr), txnId: reversalTxnId, creditedAt, method: r.method, kind: "reversal", reversesTxnId: r.txnId, note: `Reversal of ${r.txnId}` }, actor);
      return { ok: res.ok, errors: res.errors, id: res.id };
    },

    addTask: (t, actor = "user") => {
      const id = nextId("TK", get().db.tasks.map((x) => x.id));
      mutate("task.create", { type: "task", id }, `Task created: ${t.title}`, actor, (db) => {
        db.tasks.unshift({ ...t, id, status: t.status ?? "open", createdAt: db.settings.now });
      });
      return id;
    },
    updateTask: (id, patch, actor = "user") =>
      mutate("task.update", { type: "task", id }, `Task ${id}: ${patch.status ? `→ ${patch.status}` : Object.keys(patch).join(", ")}`, actor, (db) => {
        const t = db.tasks.find((x) => x.id === id);
        if (!t) throw new Error(`Unknown task ${id}`);
        Object.assign(t, patch);
        if (patch.status === "done" && !t.completedAt) t.completedAt = db.settings.now;
        if (patch.status && patch.status !== "done") t.completedAt = undefined;
      }),
    deleteTask: (id, actor = "user") =>
      mutate("task.delete", { type: "task", id }, `Task ${id} deleted`, actor, (db) => {
        db.tasks = db.tasks.filter((x) => x.id !== id);
      }),

    updateCampaign: (id, patch, actor = "user") =>
      mutate("campaign.update", { type: "campaign", id }, `${id}: ${Object.keys(patch).join(", ")} updated`, actor, (db) => {
        const c = db.campaigns.find((x) => x.id === id);
        if (!c) throw new Error(`Unknown campaign ${id}`);
        Object.assign(c, patch);
      }),
    updateInventory: (key, patch, actor = "user") =>
      mutate("inventory.update", { type: "inventory", id: key }, `Inventory ${key}: ${Object.keys(patch).join(", ")} updated`, actor, (db) => {
        const it = db.inventory.find((x) => x.key === key);
        if (!it) throw new Error(`Unknown inventory ${key}`);
        if (patch.approvedExtra !== undefined && patch.approvedExtra !== it.approvedExtra) it.extraApprovedAt = db.settings.now;
        if (patch.approved && !it.approved) it.approvedAt = db.settings.now;
        Object.assign(it, patch);
      }),
    updateAccount: (id, patch, actor = "user") =>
      mutate("account.update", { type: "account", id }, `${get().db.accounts.find((a) => a.id === id)?.name ?? id}: ${Object.keys(patch).join(", ")} updated`, actor, (db) => {
        const a = db.accounts.find((x) => x.id === id);
        if (!a) throw new Error(`Unknown account ${id}`);
        Object.assign(a, patch);
      }),
    addAccount: (a, actor = "user") => {
      const id = nextId("AC9", get().db.accounts.map((x) => x.id), 2);
      mutate("account.create", { type: "account", id }, `Account added: ${a.name}`, actor, (db) => db.accounts.push({ ...a, id }));
      return id;
    },

    setHistory: async (ds) => {
      set({ history: ds, historyError: null });
      if (ds.isOriginal) await idbDel(KEY_HISTORY);
      else await idbSet(KEY_HISTORY, ds);
    },
    resetHistory: async () => {
      await idbDel(KEY_HISTORY);
      const res = await fetch(ORIGINAL_URL);
      set({ history: (await res.json()) as HistoryDataset, historyError: null });
    },

    exportJson: () => JSON.stringify({ kind: "campusfest-growth-center", exportedAt: realNow(), db: get().db }, null, 2),
    importJson: (text) => {
      try {
        const parsed = JSON.parse(text);
        const db: LiveDB = parsed.db ?? parsed;
        if (!db.deals || !db.invoices || !db.settings) return { ok: false, error: "Not a Growth Center export (missing deals/invoices/settings)." };
        db.schemaVersion = SCHEMA_VERSION;
        set({ db });
        void idbSet(KEY_DB, db);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },

    setChats: (fn) => {
      set({ chats: fn(get().chats) });
      persistChats();
    },
    setActiveChat: (id) => {
      set({ activeChatId: id });
      persistChats();
    },

    openCopilot: (prefill) => set({ copilotOpen: true, copilotPrefill: prefill ?? null }),
    closeCopilot: () => set({ copilotOpen: false }),
    consumePrefill: () => {
      const p = get().copilotPrefill;
      if (p) set({ copilotPrefill: null });
      return p;
    },
    openDeal: (id) => set({ dealDrawer: id }),
    setDemoOpen: (v) => set({ demoOpen: v }),
  };
});

/** Create invoices from a deal's schedule (issued now; standard due dates from the schedule). */
function createInvoices(db: LiveDB, d: Deal) {
  let n = db.invoices.filter((i) => i.dealId === d.id).length;
  for (const s of d.schedule) {
    n += 1;
    db.invoices.push({
      id: `INV-${d.id}-${n}`,
      dealId: d.id,
      tranche: s.label,
      amountInr: s.amountInr,
      issuedAt: db.settings.now,
      dueAt: toMs(s.dueAt) < toMs(db.settings.now) ? addDays(db.settings.now, s.label === "deposit" || s.label === "full" ? 7 : 21) : s.dueAt,
      originalDueAt: s.originalDueAt,
      writtenDateAt: s.writtenDateAt,
      status: "issued",
    });
  }
}

export function useDb() {
  return useStore((s) => s.db);
}
