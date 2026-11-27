"use client";
import { useState } from "react";
import { ArrowUpRight, CircleAlert, ListPlus, MessageSquareText, TriangleAlert } from "lucide-react";
import type { Alert } from "@/lib/engine/alerts";
import { useStore } from "@/lib/store/store";
import { inrc } from "@/lib/format";
import { SEVERITY } from "@/lib/labels";
import { Badge, Button, cn } from "@/components/ui/primitives";
import { RefChip } from "./RefChip";
import { TaskDialog } from "./TaskDialog";

export function AlertRow({ alert, compact, index = 0 }: { alert: Alert; compact?: boolean; index?: number }) {
  const [taskOpen, setTaskOpen] = useState(false);
  const openCopilot = useStore((s) => s.openCopilot);
  const sev = SEVERITY[alert.severity];
  const Icon = alert.severity === "high" || alert.severity === "critical" ? TriangleAlert : CircleAlert;
  return (
    <div className="group flex gap-3 border-t border-line px-4 py-3 transition-colors first:border-t-0 hover:bg-hover animate-enter" style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", sev.tone === "bad" ? "text-bad" : sev.tone === "warn" ? "text-warn" : "text-ink-3")} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-medium leading-snug text-ink">{alert.title}</span>
        </div>
        {!compact && <div className="mt-0.5 text-[12px] leading-relaxed text-ink-3">{alert.detail}</div>}
        <div className="mt-1 flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-2">
          <ArrowUpRight className="mt-[3px] size-3 shrink-0 text-ink-3" />
          <span>{alert.recommendation}</span>
        </div>
        {!compact && alert.evidence.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <Badge tone={sev.tone}>{sev.label}</Badge>
            {alert.evidence.slice(0, 5).map((e) => (e.ref ? <RefChip key={e.label} id={e.ref.id} label={e.label.split(" ")[0]} /> : null))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {alert.cashAtStakeInr > 0 && (
          <div className="text-right">
            <div className="num text-[13px] text-ink">{inrc(alert.cashAtStakeInr)}</div>
            <div className="text-[10.5px] text-ink-3">at stake</div>
          </div>
        )}
        <div className="flex gap-1 opacity-100 transition-opacity lg:opacity-60 lg:group-hover:opacity-100">
          {alert.task && (
            <Button size="xs" variant="secondary" icon={<ListPlus className="size-3" />} onClick={() => setTaskOpen(true)}>
              Task
            </Button>
          )}
          <Button size="xs" variant="ghost" icon={<MessageSquareText className="size-3" />} onClick={() => openCopilot(`Explain this risk and recommend what to do, with numbers: "${alert.title}"`)}>
            Ask
          </Button>
        </div>
      </div>
      {alert.task && <TaskDialog open={taskOpen} onOpenChange={setTaskOpen} initial={{ ...alert.task, priority: alert.severity === "high" ? "high" : "medium", cashAtStakeInr: alert.cashAtStakeInr, source: "alert" }} />}
    </div>
  );
}
