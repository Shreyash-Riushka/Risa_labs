"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Banknote, CircleAlert, Clock3, FileWarning, Landmark, ReceiptText, RotateCcw, Scale, ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useModel, useTeam } from "@/lib/hooks";
import { useQueryParam } from "@/lib/useQuery";
import { inr, inrc } from "@/lib/format";
import { fmtDay, fmtDayTime, fmtRelative, toLocalInput, parseLocalInput } from "@/lib/time";
import { PAY_STATE, RISK } from "@/lib/labels";
import { Avatar, Badge, Button, Card, CardHeader, Input, Segmented, Stat, cn } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlay";
import { ReceiptDialog } from "@/components/domain/ReceiptDialog";

type Filter = "all" | "outstanding" | "overdue" | "partial" | "after_cutoff" | "paid";

export default function CollectionsPage() {
  const m = useModel();
  const db = useStore((s) => s.db);
  const openDeal = useStore((s) => s.openDeal);
  const updateInvoice = useStore((s) => s.updateInvoice);
  const reverseReceipt = useStore((s) => s.reverseReceipt);
  const team = useTeam();
  const focus = useQueryParam("focus");
  const [filter, setFilter] = useState<Filter>("outstanding");
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [reverse, setReverse] = useState<string | null>(null);
  const [revTxn, setRevTxn] = useState("");
  const [revAt, setRevAt] = useState(toLocalInput(db.settings.now));

  const invs = useMemo(() => {
    const live = m.invoices.filter((i) => (filter === "all" ? true : i.status !== "void"));
    const f = live.filter((i) =>
      filter === "outstanding" ? i.outstandingInr > 0 : filter === "overdue" ? i.overdueDays > 0 : filter === "partial" ? i.payState === "partial" : filter === "after_cutoff" ? !i.dueBeforeCutoff && i.outstandingInr > 0 : filter === "paid" ? i.payState === "paid" || i.payState === "overpaid" : true,
    );
    return f.sort((a, b) => (focus && a.id === focus ? -1 : focus && b.id === focus ? 1 : 0) || a.dueAt.localeCompare(b.dueAt));
  }, [m.invoices, filter, focus]);

  const counts: Record<Filter, number> = {
    all: m.invoices.length,
    outstanding: m.invoices.filter((i) => i.status !== "void" && i.outstandingInr > 0).length,
    overdue: m.invoices.filter((i) => i.status !== "void" && i.overdueDays > 0).length,
    partial: m.invoices.filter((i) => i.payState === "partial").length,
    after_cutoff: m.invoices.filter((i) => i.status !== "void" && !i.dueBeforeCutoff && i.outstandingInr > 0).length,
    paid: m.invoices.filter((i) => i.payState === "paid" || i.payState === "overpaid").length,
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Cleared before cutoff" icon={<Banknote />} tone="good" value={m.kpis.clearedInr} format={inr} sub={<>{m.kpis.receiptsCounted} credits counted{m.kpis.reversalsInr ? ` · reversals ${inrc(m.kpis.reversalsInr)}` : ""}</>} />
        <Stat label="Outstanding, due before cutoff" icon={<Clock3 />} tone="info" value={m.kpis.outstandingDueBeforeCutoffInr} format={inr} sub={<>On issued invoices · expected {inrc(m.forecast.expectedSignedInr)} after collection risk</>} />
        <Stat label="Overdue" icon={<CircleAlert />} tone="bad" value={m.kpis.overdueInr} format={inr} sub={<>{m.kpis.overdueCount} invoice{m.kpis.overdueCount === 1 ? "" : "s"} past due</>} />
        <Stat label="Due after cutoff" icon={<FileWarning />} tone="warn" value={m.kpis.scheduledAfterCutoffInr} format={inr} sub={<>Excluded from the KPI · late cash received {inrc(m.kpis.lateCashInr)}</>} />
      </div>

      <Card data-tour="invoices" className="overflow-hidden">
        <CardHeader
          icon={<ReceiptText />}
          title="Invoices"
          description="Every signed deal is invoiced on its payment schedule. Status, risk and collection probability are computed from bank credits."
          actions={<Button variant="primary" size="sm" icon={<Banknote className="size-3.5" />} onClick={() => setReceiptOpen(true)}>Record bank credit</Button>}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            size="xs"
            options={(["outstanding", "overdue", "partial", "after_cutoff", "paid", "all"] as Filter[]).map((k) => ({ value: k, label: <span>{{ outstanding: "Outstanding", overdue: "Overdue", partial: "Part-paid", after_cutoff: "After cutoff", paid: "Paid", all: "All" }[k]} <span className="num ml-0.5 text-ink-3">{counts[k]}</span></span> }))}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-[12.5px]">
            <thead>
              <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
                {["Invoice", "Sponsor", "Tranche", "Amount", "Paid", "Outstanding", "Due", "Status", "Accepted", "Collect prob.", ""].map((h, i) => (
                  <th key={h + i} className={cn("whitespace-nowrap px-4 py-2 font-medium", [3, 4, 5, 9].includes(i) && "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invs.map((i) => (
                <tr key={i.id} className={cn("border-b border-line transition-colors last:border-0 hover:bg-hover", i.status === "void" && "opacity-50", focus === i.id && "bg-accent-soft")}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11.5px] text-ink-2">{i.id}</td>
                  <td className="px-4 py-2.5">
                    <button onClick={() => openDeal(i.dealId)} className="flex items-center gap-2 text-left">
                      <Avatar name={team.name(i.ownerId)} size="xs" />
                      <span className="font-medium text-ink hover:underline hover:decoration-line-3 hover:underline-offset-2">{i.accountName}</span>
                    </button>
                  </td>
                  <td className="px-4 py-2.5 capitalize text-ink-2">{i.tranche}</td>
                  <td className="num px-4 py-2.5 text-right text-ink">{inr(i.amountInr)}</td>
                  <td className="num px-4 py-2.5 text-right text-ink-2">{i.paidInr ? inr(i.paidInr) : "—"}</td>
                  <td className={cn("num px-4 py-2.5 text-right font-medium", i.outstandingInr ? "text-ink" : "text-ink-3")}>{i.outstandingInr ? inr(i.outstandingInr) : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <div className={cn(!i.dueBeforeCutoff && "text-bad", i.overdueDays > 0 && "text-bad")}>{fmtDay(i.dueAt)}</div>
                    <div className="text-[11px] text-ink-3">{i.overdueDays > 0 ? `${i.overdueDays}d overdue` : i.outstandingInr ? fmtRelative(i.dueAt, db.settings.now) : ""}{i.originalDueAt && i.originalDueAt !== i.dueAt ? ` · was ${fmtDay(i.originalDueAt)}` : ""}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-1 whitespace-nowrap">
                      <Badge tone={PAY_STATE[i.payState].tone}>{PAY_STATE[i.payState].label}</Badge>
                      {i.status !== "void" && i.outstandingInr > 0 && <Badge tone={RISK[i.risk].tone}>{RISK[i.risk].label}</Badge>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[12px] text-ink-3">
                    {i.acceptedAt ? fmtDay(i.acceptedAt) : "—"}
                    {i.writtenDateAt && <div className="text-good">written date</div>}
                  </td>
                  <td className="num px-4 py-2.5 text-right text-ink-2">{i.outstandingInr ? `${Math.round(i.collectProbability * 100)}%` : "—"}</td>
                  <td className="px-4 py-2.5 text-right">
                    {i.status !== "void" && i.outstandingInr > 0 && (
                      <div className="flex justify-end gap-1">
                        {!i.acceptedAt && <Button size="xs" variant="ghost" onClick={() => { updateInvoice(i.id, { acceptedAt: db.settings.now }); toast.success(`${i.id} marked accepted`); }}>Accepted</Button>}
                        <Button size="xs" variant="secondary" onClick={() => setReceiptFor(i.id)}>Record</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {invs.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-[12.5px] text-ink-3">No invoices in this view.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card data-tour="ledger" className="overflow-hidden">
          <CardHeader icon={<Landmark />} title="Bank credit ledger" description="Deduplicated by transaction ID. Credits after the simulated now or at/after the cutoff don't count toward the KPI." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[12.5px]">
              <thead>
                <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
                  {["Receipt", "Transaction ID", "Invoice", "Credited", "Amount", "KPI", ""].map((h, i) => (
                    <th key={h + i} className={cn("whitespace-nowrap px-4 py-2 font-medium", i === 4 && "text-right")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...m.ledger].sort((a, b) => b.creditedAt.localeCompare(a.creditedAt) || b.id.localeCompare(a.id)).map((r) => (
                  <tr key={r.id} className={cn("border-b border-line last:border-0", r.duplicateOfTxn && "opacity-60", focus === r.id && "bg-accent-soft")}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11.5px] text-ink-2">{r.id}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11.5px] text-ink-2">{r.txnId}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11.5px] text-ink-3">{r.invoiceId}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{fmtDayTime(r.creditedAt)}</td>
                    <td className={cn("num px-4 py-2.5 text-right font-medium", r.amountInr < 0 ? "text-bad" : "text-ink")}>{inr(r.amountInr)}</td>
                    <td className="px-4 py-2.5">
                      {r.duplicateOfTxn ? <Badge tone="warn">Ignored · duplicate of {r.duplicateOfId}</Badge> : r.futureDated ? <Badge>Not yet credited</Badge> : r.beforeCutoff ? <Badge tone="good">Counted</Badge> : <Badge tone="bad">Late cash</Badge>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {r.counted && r.kind === "credit" && (
                        <Button size="xs" variant="ghost" icon={<RotateCcw className="size-3" />} onClick={() => { setReverse(r.id); setRevTxn(""); setRevAt(toLocalInput(db.settings.now)); }}>
                          Reverse
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card data-tour="cash-rules" className="flex flex-col">
          <CardHeader icon={<ShieldCheck />} tone="good" title="How cash is counted" description="The cash-counting rules, enforced in code and covered by tests." />
          <ul className="space-y-2.5 px-4 pb-4 text-[12.5px] leading-relaxed text-ink-2">
            {[
              ["Strict cutoff", "Only funds credited before 17 Apr 2027 09:30:00 IST count. A credit at 09:30 exactly is late."],
              ["Once per transaction", "Bank-feed retries with the same transaction ID are ignored (see the Shadowfax import)."],
              ["Partial payments", "Part-payments count; the remainder stays outstanding with its own risk."],
              ["Reversals", "Returns and reversals net against cleared cash."],
              ["Not cash", "Signed value, issued invoices, promises and in-kind support never count."],
              ["No future credits", "A credit can't be recorded after the simulated now — move the clock first."],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-2.5">
                <Scale className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                <span><span className="font-medium text-ink">{t}.</span> {d}</span>
              </li>
            ))}
          </ul>
          {/* The rules applied to this campaign so far (pinned to the bottom of the card). */}
          <div className="border-t border-line bg-panel-2/60 px-4 py-3" style={{ marginTop: "auto" }}>
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Applied so far</div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
              {[
                ["Credits counted", String(m.kpis.receiptsCounted)],
                ["Duplicates ignored", m.kpis.duplicates.count ? `${m.kpis.duplicates.count} · ${inrc(m.kpis.duplicates.amountInr)}` : "0"],
                ["Late cash (not counted)", inrc(m.kpis.lateCashInr)],
                ["Reversals", inrc(m.kpis.reversalsInr)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-2">
                  <span className="text-ink-3">{k}</span>
                  <span className="num font-medium text-ink">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <ReceiptDialog open={receiptOpen || !!receiptFor} onOpenChange={(v) => { if (!v) { setReceiptOpen(false); setReceiptFor(null); } }} invoiceId={receiptFor ?? undefined} />
      <Modal
        open={!!reverse}
        onOpenChange={(v) => !v && setReverse(null)}
        title={`Reverse ${reverse}`}
        description="Records a negative credit (bank return or reversal) that nets against cleared cash."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReverse(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                const at = parseLocalInput(revAt) ?? db.settings.now;
                const r = reverseReceipt(reverse!, revTxn.trim(), at);
                if (!r.ok) toast.error("Reversal not recorded", { description: r.errors[0] });
                else {
                  toast.success("Reversal recorded", { description: "Cleared cash reduced." });
                  setReverse(null);
                }
              }}
            >
              Record reversal
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[12px] font-medium text-ink-2">Reversal transaction ID<Input className="mt-1.5 font-mono text-[12px]" value={revTxn} onChange={(e) => setRevTxn(e.target.value)} placeholder="e.g. RTN-27031501" /></label>
          <label className="block text-[12px] font-medium text-ink-2">Reversed at (IST)<Input className="mt-1.5" type="datetime-local" value={revAt} onChange={(e) => setRevAt(e.target.value)} /></label>
        </div>
      </Modal>
    </div>
  );
}
