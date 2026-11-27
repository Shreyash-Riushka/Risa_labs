"use client";
import { toast } from "sonner";
import { Check, CircleCheck, CircleX, ListPlus, PencilLine, ReceiptText } from "lucide-react";
import type { ActionProposal } from "@/lib/copilot/types";
import { confirmAction, rejectAction } from "@/lib/copilot/actions";
import { Badge, Button, cn } from "@/components/ui/primitives";

const ICON = { task: ListPlus, update: PencilLine, receipt: ReceiptText };
const KIND = { task: "Create task", update: "Update record", receipt: "Record bank credit" };

export function ActionCard({ chatId, action }: { chatId: string; action: ActionProposal }) {
  const Icon = ICON[action.kind];
  const pending = action.status === "pending";
  return (
    <div className={cn("mt-2 overflow-hidden rounded-lg border animate-enter", pending ? "border-accent/35 bg-accent/[0.05]" : action.status === "confirmed" ? "border-good/25 bg-good/[0.04]" : "border-line bg-inset")}>
      <div className="flex items-start gap-2.5 px-3 pt-2.5">
        <Icon className="mt-0.5 size-3.5 shrink-0 text-accent-ink" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{KIND[action.kind]} · needs your confirmation</div>
          <div className="mt-0.5 text-[13px] font-medium leading-snug text-ink">{action.title}</div>
          {action.rationale && <div className="mt-1 text-[12px] leading-relaxed text-ink-2">{action.rationale}</div>}
        </div>
      </div>
      <div className="mx-3 mt-2 divide-y divide-line rounded-md border border-line bg-panel/60">
        {action.preview.map((p, i) => (
          <div key={i} className="flex gap-3 px-2.5 py-1.5 text-[12px]">
            <span className="w-28 shrink-0 text-ink-3">{p.label}</span>
            <span className="min-w-0 text-ink-2">{p.value}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        {pending ? (
          <>
            <span className="text-[11.5px] text-ink-3">Nothing changes until you confirm.</span>
            <div className="flex gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => rejectAction(chatId, action)}>Reject</Button>
              <Button
                size="xs"
                variant="primary"
                icon={<Check className="size-3" />}
                onClick={() => {
                  const r = confirmAction(chatId, action);
                  if (r.ok) toast.success("Done", { description: r.note });
                  else toast.error("Could not apply", { description: r.note });
                }}
              >
                Confirm
              </Button>
            </div>
          </>
        ) : action.status === "confirmed" ? (
          <span className="flex items-center gap-1.5 text-[12px] text-good">
            <CircleCheck className="size-3.5" /> Confirmed · {action.resultNote}
          </span>
        ) : action.status === "rejected" ? (
          <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
            <CircleX className="size-3.5" /> Rejected · nothing changed
          </span>
        ) : (
          <Badge tone="bad">Failed: {action.resultNote}</Badge>
        )}
      </div>
    </div>
  );
}
