import { realOrders } from "./test-orders";

export const DEFAULT_STATS_START = "2026-12-07";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validStatsStart(raw: unknown): raw is string {
  if (typeof raw !== "string" || !DATE.test(raw)) return false;
  const [y, m, d] = raw.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d && y >= 2024 && y <= 2100;
}

export function parseStatsStart(raw: unknown) {
  return validStatsStart(raw) ? raw : DEFAULT_STATS_START;
}

export function onOrAfter(iso: string | null | undefined, start: string) {
  if (!iso) return true;
  return iso.slice(0, 10) >= start;
}

export function statsOrders<T extends { createdAt: string; isTest?: boolean | null }>(orders: T[], start: string) {
  return realOrders(orders).filter((o) => onOrAfter(o.createdAt, start));
}

export function statsExpenses<T extends { createdAt?: string | null }>(expenses: T[], start: string) {
  return expenses.filter((e) => onOrAfter(e.createdAt, start));
}

const DAY = 86_400_000;

export function weekStart(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
}

export function isoWeek(start: number) {
  const thursday = new Date(start + 3 * DAY);
  const firstThursday = Date.UTC(thursday.getUTCFullYear(), 0, 4);
  const firstStart = firstThursday - ((new Date(firstThursday).getUTCDay() + 6) % 7) * DAY;
  return Math.round((start - firstStart) / (7 * DAY)) + 1;
}

export function weeklyRevenue(orders: { createdAt: string }[], paid: { createdAt: string; total: number }[], start: string, weeks = 9) {
  const latest = orders.reduce<string | null>((m, o) => (!m || o.createdAt > m ? o.createdAt : m), null);
  if (!latest) return [{ label: "Now", value: 0, start: weekStart(start) }];
  const current = Math.max(weekStart(latest), weekStart(start));
  const first = Math.max(current - (weeks - 1) * 7 * DAY, weekStart(start));
  const count = Math.round((current - first) / (7 * DAY)) + 1;
  return Array.from({ length: count }, (_, i) => {
    const s = first + i * 7 * DAY;
    const value = paid.filter((o) => onOrAfter(o.createdAt, start) && weekStart(o.createdAt) === s).reduce((sum, o) => sum + o.total, 0);
    return { label: i === count - 1 ? "Now" : `W${isoWeek(s)}`, value, start: s };
  });
}
