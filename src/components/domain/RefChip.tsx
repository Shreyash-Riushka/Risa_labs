"use client";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store/store";
import { cn } from "@/components/ui/primitives";

/** A record ID that navigates to the record (deal drawer, collections, tasks, bets). */
export function RefChip({ id, label, className }: { id: string; label?: string; className?: string }) {
  const router = useRouter();
  const openDeal = useStore((s) => s.openDeal);
  const deals = useStore((s) => s.db.deals);
  const go = () => {
    const up = id.toUpperCase();
    if (/^D\d{2,}$/.test(up) && deals.some((d) => d.id === up)) return openDeal(up);
    if (up.startsWith("INV-") || /^RC\d+$/.test(up)) {
      router.push(`/collections?focus=${encodeURIComponent(up)}`);
      return;
    }
    if (/^TK\d+$/.test(up)) return router.push(`/tasks?focus=${up}`);
    if (/^(B[1-5]|OW|OC|G[1-4])$/.test(up)) return router.push(`/bets?focus=${up}`);
    if (up === "WB2025") return router.push("/benchmark");
    if (/^AC\d+$/.test(up)) return router.push(`/pipeline?tab=accounts&focus=${up}`);
  };
  return (
    <button type="button" onClick={go} className={cn("focus-ring inline-flex h-[18px] items-center rounded border border-line-2 bg-hover px-1.5 font-mono text-[10.5px] text-ink-2 transition-colors hover:border-accent/50 hover:text-ink", className)}>
      {label ?? id}
    </button>
  );
}
