"use client";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { CircleCheck, ListTodo, Plus, Search, Trash2, Users } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useTeam } from "@/lib/hooks";
import { useQueryParam } from "@/lib/useQuery";
import { inrc } from "@/lib/format";
import { addDays, endOfIstDay, fmtDay, fmtRelative, isBefore, toMs } from "@/lib/time";
import type { Task } from "@/lib/types";
import { Avatar, Badge, Bar, Button, Card, CardHeader, Input, Segmented, Select, cn } from "@/components/ui/primitives";
import { RefChip } from "@/components/domain/RefChip";
import { TaskDialog, type TaskDraft } from "@/components/domain/TaskDialog";

type View = "open" | "done" | "all";

export default function TasksPage() {
  const db = useStore((s) => s.db);
  const updateTask = useStore((s) => s.updateTask);
  const deleteTask = useStore((s) => s.deleteTask);
  const m = useModel();
  const team = useTeam();
  const focus = useQueryParam("focus");
  const [view, setView] = useState<View>("open");
  const [owner, setOwner] = useState("all");
  const [source, setSource] = useState("all");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<TaskDraft> | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const now = db.settings.now;

  const filtered = useMemo(
    () =>
      db.tasks.filter(
        (t) =>
          (view === "all" || (view === "open" ? t.status === "open" || t.status === "in_progress" : t.status === "done" || t.status === "cancelled")) &&
          (owner === "all" || t.ownerId === owner) &&
          (source === "all" || t.source === source) &&
          (!q || t.title.toLowerCase().includes(q.toLowerCase())),
      ),
    [db.tasks, view, owner, source, q],
  );

  const groups = useMemo(() => {
    const endToday = toMs(endOfIstDay(now));
    const endWeek = toMs(addDays(now, 7));
    const g: Record<string, Task[]> = { Overdue: [], Today: [], "Next 7 days": [], Later: [], Done: [] };
    for (const t of [...filtered].sort((a, b) => toMs(a.dueAt) - toMs(b.dueAt))) {
      if (t.status === "done" || t.status === "cancelled") g.Done.push(t);
      else if (toMs(t.dueAt) < toMs(now)) g.Overdue.push(t);
      else if (toMs(t.dueAt) <= endToday) g.Today.push(t);
      else if (toMs(t.dueAt) <= endWeek) g["Next 7 days"].push(t);
      else g.Later.push(t);
    }
    return Object.entries(g).filter(([, v]) => v.length);
  }, [filtered, now]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4" data-tour="task-list">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<View> value={view} onChange={setView} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }, { value: "all", label: "All" }]} />
          {/* The search box takes the spare width, so the row (and New task) stays on one line. */}
          <div className="relative flex-1" style={{ minWidth: 130 }}>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" className="w-full pl-8" />
          </div>
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} style={{ width: 150 }}>
            <option value="all">All owners</option>
            {team.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Select value={source} onChange={(e) => setSource(e.target.value)} style={{ width: 140 }}>
            <option value="all">All sources</option>
            <option value="copilot">From Copilot</option>
            <option value="alert">From alerts</option>
            <option value="manual">Manual</option>
            <option value="seed">Imported</option>
          </Select>
          <Button className="shrink-0" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setNewOpen(true)}>New task</Button>
        </div>

        {groups.length === 0 && <Card className="px-4 py-12 text-center text-[13px] text-ink-3">No tasks match these filters.</Card>}
        {groups.map(([name, items]) => (
          <Card key={name} className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-panel-2 px-4 py-2">
              <span className={cn("text-[12px] font-semibold", name === "Overdue" ? "text-bad" : "text-ink-2")}>{name}</span>
              <span className="num text-[11.5px] text-ink-3">{items.length}</span>
            </div>
            <AnimatePresence initial={false}>
              {items.map((t) => {
                const overdue = (t.status === "open" || t.status === "in_progress") && isBefore(t.dueAt, now);
                return (
                  <motion.div key={t.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} className={cn("group flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0 transition-colors hover:bg-hover", focus === t.id && "bg-accent-soft")}>
                    <button
                      aria-label={t.status === "done" ? "Mark open" : "Mark done"}
                      onClick={() => {
                        const done = t.status !== "done";
                        updateTask(t.id, { status: done ? "done" : "open" });
                        if (done) toast.success("Task completed", { description: t.title });
                      }}
                      className={cn("focus-ring flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-colors", t.status === "done" ? "border-good bg-good text-white" : "border-line-3 hover:border-accent")}
                    >
                      {t.status === "done" && <CircleCheck className="size-3" strokeWidth={2.5} />}
                    </button>
                    <button onClick={() => setEdit({ id: t.id, title: t.title, detail: t.detail, ownerId: t.ownerId, dueAt: t.dueAt, priority: t.priority, link: t.link })} className="min-w-0 flex-1 text-left">
                      <div className={cn("truncate text-[13px] font-medium", t.status === "done" ? "text-ink-3 line-through" : "text-ink")}>{t.title}</div>
                      {t.detail && <div className="truncate text-[12px] text-ink-3">{t.detail}</div>}
                    </button>
                    <div className="hidden shrink-0 items-center gap-1.5 md:flex">
                      {t.source === "copilot" && <Badge tone="accent">Copilot</Badge>}
                      {t.source === "alert" && <Badge tone="warn">Alert</Badge>}
                      {t.priority === "high" && t.status !== "done" && <Badge tone="bad">High</Badge>}
                      {t.link && <RefChip id={t.link.id} />}
                      {!!t.cashAtStakeInr && <span className="num text-[11.5px] text-ink-3">{inrc(t.cashAtStakeInr)}</span>}
                    </div>
                    <div className={cn("w-24 shrink-0 text-right text-[12px]", overdue ? "font-medium text-bad" : "text-ink-3")}>{t.status === "done" ? `done ${fmtDay(t.completedAt)}` : fmtRelative(t.dueAt, now)}</div>
                    <Avatar name={team.name(t.ownerId)} size="sm" />
                    <button aria-label="Delete task" onClick={() => { deleteTask(t.id); toast("Task deleted", { description: t.title }); }} className="focus-ring rounded-md p-1 text-ink-3 opacity-0 transition-opacity hover:text-bad group-hover:opacity-100">
                      <Trash2 className="size-3.5" />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Card>
        ))}
      </div>

      <div className="space-y-4">
        <Card data-tour="capacity">
          <CardHeader icon={<Users />} title="Team capacity" description="Last 7 days against weekly limits (15 new accounts and 3 meetings per owner)." />
          <div className="space-y-3 px-4 pb-4">
            {m.workload.map((w) => (
              <div key={w.memberId} className="rounded-lg border border-line px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={w.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium text-ink">{w.name}</div>
                    <div className="truncate text-[11.5px] text-ink-3">{w.role}</div>
                  </div>
                  <div className="text-right text-[11.5px]">
                    <div className="text-ink-2"><span className="num font-medium text-ink">{w.openTasks}</span> open</div>
                    {w.overdueTasks > 0 && <div className="text-bad">{w.overdueTasks} overdue</div>}
                  </div>
                </div>
                {w.accountCapacity && (
                  <div className="mt-2.5 space-y-1.5 text-[11.5px] text-ink-3">
                    <div className="flex items-center gap-2">
                      <span className="w-24 shrink-0 whitespace-nowrap">New accounts</span>
                      <Bar value={w.newAccounts7d} max={w.accountCapacity} tone={w.newAccounts7d > w.accountCapacity ? "bad" : "accent"} />
                      <span className="num w-10 text-right text-ink-2">{w.newAccounts7d}/{w.accountCapacity}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-24 shrink-0 whitespace-nowrap">Meetings</span>
                      <Bar value={w.meetings7d} max={w.meetingSlots ?? 3} tone="info" />
                      <span className="num w-10 text-right text-ink-2">{w.meetings7d}/{w.meetingSlots}</span>
                    </div>
                    {w.meetings7d === 0 && w.lastMeetingAt && (
                      <div className="pl-[104px] text-[11px] text-warn">None this week · last held {fmtDay(w.lastMeetingAt)}</div>
                    )}
                    <div className="flex justify-between"><span>Open pipeline</span><span className="num text-ink-2">{w.openDeals} deals · {inrc(w.openPipelineInr)}</span></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader icon={<ListTodo />} title="Where tasks come from" description="Alerts and the Copilot draft tasks; nothing is created without a click." />
          <div className="grid grid-cols-3 gap-px border-t border-line bg-line text-center">
            {(["copilot", "alert", "manual"] as const).map((s) => (
              <div key={s} className="bg-panel px-2 py-3">
                <div className="num text-[18px] font-semibold text-ink">{db.tasks.filter((t) => t.source === s).length}</div>
                <div className="text-[11.5px] capitalize text-ink-3">{s === "alert" ? "alerts" : s}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <TaskDialog open={newOpen} onOpenChange={setNewOpen} />
      <TaskDialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} initial={edit ?? undefined} />
    </div>
  );
}
