"use client";
import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store/store";
import type { Task } from "@/lib/types";
import { addDays, parseLocalInput, toDateInput } from "@/lib/time";
import { Modal } from "@/components/ui/overlay";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";

export interface TaskDraft {
  id?: string;
  title: string;
  detail?: string;
  ownerId: string;
  dueAt: string;
  priority: Task["priority"];
  link?: Task["link"];
  cashAtStakeInr?: number;
  source?: Task["source"];
}

function draftFrom(i: Partial<TaskDraft> | undefined, now: string): TaskDraft {
  return { title: i?.title ?? "", detail: i?.detail ?? "", ownerId: i?.ownerId ?? "TM1", dueAt: i?.dueAt ?? addDays(now, 2), priority: i?.priority ?? "medium", link: i?.link, cashAtStakeInr: i?.cashAtStakeInr, id: i?.id, source: i?.source };
}

export function TaskDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (v: boolean) => void; initial?: Partial<TaskDraft> }) {
  const db = useStore((s) => s.db);
  const addTask = useStore((s) => s.addTask);
  const updateTask = useStore((s) => s.updateTask);
  const [d, setD] = useState<TaskDraft>(() => draftFrom(initial, db.settings.now));
  const [error, setError] = useState<string | null>(null);

  // Start from the caller's draft each time the dialog opens (state adjusted during render).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setD(draftFrom(initial, db.settings.now));
      setError(null);
    }
  }

  const save = () => {
    if (!d.title.trim()) return setError("Give the task a title.");
    if (d.id) {
      updateTask(d.id, { title: d.title, detail: d.detail, ownerId: d.ownerId, dueAt: d.dueAt, priority: d.priority });
      toast.success("Task updated");
    } else {
      const id = addTask({ title: d.title.trim(), detail: d.detail, ownerId: d.ownerId, dueAt: d.dueAt, priority: d.priority, link: d.link, cashAtStakeInr: d.cashAtStakeInr, source: d.source ?? "manual" });
      toast.success(`Task ${id} created`, { description: `${db.team.find((t) => t.id === d.ownerId)?.name} · due ${toDateInput(d.dueAt)}` });
    }
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={d.id ? `Edit task ${d.id}` : "New task"}
      description={d.link ? `Linked to ${d.link.type} ${d.link.id}` : "Assign an owner and a deadline."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" onClick={save}>{d.id ? "Save changes" : "Create task"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Title" error={error ?? undefined}>
          <Input autoFocus value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="e.g. Get written payment date from All In Capital" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Owner">
            <Select value={d.ownerId} onChange={(e) => setD({ ...d, ownerId: e.target.value })}>
              {db.team.map((t) => (
                <option key={t.id} value={t.id}>{t.name} · {t.role}</option>
              ))}
            </Select>
          </Field>
          <Field label="Due date">
            <Input type="date" value={toDateInput(d.dueAt)} onChange={(e) => { const v = parseLocalInput(`${e.target.value}T17:00`); if (v) setD({ ...d, dueAt: v }); }} />
          </Field>
        </div>
        <Field label="Priority">
          <Select value={d.priority} onChange={(e) => setD({ ...d, priority: e.target.value as Task["priority"] })}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </Field>
        <Field label="Details">
          <Textarea value={d.detail} onChange={(e) => setD({ ...d, detail: e.target.value })} placeholder="Context, acceptance criteria, contacts" />
        </Field>
      </div>
    </Modal>
  );
}
