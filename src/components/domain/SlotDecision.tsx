"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Award, CalendarClock, ListPlus } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { slotDecision, type Contender } from "@/lib/engine/slots";
import { inr, inrc } from "@/lib/format";
import { addDays, fmtDay, isBefore } from "@/lib/time";
import { PACKAGES } from "@/lib/plan";
import type { SlotId } from "@/lib/types";
import { Badge, Button, Card, CardHeader, cn } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlay";
import { TaskDialog } from "./TaskDialog";

/** "One slot, two offers": compares contenders on cash that clears before the cutoff. */
export function SlotDecisionCard({ slot = "founder" as SlotId }: { slot?: SlotId }) {
  const db = useStore((s) => s.db);
  const awardSlot = useStore((s) => s.awardSlot);
  const openDeal = useStore((s) => s.openDeal);
  const sd = useMemo(() => slotDecision(db, slot), [db, slot]);
  const [taskOpen, setTaskOpen] = useState(false);
  const [confirm, setConfirm] = useState<Contender | null>(null);

  if (sd.holder) {
    const acc = db.accounts.find((a) => a.id === sd.holder!.accountId)?.name;
    return (
      <Card>
        <CardHeader title={`${slot[0].toUpperCase()}${slot.slice(1)} programme slot`} description="Capacity 1" actions={<Badge tone="good" dot>Awarded</Badge>} />
        <div className="px-4 pb-4 text-[13px] text-ink-2">
          Awarded to <button className="font-medium text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink-2" onClick={() => openDeal(sd.holder!.id)}>{acc}</button> ({inr(sd.holder.valueInr)}). Other contenders were offered a non-exclusive package.
        </div>
      </Card>
    );
  }
  if (!sd.leader || !sd.runnerUp) return null;

  const max = Math.max(...sd.contenders.map((c) => c.totalInr));
  const canFlip = sd.runnerUp.lateInr > sd.leadInr;
  const title = canFlip ? `Ask ${sd.runnerUp.accountName} to advance its balance` : `Award the slot to ${sd.leader.accountName}`;
  const deadline = db.settings.internalDeadline;

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="One slot, two offers"
        description={`${slot[0].toUpperCase()}${slot.slice(1)} programme · capacity 1 · counted on cash cleared before 17 Apr 09:30 IST`}
        actions={<Badge tone="warn" dot>Decision needed</Badge>}
      />
      <div className="grid gap-px bg-line sm:grid-cols-2">
        {sd.contenders.slice(0, 2).map((c, i) => (
          <div key={c.deal.id} className="bg-panel px-4 py-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <button onClick={() => openDeal(c.deal.id)} className="focus-ring text-left text-[13.5px] font-medium text-ink hover:underline hover:decoration-line-2 hover:underline-offset-2">{c.accountName}</button>
                <div className="text-[11.5px] text-ink-3">{PACKAGES[c.deal.packageCode].name} · {c.deal.stage.replace("_", " ")} · {c.deal.id}</div>
              </div>
              {i === 0 && <Badge tone="good">Leads</Badge>}
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <div className="text-[11px] text-ink-3">Before opening</div>
                <div className="num text-[20px] font-semibold leading-tight text-ink">{inr(c.preOpeningInr)}</div>
              </div>
              {c.lateInr > 0 && (
                <div className="text-right">
                  <div className="text-[11px] text-ink-3">After cutoff</div>
                  <div className="num text-[13px] text-bad">{inr(c.lateInr)}</div>
                </div>
              )}
            </div>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-track">
              <motion.div className="h-full bg-good" initial={{ width: 0 }} animate={{ width: `${(c.preOpeningInr / max) * 100}%` }} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} />
              <motion.div className="h-full bg-bad/60" initial={{ width: 0 }} animate={{ width: `${(c.lateInr / max) * 100}%` }} transition={{ duration: 0.7, delay: 0.1, ease: [0.2, 0.8, 0.2, 1] }} />
            </div>
            <div className="mt-2.5 space-y-1">
              {c.deal.schedule.map((s) => {
                const late = !isBefore(s.dueAt, db.settings.cutoff);
                return (
                  <div key={s.label} className="flex items-center justify-between text-[12px]">
                    <span className="capitalize text-ink-3">{s.label} · {s.pct}%</span>
                    <span className="flex items-center gap-1.5">
                      <span className="num text-ink-2">{inrc(s.amountInr)}</span>
                      <span className={cn("num rounded px-1 text-[11px]", late ? "bg-bad/10 text-bad" : "bg-hover text-ink-3")}>{fmtDay(s.dueAt)}</span>
                      {s.writtenDateAt && <span className="text-[10.5px] text-good">in writing</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-line bg-inset/50 px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={1.75} />
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-ink">{title}</div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
              {sd.recommendation} {sd.flip}
            </p>
            {sd.scenarioIfLeader !== null && sd.scenarioIfRunnerUp !== null && (
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-3">
                <span>Portfolio forecast if {sd.leader.accountName}: <span className="num text-ink">{inrc(sd.scenarioIfLeader)}</span></span>
                <span>if {sd.runnerUp.accountName}: <span className="num text-ink">{inrc(sd.scenarioIfRunnerUp)}</span></span>
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {canFlip && (
            <Button size="sm" variant="primary" icon={<ListPlus className="size-3.5" />} onClick={() => setTaskOpen(true)}>
              Review follow-up
            </Button>
          )}
          <Button size="sm" variant={canFlip ? "secondary" : "primary"} icon={<Award className="size-3.5" />} onClick={() => setConfirm(sd.leader)}>
            Award to {sd.leader.accountName}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openDeal(sd.runnerUp!.deal.id)}>
            Open {sd.runnerUp.accountName}
          </Button>
        </div>
      </div>
      <TaskDialog
        open={taskOpen}
        onOpenChange={setTaskOpen}
        initial={{
          title: `Ask ${sd.runnerUp.accountName} to pay the ${inrc(sd.runnerUp.lateInr)} balance by ${fmtDay(deadline)}`,
          detail: `${sd.recommendation} ${sd.flip ?? ""} Get the new date in writing, then award the founder slot once.`,
          ownerId: sd.runnerUp.deal.ownerId,
          dueAt: addDays(db.settings.now, 3),
          priority: "high",
          link: { type: "deal", id: sd.runnerUp.deal.id },
          cashAtStakeInr: sd.runnerUp.lateInr,
          source: "alert",
        }}
      />
      <Modal
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={`Award the ${slot} slot to ${confirm?.accountName}?`}
        description="Signs the deal at the current simulated time, issues its invoices from the payment schedule and puts the other contender on hold with a non-exclusive offer."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!confirm) return;
                try {
                  awardSlot(slot, confirm.deal.id);
                  toast.success(`${slot[0].toUpperCase()}${slot.slice(1)} slot awarded to ${confirm.accountName}`, { description: "Invoices issued. Cleared cash changes only when the bank credit is recorded." });
                } catch (e) {
                  toast.error((e as Error).message);
                }
                setConfirm(null);
              }}
            >
              Award slot
            </Button>
          </>
        }
      >
        {confirm && (
          <div className="space-y-1.5 text-[12.5px] text-ink-2">
            <div>Value: <span className="num text-ink">{inr(confirm.totalInr)}</span> · before opening <span className="num text-ink">{inr(confirm.preOpeningInr)}</span>{confirm.lateInr ? <> · after cutoff <span className="num text-bad">{inr(confirm.lateInr)}</span></> : null}</div>
            {confirm.lateInr > 0 && <div className="text-warn">The balance still lands after the cutoff. Consider getting the earlier date in writing first.</div>}
          </div>
        )}
      </Modal>
    </Card>
  );
}
