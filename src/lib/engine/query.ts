/**
 * A small, safe query engine over arrays of flat records. Used by the copilot's
 * `query_records` / `query_history` tools so unfamiliar questions are answered from data,
 * not from the model's memory.
 */
export type Op =
  | "eq" | "neq" | "gt" | "gte" | "lt" | "lte"
  | "contains" | "not_contains" | "in" | "not_in" | "exists" | "not_exists";

export interface Filter {
  field: string;
  op: Op;
  value?: unknown;
}

export interface Metric {
  op: "count" | "count_distinct" | "sum" | "avg" | "median" | "min" | "max";
  field?: string;
  as?: string;
}

export interface Query {
  filters?: Filter[];
  groupBy?: string[];
  metrics?: Metric[];
  sort?: { field: string; dir?: "asc" | "desc" };
  limit?: number;
  fields?: string[];
}

export type Rec = Record<string, unknown>;

const ISO_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+)?([+-]\d{2}:\d{2}|Z)?$/;

function asComparable(v: unknown): number | string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const s = String(v);
  if (ISO_RE.test(s)) {
    const withTz = s.length === 10 ? `${s}T00:00:00+05:30` : /([+-]\d{2}:\d{2}|Z)$/.test(s) ? s : `${s}+05:30`;
    const ms = Date.parse(withTz);
    if (!Number.isNaN(ms)) return ms;
  }
  const n = Number(s);
  if (s.trim() !== "" && !Number.isNaN(n)) return n;
  return s.toLowerCase();
}

function cmp(a: unknown, b: unknown): number {
  const x = asComparable(a);
  const y = asComparable(b);
  if (x === null && y === null) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  if (typeof x === "number" && typeof y === "number") return x - y;
  return String(x).localeCompare(String(y));
}

function matches(r: Rec, f: Filter): boolean {
  const v = r[f.field];
  switch (f.op) {
    case "exists":
      return v !== null && v !== undefined && v !== "";
    case "not_exists":
      return v === null || v === undefined || v === "";
    case "eq":
      return cmp(v, f.value) === 0;
    case "neq":
      return cmp(v, f.value) !== 0;
    case "gt":
      return v !== null && v !== undefined && cmp(v, f.value) > 0;
    case "gte":
      return v !== null && v !== undefined && cmp(v, f.value) >= 0;
    case "lt":
      return v !== null && v !== undefined && cmp(v, f.value) < 0;
    case "lte":
      return v !== null && v !== undefined && cmp(v, f.value) <= 0;
    case "contains":
      return String(v ?? "").toLowerCase().includes(String(f.value ?? "").toLowerCase());
    case "not_contains":
      return !String(v ?? "").toLowerCase().includes(String(f.value ?? "").toLowerCase());
    case "in": {
      const list = Array.isArray(f.value) ? f.value : String(f.value ?? "").split(",");
      return list.some((x) => cmp(v, typeof x === "string" ? x.trim() : x) === 0);
    }
    case "not_in": {
      const list = Array.isArray(f.value) ? f.value : String(f.value ?? "").split(",");
      return !list.some((x) => cmp(v, typeof x === "string" ? x.trim() : x) === 0);
    }
    default:
      return true;
  }
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Linear-interpolation quantile (same as pandas / Excel QUARTILE.INC). */
export function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

function aggregate(rows: Rec[], m: Metric): number | null {
  if (m.op === "count") return m.field ? rows.filter((r) => r[m.field!] !== null && r[m.field!] !== undefined).length : rows.length;
  if (!m.field) return null;
  if (m.op === "count_distinct") return new Set(rows.map((r) => r[m.field!]).filter((v) => v !== null && v !== undefined)).size;
  const xs = rows.map((r) => Number(r[m.field!])).filter((n) => Number.isFinite(n));
  if (!xs.length) return null;
  switch (m.op) {
    case "sum":
      return xs.reduce((a, b) => a + b, 0);
    case "avg":
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    case "median":
      return median(xs);
    case "min":
      return Math.min(...xs);
    case "max":
      return Math.max(...xs);
  }
  return null;
}

export interface QueryResult {
  matched: number;
  rows?: Rec[];
  groups?: Rec[];
  truncated: boolean;
  fieldsAvailable: string[];
}

export function runQuery(all: Rec[], q: Query, hardLimit = 60): QueryResult {
  const fieldsAvailable = all.length ? Object.keys(all[0]) : [];
  const unknown = [
    ...(q.filters ?? []).map((f) => f.field),
    ...(q.groupBy ?? []),
    ...(q.metrics ?? []).map((m) => m.field).filter(Boolean),
  ].filter((f) => f && all.length && !fieldsAvailable.includes(f as string));
  if (unknown.length) {
    throw new Error(`Unknown field(s): ${[...new Set(unknown)].join(", ")}. Available: ${fieldsAvailable.join(", ")}`);
  }
  const filtered = all.filter((r) => (q.filters ?? []).every((f) => matches(r, f)));
  const limit = Math.min(q.limit ?? 25, hardLimit);

  if (q.groupBy?.length || q.metrics?.length) {
    const metrics = q.metrics?.length ? q.metrics : [{ op: "count" as const }];
    const keyOf = (r: Rec) => JSON.stringify((q.groupBy ?? []).map((g) => r[g] ?? null));
    const buckets = new Map<string, Rec[]>();
    for (const r of filtered) {
      const k = keyOf(r);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(r);
    }
    let groups: Rec[] = [...buckets.entries()].map(([k, rs]) => {
      const keys = JSON.parse(k) as unknown[];
      const g: Rec = {};
      (q.groupBy ?? []).forEach((f, i) => (g[f] = keys[i]));
      for (const m of metrics) g[m.as ?? (m.field ? `${m.op}_${m.field}` : m.op)] = aggregate(rs, m);
      return g;
    });
    if (q.sort) groups = groups.sort((a, b) => cmp(a[q.sort!.field], b[q.sort!.field]) * (q.sort!.dir === "asc" ? 1 : -1));
    return { matched: filtered.length, groups: groups.slice(0, limit), truncated: groups.length > limit, fieldsAvailable };
  }

  let rows = filtered;
  if (q.sort) rows = [...rows].sort((a, b) => cmp(a[q.sort!.field], b[q.sort!.field]) * (q.sort!.dir === "asc" ? 1 : -1));
  const projected = rows.slice(0, limit).map((r) => {
    if (!q.fields?.length) return r;
    const o: Rec = {};
    for (const f of q.fields) o[f] = r[f];
    return o;
  });
  return { matched: filtered.length, rows: projected, truncated: rows.length > limit, fieldsAvailable };
}
