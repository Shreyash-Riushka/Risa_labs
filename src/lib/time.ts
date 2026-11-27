import type { ISODate } from "./types";

/** All campaign time is Asia/Kolkata (UTC+05:30, no DST). */
export const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY = 86_400_000;

const pad = (n: number, w = 2) => String(Math.trunc(n)).padStart(w, "0");

/** Build an IST timestamp: ist(2027, 4, 17, 9, 30) -> "2027-04-17T09:30:00+05:30". */
export function ist(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): ISODate {
  return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mm)}:${pad(ss)}+05:30`;
}

export function toMs(iso: ISODate | undefined | null): number {
  if (!iso) return NaN;
  return Date.parse(iso);
}

/** Format an epoch as an IST ISO string with an explicit offset. */
export function fromMs(ms: number): ISODate {
  const t = new Date(ms + IST_OFFSET_MS);
  return (
    `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}` +
    `T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}+05:30`
  );
}

/** Normalise any parseable timestamp to the canonical IST form. */
export function normalize(iso: ISODate): ISODate {
  const ms = toMs(iso);
  if (Number.isNaN(ms)) throw new Error(`Invalid timestamp: ${iso}`);
  return fromMs(ms);
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromMs(toMs(iso) + days * DAY);
}

export function addHours(iso: ISODate, hours: number): ISODate {
  return fromMs(toMs(iso) + hours * 3_600_000);
}

/** a - b in (fractional) days. */
export function diffDays(a: ISODate, b: ISODate): number {
  return (toMs(a) - toMs(b)) / DAY;
}

export const isBefore = (a: ISODate, b: ISODate) => toMs(a) < toMs(b);
export const isOnOrBefore = (a: ISODate, b: ISODate) => toMs(a) <= toMs(b);
export const isAfter = (a: ISODate, b: ISODate) => toMs(a) > toMs(b);

export function maxDate(...d: (ISODate | undefined)[]): ISODate | undefined {
  const xs = d.filter(Boolean) as ISODate[];
  if (!xs.length) return undefined;
  return xs.reduce((m, x) => (toMs(x) > toMs(m) ? x : m));
}

export interface ISTParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  dow: number; // 0 = Sunday
}

export function istParts(iso: ISODate): ISTParts {
  const t = new Date(toMs(iso) + IST_OFFSET_MS);
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    hh: t.getUTCHours(),
    mm: t.getUTCMinutes(),
    dow: t.getUTCDay(),
  };
}

export function startOfIstDay(iso: ISODate): ISODate {
  const p = istParts(iso);
  return ist(p.y, p.m, p.d);
}

export function endOfIstDay(iso: ISODate): ISODate {
  const p = istParts(iso);
  return ist(p.y, p.m, p.d, 23, 59, 59);
}

/** Monday 00:00 IST of the week containing iso. */
export function startOfIstWeek(iso: ISODate): ISODate {
  const p = istParts(iso);
  const back = (p.dow + 6) % 7;
  return addDays(ist(p.y, p.m, p.d), -back);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "15 Mar" */
export function fmtDay(iso?: ISODate | null): string {
  if (!iso) return "—";
  const p = istParts(iso);
  return `${p.d} ${MONTHS[p.m - 1]}`;
}

/** "15 Mar 2027" */
export function fmtDate(iso?: ISODate | null): string {
  if (!iso) return "—";
  const p = istParts(iso);
  return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

/** "15 Mar, 18:00" */
export function fmtDayTime(iso?: ISODate | null): string {
  if (!iso) return "—";
  const p = istParts(iso);
  return `${p.d} ${MONTHS[p.m - 1]}, ${pad(p.hh)}:${pad(p.mm)}`;
}

/** "Mon 15 Mar 2027, 18:00 IST" */
export function fmtLong(iso?: ISODate | null): string {
  if (!iso) return "—";
  const p = istParts(iso);
  return `${DOW[p.dow]} ${p.d} ${MONTHS[p.m - 1]} ${p.y}, ${pad(p.hh)}:${pad(p.mm)} IST`;
}

/** "in 3 days" / "2 days ago" / "today" relative to now (calendar days, IST). */
export function fmtRelative(iso: ISODate | undefined | null, now: ISODate): string {
  if (!iso) return "—";
  const days = Math.round(diffDays(startOfIstDay(iso), startOfIstDay(now)));
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** Countdown like "32d 15h". */
export function fmtCountdown(from: ISODate, to: ISODate): string {
  const ms = toMs(to) - toMs(from);
  if (ms <= 0) return "passed";
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / 3_600_000);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((ms % 3_600_000) / 60000)}m`;
}

/** Parse "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" (datetime-local input) as IST. */
export function parseLocalInput(v: string): ISODate | null {
  const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/);
  if (!m) {
    const ms = Date.parse(v);
    return Number.isNaN(ms) ? null : fromMs(ms);
  }
  return ist(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

/** Value for <input type="datetime-local">. */
export function toLocalInput(iso?: ISODate | null): string {
  if (!iso) return "";
  const p = istParts(iso);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.hh)}:${pad(p.mm)}`;
}

/** Value for <input type="date">. */
export function toDateInput(iso?: ISODate | null): string {
  if (!iso) return "";
  const p = istParts(iso);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** Wall-clock ISO for audit trails (real time, not simulated). */
export function realNow(): string {
  return new Date().toISOString();
}
