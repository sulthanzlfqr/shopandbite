export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export type DayKey = (typeof DAY_KEYS)[number];

export type DayHours = { open: string; close: string } | null;

export type OpeningHours = Record<DayKey, DayHours>;

export const DAY_LABEL: Record<DayKey, string> = {
  mon: "Senin",
  tue: "Selasa",
  wed: "Rabu",
  thu: "Kamis",
  fri: "Jumat",
  sat: "Sabtu",
  sun: "Minggu",
};

export const DAY_SHORT: Record<DayKey, string> = { mon: "Sen", tue: "Sel", wed: "Rab", thu: "Kam", fri: "Jum", sat: "Sab", sun: "Min" };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const BY_UTC_DAY: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function cleanDay(raw: unknown): DayHours | undefined {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object") return undefined;
  const { open, close } = raw as { open?: unknown; close?: unknown };
  if (!isTime(open) || !isTime(close) || minutes(close) <= minutes(open)) return undefined;
  return { open, close };
}

export function parseOpeningHours(raw: unknown): OpeningHours | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const out = {} as OpeningHours;
  for (const key of DAY_KEYS) {
    const day = cleanDay(data[key]);
    if (day === undefined) return null;
    out[key] = day;
  }
  return out;
}

export function validateOpeningHours(raw: unknown): OpeningHours | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Jam buka gak valid." };
  const data = raw as Record<string, unknown>;
  const out = {} as OpeningHours;
  for (const key of DAY_KEYS) {
    const value = data[key];
    if (value === null) {
      out[key] = null;
      continue;
    }
    const { open, close } = (value ?? {}) as { open?: unknown; close?: unknown };
    if (!isTime(open) || !isTime(close)) return { error: `Jam buka ${DAY_LABEL[key]} belum lengkap. Isi jam buka dan tutup (format 24 jam) atau pilih Tutup.` };
    if (minutes(close) <= minutes(open)) return { error: `Jam tutup ${DAY_LABEL[key]} harus setelah jam bukanya.` };
    out[key] = { open, close };
  }
  return out;
}

export function emptyHours(open = "09:00", close = "17:00"): OpeningHours {
  return Object.fromEntries(DAY_KEYS.map((k) => [k, { open, close }])) as OpeningHours;
}

export function sameAllDays(hours: OpeningHours, from: DayKey = "mon"): OpeningHours {
  const source = hours[from];
  return Object.fromEntries(DAY_KEYS.map((k) => [k, source ? { ...source } : null])) as OpeningHours;
}

export function dayKeyOf(date: string): DayKey {
  return BY_UTC_DAY[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function formatDayHours(day: DayHours) {
  return day ? `${day.open}–${day.close}` : "Tutup";
}

export function hoursRows(hours: OpeningHours) {
  return DAY_KEYS.map((key) => ({ key, label: DAY_LABEL[key], text: formatDayHours(hours[key]) }));
}

export function summarizeHours(hours: OpeningHours) {
  const groups: { from: DayKey; to: DayKey; text: string }[] = [];
  for (const key of DAY_KEYS) {
    const text = formatDayHours(hours[key]);
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.to = key;
    else groups.push({ from: key, to: key, text });
  }
  if (groups.length === 1) return `Setiap hari ${groups[0].text === "Tutup" ? "tutup" : groups[0].text}`;
  return groups.map((g) => `${g.from === g.to ? DAY_SHORT[g.from] : `${DAY_SHORT[g.from]}–${DAY_SHORT[g.to]}`} ${g.text === "Tutup" ? "tutup" : g.text}`).join(" · ");
}

function absMinutes(date: string, time: string) {
  return Math.round(Date.parse(`${date}T${time}:00Z`) / 60000);
}

function addDay(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

export function openBetween(hours: OpeningHours, startLocal: string, endLocal: string) {
  if (!LOCAL.test(startLocal) || !LOCAL.test(endLocal)) return false;
  const start = absMinutes(startLocal.slice(0, 10), startLocal.slice(11, 16));
  const end = absMinutes(endLocal.slice(0, 10), endLocal.slice(11, 16));
  if (end <= start) return false;
  let date = startLocal.slice(0, 10);
  const last = endLocal.slice(0, 10);
  for (let i = 0; i < 400 && date <= last; i++) {
    const day = hours[dayKeyOf(date)];
    if (day) {
      const open = absMinutes(date, day.open);
      const close = absMinutes(date, day.close);
      if (Math.min(close, end) > Math.max(open, start)) return true;
    }
    date = addDay(date, 1);
  }
  return false;
}

export function isDate(value: unknown): value is string {
  return typeof value === "string" && DATE.test(value);
}
