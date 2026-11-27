"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Check, ChevronDown, PlayCircle, X } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { ist } from "@/lib/time";
import { Button, cn } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlay";
import { ReceiptDialog } from "@/components/domain/ReceiptDialog";

interface Step {
  id: string;
  title: string;
  detail: string;
  cta: string;
  run: () => void;
}

const KEY = "gc:demo-steps:v1";

export function DemoGuide() {
  const open = useStore((s) => s.demoOpen);
  const setOpen = useStore((s) => s.setDemoOpen);
  const openCopilot = useStore((s) => s.openCopilot);
  const openDeal = useStore((s) => s.openDeal);
  const setNow = useStore((s) => s.setNow);
  const resetDemo = useStore((s) => s.resetDemo);
  const router = useRouter();
  const [done, setDone] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {
      return {}; // storage unavailable
    }
  });
  const [collapsed, setCollapsed] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const mark = (id: string) => {
    const next = { ...done, [id]: true };
    setDone(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const steps: Step[] = [
    { id: "risk", title: "Flag the deal at risk", detail: "The copilot ranks risks from live data and cites record IDs.", cta: "Ask", run: () => openCopilot("Which deal is most at risk of missing the cutoff, and what should we do?") },
    { id: "followup", title: "Ask a follow-up what-if", detail: "Scenario runs on a copy; nothing is saved.", cta: "Ask", run: () => openCopilot("What happens if All In Capital pays its ₹50k balance on 8 Apr instead of 20 Apr? Does the founder-slot recommendation change?") },
    { id: "unknown", title: "Ask what the data can't answer", detail: "It should say so and name what's missing.", cta: "Ask", run: () => openCopilot("How much sponsorship cash actually cleared the bank in 2025?") },
    { id: "task", title: "Create the follow-up task", detail: "Confirm the card the copilot drafts.", cta: "Ask", run: () => openCopilot("Create a high-priority task for the All In Capital owner to get the ₹50k balance moved to 8 Apr in writing, due 18 Mar.") },
    { id: "flip", title: "Move the date, watch the decision flip", detail: "Set All In Capital's balance to 8 Apr in the deal drawer, then mark it confirmed in writing.", cta: "Open deal", run: () => openDeal("D09") },
    { id: "award", title: "Award the founder slot once", detail: "Use the decision card on the Command center.", cta: "Go", run: () => { router.push("/"); setOpen(false); } },
    { id: "receipt", title: "Record a simulated receipt", detail: "NEWME's ₹90,000 deposit — cleared cash rises.", cta: "Record", run: () => setReceipt("INV-D03-1") },
    { id: "persist", title: "Reload — changes persist", detail: "Stored in this browser (IndexedDB).", cta: "Reload", run: () => window.location.reload() },
  ];
  const edge: Step[] = [
    { id: "dup", title: "Duplicate transaction ID", detail: "Re-enter SBIN-NEFT-27031010053 — it is rejected.", cta: "Try", run: () => setReceipt("INV-D07-2") },
    { id: "partial", title: "Partial payment", detail: "Record ₹10,000 on EMotorad's deposit; ₹8,000 stays outstanding.", cta: "Try", run: () => setReceipt("INV-D04-1") },
    { id: "late", title: "Cash after the cutoff", detail: "Moves the clock to 17 Apr 12:00; record Monomark's ₹26k dated 11:00 — it's late cash.", cta: "Set clock", run: () => { setNow(ist(2027, 4, 17, 12)); toast.message("Clock moved to 17 Apr 12:00 IST", { description: "Now record a credit dated after 09:30 on INV-D06-2." }); setReceipt("INV-D06-2"); } },
    { id: "changed", title: "Changed data", detail: "Upload a modified workbook in Data & settings, then ask again.", cta: "Open", run: () => { router.push("/data"); setOpen(false); } },
  ];

  const total = steps.length;
  const completed = steps.filter((s) => done[s.id]).length;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            data-tour="demo-guide"
            className="card-raised fixed bottom-4 left-4 z-[44] w-[360px] max-w-[calc(100vw-32px)] overflow-hidden lg:left-[248px]"
          >
            <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
              <PlayCircle className="size-4 text-accent" strokeWidth={1.75} />
              <div className="flex-1">
                <div className="text-[13px] font-semibold text-ink">Guided demo</div>
                <div className="text-[11px] text-ink-3">{completed} of {total} steps · one complete workflow</div>
              </div>
              <button onClick={() => setCollapsed((v) => !v)} className="focus-ring rounded p-1 text-ink-3 hover:text-ink" aria-label={collapsed ? "Expand" : "Collapse"}>
                <ChevronDown className={cn("size-4 transition-transform", collapsed && "rotate-180")} />
              </button>
              <button onClick={() => setOpen(false)} className="focus-ring rounded p-1 text-ink-3 hover:text-ink" aria-label="Close demo guide">
                <X className="size-4" />
              </button>
            </div>
            <div className="h-0.5 bg-hover">
              <motion.div className="h-full bg-accent" animate={{ width: `${(completed / total) * 100}%` }} transition={{ duration: 0.5 }} />
            </div>
            {!collapsed && (
              <div className="max-h-[60vh] overflow-y-auto">
                {steps.map((s, i) => (
                  <StepRow key={s.id} n={i + 1} step={s} done={!!done[s.id]} onRun={() => { s.run(); mark(s.id); }} />
                ))}
                <div className="border-t border-line bg-inset/60 px-3.5 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">Edge cases</div>
                {edge.map((s) => (
                  <StepRow key={s.id} step={s} done={!!done[s.id]} onRun={() => { s.run(); mark(s.id); }} />
                ))}
                <div className="flex items-center justify-between border-t border-line px-3.5 py-2.5">
                  <span className="text-[11.5px] text-ink-3">Start over with the original seed</span>
                  <Button size="xs" variant="ghost" onClick={() => setConfirmReset(true)}>Reset demo data</Button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <ReceiptDialog open={!!receipt} onOpenChange={(v) => !v && setReceipt(null)} invoiceId={receipt ?? undefined} />
      <Modal
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset demo data?"
        description="Replaces the 2027 records in this browser with the original simulated seed (15 Mar 2027). Chats and the 2025 workbook are kept."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => { resetDemo(); setDone({}); try { localStorage.removeItem(KEY); } catch { /* ignore */ } setConfirmReset(false); toast.success("Demo data reset"); }}>Reset</Button>
          </>
        }
      >
        <p className="text-[12.5px] text-ink-2">Use this before a fresh walkthrough.</p>
      </Modal>
    </>
  );
}

function StepRow({ step, n, done, onRun }: { step: Step; n?: number; done: boolean; onRun: () => void }) {
  return (
    <div className="flex items-start gap-3 border-t border-line px-3.5 py-2.5 first:border-t-0">
      <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[10.5px] font-medium", done ? "border-good/40 bg-good/15 text-good" : "border-line-2 text-ink-3")}>
        {done ? <Check className="size-3" /> : n ?? "•"}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn("text-[12.5px] font-medium", done ? "text-ink-2" : "text-ink")}>{step.title}</div>
        <div className="text-[11.5px] leading-snug text-ink-3">{step.detail}</div>
      </div>
      <Button size="xs" variant={done ? "ghost" : "secondary"} onClick={onRun}>{step.cta}</Button>
    </div>
  );
}
