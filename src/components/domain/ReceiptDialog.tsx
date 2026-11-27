"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CircleCheck } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { invoiceViews, validateReceipt } from "@/lib/engine/collections";
import { inr } from "@/lib/format";
import { parseLocalInput, toLocalInput, fmtDay } from "@/lib/time";
import type { Receipt } from "@/lib/types";
import { Modal } from "@/components/ui/overlay";
import { Button, Field, Input, Select, cn } from "@/components/ui/primitives";

export function ReceiptDialog({ open, onOpenChange, invoiceId }: { open: boolean; onOpenChange: (v: boolean) => void; invoiceId?: string }) {
  const db = useStore((s) => s.db);
  const record = useStore((s) => s.recordReceipt);
  const invs = useMemo(() => invoiceViews(db).filter((i) => i.status !== "void"), [db]);
  const [inv, setInv] = useState(invoiceId ?? "");
  const [amount, setAmount] = useState("");
  const [txn, setTxn] = useState("");
  const [at, setAt] = useState(toLocalInput(db.settings.now));
  const [method, setMethod] = useState<Receipt["method"]>("NEFT");

  // Reset the form each time the dialog opens (or is pointed at another invoice) — done during
  // render when the key changes, React's alternative to a resetting effect.
  const openKey = open ? `open:${invoiceId ?? ""}` : "closed";
  const [seenKey, setSeenKey] = useState("closed");
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (open) {
      const target = invs.find((i) => i.id === invoiceId) ?? invs.find((i) => i.outstandingInr > 0);
      setInv(target?.id ?? "");
      setAmount(target ? String(target.outstandingInr) : "");
      setTxn("");
      setAt(toLocalInput(db.settings.now));
      setMethod("NEFT");
    }
  }

  const creditedAt = parseLocalInput(at) ?? db.settings.now;
  const check = useMemo(() => (inv ? validateReceipt(db, { invoiceId: inv, amountInr: Number(amount), txnId: txn, creditedAt, method }) : null), [db, inv, amount, txn, creditedAt, method]);
  const selected = invs.find((i) => i.id === inv);
  // An empty transaction ID is the normal starting state, not an error: show it as a neutral hint
  // (the Record button stays disabled) and keep red for real problems such as duplicates.
  const awaitingTxn = !txn.trim();
  const blocking = (check?.errors ?? []).filter((e) => !(awaitingTxn && e.startsWith("A bank transaction ID is required")));

  const submit = () => {
    const r = record({ invoiceId: inv, amountInr: Number(amount), txnId: txn, creditedAt, method }, "user");
    if (!r.ok) {
      toast.error("Receipt not recorded", { description: r.errors[0] });
      return;
    }
    toast.success(`${inr(Number(amount))} recorded on ${inv}`, { description: check?.effect.beforeCutoff ? "Cleared cash updated." : "After the cutoff — stored as late cash, excluded from the KPI." });
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Record bank credit"
      description="Simulated receipt. Counts once per transaction ID and only if credited before 17 Apr 09:30 IST."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!check?.ok}>Record credit</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Invoice">
          <Select value={inv} onChange={(e) => { setInv(e.target.value); const t = invs.find((i) => i.id === e.target.value); if (t) setAmount(String(t.outstandingInr)); }}>
            <option value="" disabled>Select an invoice</option>
            {invs.map((i) => (
              <option key={i.id} value={i.id}>
                {i.id} · {i.accountName} · {i.tranche} · outstanding {inr(i.outstandingInr)} · due {fmtDay(i.dueAt)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)" hint={selected ? `Outstanding ${inr(selected.outstandingInr)}` : undefined}>
            <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} />
          </Field>
          <Field label="Method">
            <Select value={method} onChange={(e) => setMethod(e.target.value as Receipt["method"])}>
              {["NEFT", "RTGS", "IMPS", "UPI", "Cheque"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bank transaction ID" hint="Used to deduplicate bank-feed imports">
            <Input value={txn} onChange={(e) => setTxn(e.target.value)} placeholder="e.g. HDFC-NEFT-27031518001" className="font-mono text-[12px]" />
          </Field>
          <Field label="Credited at (IST)">
            <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </Field>
        </div>
        {check && (txn || amount) && (
          <div className={cn("rounded-lg border px-3 py-2.5 text-[12.5px]", blocking.length ? "border-bad/25 bg-bad/[0.06]" : awaitingTxn ? "border-line-2 bg-panel-2" : check.effect.beforeCutoff ? "border-good/25 bg-good/[0.06]" : "border-warn/25 bg-warn/[0.06]")}>
            {blocking.map((e) => (
              <div key={e} className="flex gap-2 text-bad">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>{e}</span>
              </div>
            ))}
            {!blocking.length && (
              <div className={cn("flex gap-2", awaitingTxn ? "text-ink-2" : "text-ink")}>
                <CircleCheck className={cn("mt-0.5 size-3.5 shrink-0", awaitingTxn ? "text-ink-3" : check.effect.beforeCutoff ? "text-good" : "text-warn")} />
                <span>
                  {check.effect.beforeCutoff ? (
                    <>{awaitingTxn ? "Once recorded, cleared" : "Cleared"} cash increases by <b className="num">{inr(check.effect.kpiDeltaInr)}</b>.</>
                  ) : (
                    <>{awaitingTxn ? "Once recorded, it is stored" : "Recorded"} as late cash; the KPI does not change.</>
                  )}{" "}
                  Outstanding after: <span className="num">{inr(check.effect.outstandingAfterInr)}</span>.
                  {awaitingTxn && <span className="mt-1 block text-[12px] text-ink-3">Add the bank transaction ID to record it.</span>}
                </span>
              </div>
            )}
            {check.warnings.map((w) => (
              <div key={w} className="mt-1 pl-5.5 text-[12px] text-warn">{w}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
