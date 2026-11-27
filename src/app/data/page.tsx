"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { BookMarked, Cpu, Database, Download, FileSpreadsheet, FileUp, RotateCcw, ShieldCheck, SlidersHorizontal, Upload } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { parseWorkbook, WorkbookError } from "@/lib/workbook/parse";
import { ORIGINAL_FINGERPRINT, ORIGINAL_XLSX_URL } from "@/lib/workbook/original";
import { historySnapshot, openingSnapshot } from "@/lib/engine/history";
import { REGISTER } from "@/lib/plan";
import { inrc } from "@/lib/format";
import type { HistoryDataset, ModelSettings } from "@/lib/types";
import { Badge, Button, Card, CardHeader, Field, Input, cn } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlay";

const DEFAULT_MODEL: ModelSettings = {
  stageProbability: { proposal_sent: 0.4, negotiating: 0.65, on_hold: 0.15 },
  collectProbability: { writtenDate: 0.95, accepted: 0.88, issued: 0.75, overdueShort: 0.7, overdueLong: 0.45, futureSchedule: 0.9 },
  stallDays: 7,
  tightDueDays: 2,
};

export default function DataPage() {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <WorkbookCard />
        <LiveDataCard />
      </div>
      <ModelCard />
      <RegisterCard />
      <ArchitectureCard />
    </div>
  );
}

function WorkbookCard() {
  const history = useStore((s) => s.history);
  const setHistory = useStore((s) => s.setHistory);
  const resetHistory = useStore((s) => s.resetHistory);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<HistoryDataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (f: File) => {
    setBusy(true);
    setError(null);
    try {
      const ds = parseWorkbook(new Uint8Array(await f.arrayBuffer()), f.name);
      ds.isOriginal = ds.fingerprint === ORIGINAL_FINGERPRINT;
      setPending(ds);
    } catch (e) {
      setError(e instanceof WorkbookError ? e.message : `Could not read the file: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const cur = history ? historySnapshot(history, openingSnapshot(history)) : null;
  const nxt = pending ? historySnapshot(pending, openingSnapshot(pending)) : null;

  return (
    <Card data-tour="workbook">
      <CardHeader icon={<FileSpreadsheet />} title="2025 sponsor workbook" description="The original stays bundled and downloadable. Upload a modified copy to test changed data — every benchmark and the copilot switch to it." />
      <div className="space-y-3 px-4 pb-4">
        {history && (
          <div className="rounded-lg border border-line bg-inset px-3 py-2.5 text-[12.5px]">
            <div className="flex items-center gap-2">
              <span className="font-medium text-ink">{history.sourceName}</span>
              {history.isOriginal ? <Badge tone="good">Original</Badge> : <Badge tone="warn">Modified</Badge>}
            </div>
            <div className="mt-1 text-[11.5px] text-ink-3">
              {history.brands.length} brands · {history.interactions.length} interactions · {history.opportunities.length} opportunities · fingerprint {history.fingerprint}
            </div>
          </div>
        )}
        {error && <div className="whitespace-pre-line rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12.5px] text-bad">{error}</div>}
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
          <Button variant="primary" icon={<Upload className="size-3.5" />} onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? "Reading…" : "Upload workbook"}</Button>
          {history && !history.isOriginal && <Button variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={async () => { await resetHistory(); toast.success("Original workbook restored"); }}>Restore original</Button>}
          <a href={ORIGINAL_XLSX_URL} download="Sponsor Dataset 2025 (original).xlsx"><Button variant="ghost" icon={<Download className="size-3.5" />}>Download original</Button></a>
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-3">Parsed in your browser with the same parser used at build time: sheet and column validation, IST timestamps, exact-duplicate removal by stable ID. Nothing is uploaded to a server.</p>
      </div>
      <Modal
        open={!!pending}
        onOpenChange={(v) => !v && setPending(null)}
        title="Use this workbook?"
        description={pending?.isOriginal ? "This file is identical to the original." : "Compare the opening snapshot before switching."}
        width={620}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="primary" onClick={async () => { await setHistory(pending!); setPending(null); toast.success("Workbook loaded", { description: "Benchmarks and the copilot now use it." }); }}>Use workbook</Button>
          </>
        }
      >
        {pending && cur && nxt && (
          <div className="space-y-3">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-[11.5px] text-ink-3"><th className="pb-1.5 font-medium">At opening</th><th className="pb-1.5 text-right font-medium">Current</th><th className="pb-1.5 text-right font-medium">Uploaded</th></tr>
              </thead>
              <tbody>
                {[
                  ["Brands", cur.totals.brands, nxt.totals.brands],
                  ["Outreach attempts", cur.reach.outreachAttempts, nxt.reach.outreachAttempts],
                  ["Meetings held", cur.meetings.brandsHeld, nxt.meetings.brandsHeld],
                  ["Confirmed partnerships", cur.opportunities.confirmed.count, nxt.opportunities.confirmed.count],
                  ["Confirmed cash value", inrc(cur.opportunities.confirmed.cashValueInr), inrc(nxt.opportunities.confirmed.cashValueInr)],
                  ["Median cash deal", inrc(cur.dealStats.medianInr ?? 0), inrc(nxt.dealStats.medianInr ?? 0)],
                ].map(([k, a, b]) => (
                  <tr key={k as string} className="border-t border-line">
                    <td className="py-1.5 text-ink-2">{k}</td>
                    <td className="num py-1.5 text-right text-ink-3">{a}</td>
                    <td className={cn("num py-1.5 text-right font-medium", a !== b ? "text-warn" : "text-ink")}>{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="rounded-lg border border-line bg-inset px-3 py-2 text-[11.5px] leading-relaxed text-ink-3">
              {pending.importNotes.map((n) => <div key={n}>{n}</div>)}
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function LiveDataCard() {
  const exportJson = useStore((s) => s.exportJson);
  const importJson = useStore((s) => s.importJson);
  const resetDemo = useStore((s) => s.resetDemo);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const db = useStore((s) => s.db);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <Card>
      <CardHeader icon={<Database />} title="2027 campaign data" description="Simulated demo records, saved in this browser (IndexedDB). Every edit persists across reloads." />
      <div className="space-y-3 px-4 pb-4">
        <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
          {[["Accounts", db.accounts.length], ["Deals", db.deals.length], ["Invoices", db.invoices.length], ["Receipts", db.receipts.length], ["Tasks", db.tasks.length], ["Log entries", db.activity.length]].map(([k, v]) => (
            <div key={k as string} className="rounded-lg border border-line bg-inset py-2">
              <div className="num text-[16px] font-semibold text-ink">{v}</div>
              <div className="text-ink-3">{k}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Download className="size-3.5" />}
            onClick={() => {
              const blob = new Blob([exportJson()], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `campusfest-growth-center-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(a.href);
            }}
          >
            Export JSON
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = importJson(await f.text()); if (r.ok) toast.success("Data imported"); else toast.error("Import failed", { description: r.error }); if (fileRef.current) fileRef.current.value = ""; }} />
          <Button variant="secondary" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>Import JSON</Button>
          <Button variant="danger" icon={<RotateCcw className="size-3.5" />} onClick={() => setConfirm(true)}>Reset demo data</Button>
        </div>
        <p className="text-[11.5px] text-ink-3">{lastSavedAt ? `Last saved ${new Date(lastSavedAt).toLocaleTimeString("en-IN")}.` : "Saved automatically on every change."} Each browser keeps its own copy, so reviewers can test without affecting each other.</p>
      </div>
      <Modal open={confirm} onOpenChange={setConfirm} title="Reset demo data?" description="Replaces the 2027 records in this browser with the original simulated seed (15 Mar 2027)." footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { resetDemo(); setConfirm(false); toast.success("Demo data reset"); }}>Reset</Button></>}>
        <p className="text-[12.5px] text-ink-2">Chats and the 2025 workbook are kept.</p>
      </Modal>
    </Card>
  );
}

function ModelCard() {
  const model = useStore((s) => s.db.settings.model);
  const update = useStore((s) => s.updateModelSettings);
  const pctInput = (value: number, on: (v: number) => void) => (
    <div className="relative">
      <Input type="number" min={0} max={100} step={1} value={Math.round(value * 100)} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 100) on(v / 100); }} className="pr-7 text-right" />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-ink-3">%</span>
    </div>
  );
  return (
    <Card data-tour="assumptions">
      <CardHeader icon={<SlidersHorizontal />} title="Forecast model assumptions" description="Labelled assumptions, not facts. Change them and every forecast, gate, bet score and copilot answer recomputes." actions={<Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => { update(DEFAULT_MODEL); toast.success("Defaults restored"); }}>Restore defaults</Button>} />
      <div className="grid gap-5 border-t border-line px-4 py-4 lg:grid-cols-3">
        <div className="space-y-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Win probability by stage</div>
          <Field label="Proposal sent">{pctInput(model.stageProbability.proposal_sent, (v) => update({ stageProbability: { ...model.stageProbability, proposal_sent: v } }))}</Field>
          <Field label="Negotiating">{pctInput(model.stageProbability.negotiating, (v) => update({ stageProbability: { ...model.stageProbability, negotiating: v } }))}</Field>
          <Field label="On hold">{pctInput(model.stageProbability.on_hold, (v) => update({ stageProbability: { ...model.stageProbability, on_hold: v } }))}</Field>
        </div>
        <div className="space-y-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Collection probability (due before cutoff)</div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Written date">{pctInput(model.collectProbability.writtenDate, (v) => update({ collectProbability: { ...model.collectProbability, writtenDate: v } }))}</Field>
            <Field label="Accepted">{pctInput(model.collectProbability.accepted, (v) => update({ collectProbability: { ...model.collectProbability, accepted: v } }))}</Field>
            <Field label="Issued only">{pctInput(model.collectProbability.issued, (v) => update({ collectProbability: { ...model.collectProbability, issued: v } }))}</Field>
            <Field label="Future schedule">{pctInput(model.collectProbability.futureSchedule, (v) => update({ collectProbability: { ...model.collectProbability, futureSchedule: v } }))}</Field>
            <Field label="Overdue ≤7 days">{pctInput(model.collectProbability.overdueShort, (v) => update({ collectProbability: { ...model.collectProbability, overdueShort: v } }))}</Field>
            <Field label="Overdue >7 days">{pctInput(model.collectProbability.overdueLong, (v) => update({ collectProbability: { ...model.collectProbability, overdueLong: v } }))}</Field>
          </div>
        </div>
        <div className="space-y-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Diagnosis thresholds</div>
          <Field label="Stalled after (days without activity)">
            <Input type="number" min={1} max={30} value={model.stallDays} onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 30) update({ stallDays: v }); }} />
          </Field>
          <Field label="Tight if due within (days of cutoff)">
            <Input type="number" min={0} max={10} value={model.tightDueDays} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 10) update({ tightDueDays: v }); }} />
          </Field>
          <p className="text-[11.5px] leading-relaxed text-ink-3">Exclusive-slot contenders are normalised so one slot is never counted twice. Lines due at or after the cutoff always contribute ₹0.</p>
        </div>
      </div>
    </Card>
  );
}

function RegisterCard() {
  const tone = { fact: "good", assumption: "warn", simulated: "info", open: "bad" } as const;
  return (
    <Card data-tour="register" className="overflow-hidden">
      <CardHeader icon={<BookMarked />} title="Assumptions register" description="What is recorded fact, what is a planning assumption, what is simulated and what is still open. The copilot reads the same register." />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-[12.5px]">
          <thead>
            <tr className="border-y border-line bg-panel-2 text-left text-[11.5px] text-ink-3">
              <th className="px-4 py-2 font-medium">ID</th>
              <th className="px-4 py-2 font-medium">Type</th>
              <th className="px-4 py-2 font-medium">Topic</th>
              <th className="px-4 py-2 font-medium">Statement</th>
              <th className="px-4 py-2 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {REGISTER.map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-2.5 font-mono text-[11.5px] text-ink-3">{r.id}</td>
                <td className="px-4 py-2.5"><Badge tone={tone[r.kind]}>{r.kind}</Badge></td>
                <td className="px-4 py-2.5 font-medium text-ink">{r.topic}</td>
                <td className="px-4 py-2.5 leading-relaxed text-ink-2">{r.statement}</td>
                <td className="px-4 py-2.5 leading-relaxed text-ink-3">{r.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ArchitectureCard() {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader icon={<Cpu />} title="How the copilot works" />
        <ul className="space-y-2 px-4 pb-4 text-[12.5px] leading-relaxed text-ink-2">
          <li>Gemini runs behind a server route that holds the API key; the browser never sees it.</li>
          <li>The model calls 20 tools that run in your browser on the current records — the same engine as the dashboard — so answers reflect edits made seconds ago.</li>
          <li>All arithmetic happens in code (a calculator tool and the forecast engine), and answers cite record IDs.</li>
          <li>Tasks, updates and receipts are only proposed; each needs your confirmation before anything changes.</li>
        </ul>
      </Card>
      <Card>
        <CardHeader icon={<ShieldCheck />} tone="good" title="Data handling" />
        <ul className="space-y-2 px-4 pb-4 text-[12.5px] leading-relaxed text-ink-2">
          <li>2027 records live only in this browser. Export JSON to move them between machines.</li>
          <li>Copilot requests send the conversation and the tool results the model asked for — not the whole database.</li>
          <li>Real company names come from public research; all deal states, amounts and payments are simulated.</li>
        </ul>
      </Card>
    </div>
  );
}
