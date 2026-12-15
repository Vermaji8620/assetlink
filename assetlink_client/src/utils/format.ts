import clsx, { type ClassValue } from "clsx";

export const cn = (...v: ClassValue[]) => clsx(v);

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("en-US");

export const fmtUSD = (n: number, cents = false) => (cents ? usd2 : usd0).format(Math.round((n + Number.EPSILON) * 100) / 100);
export const fmtNum = (n: number) => num.format(n);
export const fmtCompact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `$${(n / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2)}M`;
  if (a >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return fmtUSD(n);
};
export const fmtPct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Parses yyyy-mm-dd as a local calendar date (no timezone drift). */
export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function fmtDate(s?: string) {
  if (!s) return "—";
  const d = s.length > 10 ? new Date(s) : parseDate(s);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
export function fmtDateTime(s: string) {
  const d = new Date(s);
  return `${fmtDate(s)} · ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}
export function fmtRelative(s: string) {
  const diff = Date.now() - new Date(s).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return fmtDate(s);
}
export const monthLabel = (s: string) => {
  const d = parseDate(s);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const shortMonth = (s: string) => {
  const d = parseDate(s);
  return `${MONTHS[d.getMonth()]} ’${String(d.getFullYear()).slice(2)}`;
};

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayISO = () => iso(new Date());
export const nowISO = () => new Date().toISOString();

/** Last calendar day of the month containing `d` offset by `add` months. */
export function monthEnd(y: number, m0: number) {
  return iso(new Date(y, m0 + 1, 0));
}
export function addMonthsEnd(s: string, add: number) {
  const d = parseDate(s);
  return monthEnd(d.getFullYear(), d.getMonth() + add);
}
/** Month index (absolute) for comparisons. */
export const monthIndex = (s: string) => {
  const d = parseDate(s);
  return d.getFullYear() * 12 + d.getMonth();
};

export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
export const fmtBytes = (b: number) => (b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);
