/**
 * Parser for the supplied sponsor workbook (and any modified copy a reviewer uploads).
 * Runs in Node (build script) and in the browser (Data & settings → upload).
 */
import * as XLSX from "xlsx";
import type { HistoryDataset } from "../types";
import { fromMs, IST_OFFSET_MS, normalize } from "../time";

type Row = Record<string, unknown>;

interface TableSpec {
  key: keyof Pick<
    HistoryDataset,
    "targets" | "brands" | "contacts" | "campaigns" | "interactions" | "qualification" | "opportunities" | "opportunityHistory" | "activations"
  >;
  sheet: string[];
  idField: string;
  required: string[];
  numeric?: string[];
}

const TABLES: TableSpec[] = [
  { key: "targets", sheet: ["targets"], idField: "effective_at", required: ["effective_at", "qualified_brands_goal", "confirmed_partnerships_goal", "target_version"], numeric: ["qualified_brands_goal", "confirmed_partnerships_goal"] },
  { key: "brands", sheet: ["brands"], idField: "brand_id", required: ["brand_name", "industry", "owner_name", "created_at", "brand_id", "owner_id"] },
  { key: "contacts", sheet: ["sponsor contacts", "contacts", "sponsor_contacts"], idField: "contact_id", required: ["contact_name", "job_title", "brand_name", "created_at", "contact_id", "brand_id"] },
  { key: "campaigns", sheet: ["sponsor campaigns", "sponsor_campaigns", "campaigns"], idField: "sponsor_campaign_id", required: ["campaign_name", "channel", "objective", "audience", "owner_name", "planned_start_at", "planned_end_at", "created_at", "sponsor_campaign_id", "owner_id"] },
  { key: "interactions", sheet: ["sponsor interactions", "sponsor_interactions", "interactions"], idField: "interaction_id", required: ["brand_name", "campaign_name", "channel", "event_type", "outcome", "occurred_at", "interaction_id", "attempt_id", "brand_id", "contact_id", "sponsor_campaign_id"] },
  { key: "qualification", sheet: ["brand qualification", "brand_qualification", "brand_qualification_history", "qualification"], idField: "history_id", required: ["brand_name", "qualification_status", "effective_at", "history_id", "brand_id"] },
  { key: "opportunities", sheet: ["partner opportunities", "partner_opportunities", "opportunities"], idField: "opportunity_id", required: ["opportunity_name", "brand_name", "originating_campaign_name", "support_type", "created_at", "opportunity_id", "brand_id", "sponsor_campaign_id"] },
  { key: "opportunityHistory", sheet: ["opportunity history", "opportunity_history"], idField: "history_id", required: ["opportunity_name", "brand_name", "stage", "effective_at", "history_id", "opportunity_id", "brand_id"], numeric: ["proposed_value_inr", "confirmed_value_inr"] },
  { key: "activations", sheet: ["sponsor activations", "sponsor_activations", "activations"], idField: "activation_id", required: ["brand_name", "opportunity_name", "linked_at", "activation_id", "brand_id", "opportunity_id"] },
];

const isDateField = (f: string) => f.endsWith("_at") || f === "history_start" || f === "history_end";

/** Excel serial (IST wall time) -> IST ISO string. */
function serialToIst(serial: number): string {
  const wallMs = Math.round((serial - 25569) * 86_400_000 / 1000) * 1000;
  return fromMs(wallMs - IST_OFFSET_MS);
}

function toIsoIst(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return serialToIst(v);
  if (v instanceof Date) return fromMs(v.getTime());
  const s = String(v).trim();
  if (!s) return null;
  // Strings without an offset are IST wall time.
  const hasOffset = /([+-]\d{2}:?\d{2}|Z)$/.test(s);
  const iso = hasOffset ? s : `${s.replace(" ", "T")}${s.length <= 10 ? "T00:00:00" : ""}+05:30`;
  return normalize(iso);
}

function cleanString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/�/g, "–").trim();
  return s === "" ? null : s;
}

function findSheet(wb: XLSX.WorkBook, names: string[]): XLSX.WorkSheet | null {
  const lower = new Map(wb.SheetNames.map((n) => [n.trim().toLowerCase(), n]));
  for (const n of names) {
    const hit = lower.get(n);
    if (hit) return wb.Sheets[hit];
  }
  return null;
}

function sheetRows(ws: XLSX.WorkSheet): Row[] {
  const rows = XLSX.utils.sheet_to_json<Row>(ws, { raw: true, defval: null });
  return rows.filter((r) => Object.values(r).some((v) => v !== null && v !== ""));
}

function normalizeRow(r: Row, numeric: string[] = []): Row {
  const out: Row = {};
  for (const [k0, v] of Object.entries(r)) {
    const k = k0.trim();
    if (isDateField(k)) out[k] = toIsoIst(v);
    else if (numeric.includes(k)) out[k] = v === null || v === "" ? null : Number(v);
    else if (typeof v === "boolean" || typeof v === "number") out[k] = v;
    else out[k] = cleanString(v);
  }
  return out;
}

/** FNV-1a 32-bit over a canonical JSON string. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export class WorkbookError extends Error {}

export function parseWorkbook(data: ArrayBuffer | Uint8Array, sourceName: string): HistoryDataset {
  const wb = XLSX.read(data, { type: "array", cellDates: false });
  const notes: string[] = [];
  const problems: string[] = [];

  const readme = (() => {
    const ws = findSheet(wb, ["read me", "readme", "read_me"]);
    return ws ? sheetRows(ws).map((r) => ({ topic: cleanString(r.topic) ?? "", description: cleanString(r.description) ?? "" })) : [];
  })();
  const fieldGuide = (() => {
    const ws = findSheet(wb, ["field guide", "field_guide"]);
    return ws
      ? sheetRows(ws).map((r) => ({
          source_table: cleanString(r.source_table) ?? "",
          field: cleanString(r.field) ?? "",
          data_type: cleanString(r.data_type) ?? "",
          meaning: cleanString(r.meaning) ?? "",
        }))
      : [];
  })();

  const eventWs = findSheet(wb, ["event"]);
  if (!eventWs) problems.push("Missing sheet: Event");
  const eventRow = eventWs ? normalizeRow(sheetRows(eventWs)[0] ?? {}) : {};

  const tables: Partial<Record<TableSpec["key"], Row[]>> = {};
  for (const spec of TABLES) {
    const ws = findSheet(wb, spec.sheet);
    if (!ws) {
      problems.push(`Missing sheet: ${spec.sheet[0]}`);
      continue;
    }
    const raw = sheetRows(ws).map((r) => normalizeRow(r, spec.numeric));
    const cols = new Set(raw.length ? Object.keys(raw[0]) : []);
    const missing = spec.required.filter((c) => !cols.has(c));
    if (missing.length) problems.push(`Sheet "${spec.sheet[0]}" is missing columns: ${missing.join(", ")}`);

    // Exact duplicates (import retries) are removed; same ID with a different payload is kept once and flagged.
    const seen = new Map<string, string>();
    const kept: Row[] = [];
    let exact = 0;
    let conflicts = 0;
    for (const r of raw) {
      const id = String(r[spec.idField] ?? "");
      const payload = JSON.stringify(r);
      if (id && seen.has(id)) {
        if (seen.get(id) === payload) exact++;
        else conflicts++;
        continue;
      }
      if (id) seen.set(id, payload);
      kept.push(r);
    }
    tables[spec.key] = kept;
    notes.push(
      `${spec.sheet[0]}: ${raw.length} rows read, ${kept.length} kept` +
        (exact ? `, ${exact} exact duplicate${exact > 1 ? "s" : ""} removed (import retry)` : "") +
        (conflicts ? `, ${conflicts} conflicting duplicate ID${conflicts > 1 ? "s" : ""} (first kept)` : ""),
    );
  }

  if (problems.length) throw new WorkbookError(problems.join("\n"));

  const event = {
    event_name: String(eventRow.event_name ?? "CampusFest 2025"),
    history_start: String(eventRow.history_start ?? ""),
    history_end: String(eventRow.history_end ?? ""),
    event_starts_at: String(eventRow.event_starts_at ?? ""),
    event_ends_at: String(eventRow.event_ends_at ?? ""),
    timezone: String(eventRow.timezone ?? "Asia/Kolkata"),
    currency: String(eventRow.currency ?? "INR"),
    fictional: Boolean(eventRow.fictional ?? true),
  };
  if (!event.event_starts_at) throw new WorkbookError("Event sheet has no event_starts_at value.");

  const body = {
    event,
    targets: tables.targets ?? [],
    brands: tables.brands ?? [],
    contacts: tables.contacts ?? [],
    campaigns: tables.campaigns ?? [],
    interactions: tables.interactions ?? [],
    qualification: tables.qualification ?? [],
    opportunities: tables.opportunities ?? [],
    opportunityHistory: tables.opportunityHistory ?? [],
    activations: tables.activations ?? [],
  };

  return {
    sourceName,
    isOriginal: false,
    importedAt: new Date().toISOString(),
    fingerprint: fingerprint(JSON.stringify(body)),
    readme,
    fieldGuide,
    importNotes: notes,
    ...(body as unknown as Omit<HistoryDataset, "sourceName" | "isOriginal" | "importedAt" | "fingerprint" | "readme" | "fieldGuide" | "importNotes">),
  };
}
