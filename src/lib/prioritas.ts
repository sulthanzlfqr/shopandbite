import { toLocalIso } from "./data/convert";
import { formatDateTime, rupiah } from "./format";
import { DAY_KEYS, openBetween, parseOpeningHours } from "./opening-hours";
import type { PrioritasSettings, Restaurant } from "./types";

export const DEFAULT_PRIORITAS_SETTINGS: PrioritasSettings = { acceptPrioritas: true, minLeadHours: 2, maxDaysAhead: 7, confirmMinutes: 60, fee: 15000 };

export const PRIORITAS_LIMITS = {
  minLeadHours: { min: 1, max: 72 },
  maxDaysAhead: { min: 1, max: 60 },
  confirmMinutes: { min: 10, max: 1440 },
  fee: { min: 0, max: 1_000_000 },
} as const;

export const PRIORITAS_BUFFER_MINUTES = 30;
export const PRIORITAS_ACCEPT_MIN_MINUTES = 60;
export const PRIORITAS_CLOSED_MESSAGE = "Order prioritas lagi gak dibuka. Ikut batch atau order dadakan ya.";
export const PRIORITAS_DELIVER_SOON_MESSAGE = "Jam antar kurang dari 1 jam lagi. Ganti jam antarnya dulu sebelum menerima.";

export function prioritasInfo(fee: number) {
  return `Diantar sesuai jam pilihanmu selama restonya masih buka. Ada biaya prioritas ${rupiah(fee)}, admin konfirmasi dulu sebelum kamu bayar.`;
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const MINUTE_MS = 60 * 1000;

function intIn(value: unknown, limit: { min: number; max: number }, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= limit.min && value <= limit.max ? value : fallback;
}

export function parsePrioritasSettings(raw: unknown): PrioritasSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_PRIORITAS_SETTINGS;
  return {
    acceptPrioritas: typeof data.acceptPrioritas === "boolean" ? data.acceptPrioritas : d.acceptPrioritas,
    minLeadHours: intIn(data.prioritasMinLeadHours, PRIORITAS_LIMITS.minLeadHours, d.minLeadHours),
    maxDaysAhead: intIn(data.prioritasMaxDaysAhead, PRIORITAS_LIMITS.maxDaysAhead, d.maxDaysAhead),
    confirmMinutes: intIn(data.prioritasConfirmMinutes, PRIORITAS_LIMITS.confirmMinutes, d.confirmMinutes),
    fee: intIn(data.prioritasFee, PRIORITAS_LIMITS.fee, d.fee),
  };
}

const FIELD_LABEL = { minLeadHours: "Jeda minimal", maxDaysAhead: "Maksimal hari ke depan", confirmMinutes: "Batas konfirmasi", fee: "Biaya prioritas" } as const;
const STORED_KEY = { minLeadHours: "prioritasMinLeadHours", maxDaysAhead: "prioritasMaxDaysAhead", confirmMinutes: "prioritasConfirmMinutes", fee: "prioritasFee" } as const;

export function validatePrioritasSettings(raw: unknown): Record<string, unknown> | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Pengaturan order prioritas gak valid." };
  const body = raw as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (body.acceptPrioritas !== undefined) {
    if (typeof body.acceptPrioritas !== "boolean") return { error: "Pengaturan order prioritas gak valid." };
    patch.acceptPrioritas = body.acceptPrioritas;
  }
  for (const key of Object.keys(STORED_KEY) as (keyof typeof STORED_KEY)[]) {
    const value = body[key];
    if (value === undefined) continue;
    const limit = PRIORITAS_LIMITS[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < limit.min || value > limit.max) {
      return { error: `${FIELD_LABEL[key]} harus angka bulat ${limit.min}–${limit.max}.` };
    }
    patch[STORED_KEY[key]] = value;
  }
  return patch;
}

export function isLocalDateTime(value: unknown): value is string {
  if (typeof value !== "string" || !LOCAL.test(value)) return false;
  const ms = localMs(value);
  return !Number.isNaN(ms) && toLocalIso(new Date(ms)).slice(0, 16) === value;
}

export function localMs(local: string) {
  return Date.parse(`${local.slice(0, 16)}:00+07:00`);
}

export function addMinutesLocal(local: string, minutes: number) {
  return toLocalIso(new Date(localMs(local) + minutes * MINUTE_MS)).slice(0, 16);
}

function roundUp(local: string, step = 15) {
  const ms = localMs(local);
  const stepMs = step * MINUTE_MS;
  return toLocalIso(new Date(Math.ceil(ms / stepMs) * stepMs)).slice(0, 16);
}

export function deliverByRange(settings: Pick<PrioritasSettings, "minLeadHours" | "maxDaysAhead">, now: Date) {
  const nowIso = toLocalIso(now).slice(0, 16);
  const min = roundUp(addMinutesLocal(nowIso, settings.minLeadHours * 60));
  const lastDay = toLocalIso(new Date(localMs(`${nowIso.slice(0, 10)}T12:00`) + settings.maxDaysAhead * 24 * 60 * MINUTE_MS)).slice(0, 10);
  const max = `${lastDay}T23:59`;
  return { min, max: max < min ? min : max };
}

export function deliverByError(value: unknown, settings: PrioritasSettings, now: Date): string | null {
  if (!settings.acceptPrioritas) return PRIORITAS_CLOSED_MESSAGE;
  if (!isLocalDateTime(value)) return "Pilih tanggal dan jam paling lambat sampai.";
  const nowIso = toLocalIso(now).slice(0, 16);
  if (value < addMinutesLocal(nowIso, settings.minLeadHours * 60)) return `Jam antar paling cepat ${settings.minLeadHours} jam dari sekarang.`;
  const { max } = deliverByRange(settings, now);
  if (value > max) return `Jam antar paling lambat ${formatDateTime(max)}.`;
  return null;
}

export function hasOpeningHours(restaurant: Pick<Restaurant, "openingHours">) {
  const hours = parseOpeningHours(restaurant.openingHours);
  return !!hours && DAY_KEYS.some((d) => !!hours[d]);
}

export type HoursCheck = { closed: string[]; unknown: string[] };

export function restaurantWindowCheck(restaurants: Pick<Restaurant, "name" | "openingHours">[], nowIso: string, deliverBy: string): HoursCheck {
  const end = addMinutesLocal(deliverBy, -PRIORITAS_BUFFER_MINUTES);
  const start = nowIso.slice(0, 16);
  const closed: string[] = [];
  const unknown: string[] = [];
  for (const r of restaurants) {
    const hours = parseOpeningHours(r.openingHours);
    if (!hours || !DAY_KEYS.some((d) => !!hours[d])) {
      unknown.push(r.name);
      continue;
    }
    if (!openBetween(hours, start, end)) closed.push(r.name);
  }
  return { closed, unknown };
}

export function closedMessage(names: string[]) {
  return `${names.join(", ")} gak buka sebelum jam antar yang kamu pilih. Pilih jam lain atau hapus menunya dari keranjang ya.`;
}

export function acceptDeliverByError(deliverBy: unknown, nowIso: string): string | null {
  if (!isLocalDateTime(deliverBy)) return "Jam antar gak valid.";
  if (deliverBy < addMinutesLocal(nowIso.slice(0, 16), PRIORITAS_ACCEPT_MIN_MINUTES)) return PRIORITAS_DELIVER_SOON_MESSAGE;
  return null;
}

export function prioritasConfirmExpiresAt(settings: Pick<PrioritasSettings, "confirmMinutes">, now: Date, deliverBy?: string) {
  const byConfig = toLocalIso(new Date(now.getTime() + settings.confirmMinutes * MINUTE_MS)).slice(0, 16);
  if (!deliverBy) return byConfig;
  const latest = addMinutesLocal(deliverBy, -PRIORITAS_ACCEPT_MIN_MINUTES);
  return latest < byConfig && latest > toLocalIso(now).slice(0, 16) ? latest : byConfig;
}

export function prioritasOrderId(deliverBy: string, code: string) {
  return `SNB-1${deliverBy.slice(5, 7)}${deliverBy.slice(8, 10)}-${code}`;
}

export function formatDeliverBy(deliverBy: string | undefined) {
  return deliverBy ? formatDateTime(deliverBy) : "-";
}
