"use client";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "./store/store";
import { computeModel } from "./engine/analytics";
import { historySnapshot, openingSnapshot } from "./engine/history";

/** Every derived number on screen comes from here — recomputed whenever a record changes. */
export function useModel() {
  const db = useStore((s) => s.db);
  return useMemo(() => computeModel(db), [db]);
}

export function useHistorySnapshot(asOf?: string | null) {
  const history = useStore((s) => s.history);
  return useMemo(() => {
    if (!history) return null;
    const opts = asOf ? { asOf, strict: false } : openingSnapshot(history);
    return { snap: historySnapshot(history, opts), history, opts };
  }, [history, asOf]);
}

export function useTeam() {
  const team = useStore((s) => s.db.team);
  return useMemo(() => {
    const map = new Map(team.map((t) => [t.id, t]));
    return { team, name: (id?: string) => (id ? map.get(id)?.name ?? id : "—"), first: (id?: string) => (id ? (map.get(id)?.name ?? id).split(" ")[0] : "—") };
  }, [team]);
}

export function useAccountName() {
  const accounts = useStore((s) => s.db.accounts);
  const deals = useStore((s) => s.db.deals);
  return useMemo(() => {
    const a = new Map(accounts.map((x) => [x.id, x.name]));
    const d = new Map(deals.map((x) => [x.id, a.get(x.accountId) ?? x.id]));
    return { account: (id: string) => a.get(id) ?? id, deal: (id: string) => d.get(id) ?? id };
  }, [accounts, deals]);
}

export interface CopilotHealth {
  configured: boolean;
  model?: string;
  fallbacks?: string[];
  loading: boolean;
}

export function useCopilotHealth(): CopilotHealth {
  const [h, setH] = useState<CopilotHealth>({ configured: false, loading: true });
  useEffect(() => {
    let alive = true;
    fetch("/api/chat")
      .then((r) => r.json())
      .then((j) => alive && setH({ configured: !!j.configured, model: j.model, fallbacks: j.fallbacks, loading: false }))
      .catch(() => alive && setH({ configured: false, loading: false }));
    return () => {
      alive = false;
    };
  }, []);
  return h;
}
