import { toLocalIso } from "./data/convert";
import { formatDay } from "./format";
import { releaseOnStatusChange, type VoucherWrites } from "./voucher-redeem";
import { acceptDeliverByError } from "./prioritas";
import type { DadakanSettings, Order, OrderConfirmation, OrderType } from "./types";

export const CONFIRMATION_DOC = "confirmation";

export const DEFAULT_DADAKAN_SETTINGS: DadakanSettings = { acceptDadakan: true, minLeadHours: 2, maxDaysAhead: 7, confirmHours: 3 };

export const DADAKAN_LIMITS = {
  minLeadHours: { min: 0, max: 72 },
  maxDaysAhead: { min: 1, max: 60 },
  confirmHours: { min: 1, max: 72 },
} as const;

export const DADAKAN_INFO = "Admin bakal cek dulu bisa atau gaknya. Kamu baru bayar setelah dikonfirmasi ya.";
export const DADAKAN_CLOSED_MESSAGE = "Order dadakan lagi gak dibuka. Ikut batch yang lagi buka ya.";
export const DADAKAN_PENDING_MESSAGE = "Order dadakan ini belum dikonfirmasi admin. Kamu baru bisa bayar setelah dikonfirmasi ya.";
export const DADAKAN_REJECTED_MESSAGE = "Order dadakan ini ditolak admin, jadi gak bisa dibayar.";
export const DADAKAN_EXPIRED_MESSAGE = "Batas waktu konfirmasi order dadakan ini udah lewat. Pesan lagi ya.";
export const DADAKAN_EXPIRED_NOTE = "Admin belum sempat konfirmasi sampai batas waktunya, jadi order ini otomatis dibatalkan.";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

function intIn(value: unknown, limit: { min: number; max: number }, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= limit.min && value <= limit.max ? value : fallback;
}

export function parseDadakanSettings(raw: unknown): DadakanSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_DADAKAN_SETTINGS;
  return {
    acceptDadakan: typeof data.acceptDadakan === "boolean" ? data.acceptDadakan : d.acceptDadakan,
    minLeadHours: intIn(data.dadakanMinLeadHours, DADAKAN_LIMITS.minLeadHours, d.minLeadHours),
    maxDaysAhead: intIn(data.dadakanMaxDaysAhead, DADAKAN_LIMITS.maxDaysAhead, d.maxDaysAhead),
    confirmHours: intIn(data.dadakanConfirmHours, DADAKAN_LIMITS.confirmHours, d.confirmHours),
  };
}

const FIELD_LABEL = { minLeadHours: "Jeda minimal", maxDaysAhead: "Maksimal hari ke depan", confirmHours: "Batas konfirmasi" } as const;
const STORED_KEY = { minLeadHours: "dadakanMinLeadHours", maxDaysAhead: "dadakanMaxDaysAhead", confirmHours: "dadakanConfirmHours" } as const;

export function validateDadakanSettings(raw: unknown): Record<string, unknown> | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Pengaturan order dadakan gak valid." };
  const body = raw as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (body.acceptDadakan !== undefined) {
    if (typeof body.acceptDadakan !== "boolean") return { error: "Pengaturan order dadakan gak valid." };
    patch.acceptDadakan = body.acceptDadakan;
  }
  for (const key of Object.keys(STORED_KEY) as (keyof typeof STORED_KEY)[]) {
    const value = body[key];
    if (value === undefined) continue;
    const limit = DADAKAN_LIMITS[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < limit.min || value > limit.max) {
      return { error: `${FIELD_LABEL[key]} harus angka bulat ${limit.min}–${limit.max}.` };
    }
    patch[STORED_KEY[key]] = value;
  }
  return patch;
}

const ORDER_TYPES: OrderType[] = ["batch", "dadakan", "prioritas", "antri"];
const CONFIRMABLE: OrderType[] = ["dadakan", "prioritas", "antri"];

export const ORDER_TYPE_LABEL: Record<OrderType, string> = { batch: "Batch", dadakan: "Order dadakan", prioritas: "Order prioritas", antri: "Jasa antri" };

export function orderTypeOf(order: { orderType?: unknown } | null | undefined): OrderType {
  const t = order?.orderType;
  return typeof t === "string" && (ORDER_TYPES as string[]).includes(t) ? (t as OrderType) : "batch";
}

export function isConfirmable(order: { orderType?: unknown } | null | undefined) {
  return CONFIRMABLE.includes(orderTypeOf(order));
}

export function isPrioritas(order: { orderType?: unknown } | null | undefined) {
  return orderTypeOf(order) === "prioritas";
}

export function isAntri(order: { orderType?: unknown } | null | undefined) {
  return orderTypeOf(order) === "antri";
}

function labelOf(order: { orderType?: unknown }) {
  return ORDER_TYPE_LABEL[orderTypeOf(order)];
}

export function isDadakan(order: { orderType?: unknown } | null | undefined) {
  return orderTypeOf(order) === "dadakan";
}

function jakartaDate(ms: number) {
  return toLocalIso(new Date(ms)).slice(0, 10);
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function validDate(value: string) {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function dadakanDateRange(settings: Pick<DadakanSettings, "minLeadHours" | "maxDaysAhead">, now: Date) {
  const min = jakartaDate(now.getTime() + settings.minLeadHours * HOUR_MS);
  const max = addDays(jakartaDate(now.getTime()), settings.maxDaysAhead);
  return { min, max: max < min ? min : max };
}

export function requestedDateError(value: unknown, settings: DadakanSettings, now: Date): string | null {
  if (!settings.acceptDadakan) return DADAKAN_CLOSED_MESSAGE;
  if (typeof value !== "string" || !validDate(value)) return "Pilih tanggal belanja buat order dadakan.";
  const { min, max } = dadakanDateRange(settings, now);
  if (value < min || value > max) return `Tanggal order dadakan bisa dipilih dari ${formatDay(min)} sampai ${formatDay(max)}.`;
  return null;
}

export function confirmationExpiresAt(settings: Pick<DadakanSettings, "confirmHours">, now: Date) {
  return toLocalIso(new Date(now.getTime() + settings.confirmHours * HOUR_MS));
}

export function pendingConfirmation(expiresAt: string): OrderConfirmation {
  return { status: "pending", expiresAt };
}

export function dadakanOrderId(requestedDate: string, code: string) {
  return `SNB-0${requestedDate.slice(5, 7)}${requestedDate.slice(8, 10)}-${code}`;
}

type ConfirmOrder = Pick<Order, "status"> & Partial<Pick<Order, "orderType" | "confirmation" | "requestedDate" | "deliverBy" | "queue">>;

export type DadakanStage = "pending" | "expired" | "accepted" | "rejected" | "cancelled";

export function dadakanExpired(order: ConfirmOrder, nowIso: string | null | undefined) {
  if (!nowIso || !isConfirmable(order) || order.status === "cancelled") return false;
  const c = order.confirmation;
  if (!c || c.status !== "pending" || typeof c.expiresAt !== "string" || c.expiresAt.length < 16) return false;
  return nowIso.slice(0, 16) >= c.expiresAt.slice(0, 16);
}

export function dadakanStage(order: ConfirmOrder, nowIso?: string | null): DadakanStage | null {
  if (!isConfirmable(order)) return null;
  const status = order.confirmation?.status ?? "pending";
  if (status === "accepted") return "accepted";
  if (status === "rejected") return order.confirmation?.expired ? "expired" : "rejected";
  if (order.status === "cancelled") return "cancelled";
  return dadakanExpired(order, nowIso) ? "expired" : "pending";
}

export function needsDadakanConfirmation(order: ConfirmOrder, nowIso?: string | null) {
  return dadakanStage(order, nowIso) === "pending";
}

export function dadakanPaymentOpen(order: ConfirmOrder) {
  return !isConfirmable(order) || order.confirmation?.status === "accepted";
}

export function dadakanPaymentBlock(order: ConfirmOrder, nowIso: string | null | undefined): { status: number; error: string } | null {
  const stage = dadakanStage(order, nowIso);
  if (stage === null || stage === "accepted") return null;
  const swap = (msg: string) => (isDadakan(order) ? msg : msg.replace("Order dadakan", labelOf(order)).replace("order dadakan", labelOf(order).toLowerCase()));
  if (stage === "expired") return { status: 409, error: swap(DADAKAN_EXPIRED_MESSAGE) };
  if (stage === "rejected") return { status: 409, error: swap(DADAKAN_REJECTED_MESSAGE) };
  if (stage === "cancelled") return { status: 409, error: "Pesanan ini udah dibatalkan." };
  return { status: 409, error: swap(DADAKAN_PENDING_MESSAGE) };
}

export function scheduledDateOf(order: Partial<Pick<Order, "confirmation" | "requestedDate" | "deliverBy" | "queue">>) {
  return order.confirmation?.scheduledDate ?? order.requestedDate ?? order.deliverBy?.slice(0, 10) ?? order.queue?.date ?? "";
}

export type DecisionResult = { patch: Record<string, unknown>; cancelled: boolean; internal: Record<string, unknown> } | { status: number; error: string };

export function decideDadakan(
  order: ConfirmOrder,
  input: { accept: boolean; scheduledDate?: unknown; deliverBy?: unknown; note?: unknown; by: string; nowIso: string },
): DecisionResult {
  if (!isConfirmable(order)) return { status: 400, error: "Pesanan ini gak butuh konfirmasi." };
  if (order.status === "cancelled") return { status: 409, error: "Pesanan ini udah dibatalkan." };
  if (order.confirmation?.status !== "pending") return { status: 409, error: `${labelOf(order)} ini udah dikonfirmasi.` };
  if (dadakanExpired(order, input.nowIso)) return { status: 409, error: "Batas waktu konfirmasi udah lewat, order ini otomatis dibatalkan." };
  const base = order.confirmation;
  const internal = { decidedBy: input.by, decidedAt: input.nowIso, decision: input.accept ? "accepted" : "rejected" };
  if (input.accept && isPrioritas(order)) {
    const changed = typeof input.deliverBy === "string" && input.deliverBy !== "" && input.deliverBy !== order.deliverBy;
    const deliverBy = changed ? input.deliverBy : order.deliverBy;
    const err = acceptDeliverByError(deliverBy, input.nowIso);
    if (err) return { status: 400, error: err };
    const value = deliverBy as string;
    return {
      patch: { confirmation: { ...base, status: "accepted", decidedAt: input.nowIso, scheduledDate: value.slice(0, 10) }, ...(changed ? { deliverBy: value } : {}) },
      cancelled: false,
      internal: { ...internal, ...(changed ? { deliverByFrom: order.deliverBy ?? null, deliverBy: value } : {}) },
    };
  }
  if (input.accept && isAntri(order)) {
    const date = order.queue?.date;
    if (!date || date < input.nowIso.slice(0, 10)) return { status: 400, error: "Tanggal antri udah lewat, tolak aja pesanannya." };
    return { patch: { confirmation: { ...base, status: "accepted", decidedAt: input.nowIso, scheduledDate: date } }, cancelled: false, internal };
  }
  if (input.accept) {
    const date = input.scheduledDate === undefined || input.scheduledDate === null || input.scheduledDate === "" ? order.requestedDate : input.scheduledDate;
    if (typeof date !== "string" || !validDate(date)) return { status: 400, error: "Tanggal belanja gak valid." };
    if (date < input.nowIso.slice(0, 10)) return { status: 400, error: "Tanggal belanja gak boleh sebelum hari ini." };
    return { patch: { confirmation: { ...base, status: "accepted", decidedAt: input.nowIso, scheduledDate: date } }, cancelled: false, internal };
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length < 3) return { status: 400, error: "Tulis alasan penolakannya dulu ya (minimal 3 karakter)." };
  if (note.length > 300) return { status: 400, error: "Alasan maksimal 300 karakter." };
  return { patch: { confirmation: { ...base, status: "rejected", decidedAt: input.nowIso, note }, status: "cancelled" }, cancelled: true, internal: { ...internal, note } };
}

export function expireDadakanPatch(order: ConfirmOrder, nowIso: string): Record<string, unknown> | null {
  if (!dadakanExpired(order, nowIso)) return null;
  return { confirmation: { ...order.confirmation, status: "rejected", expired: true, decidedAt: nowIso, note: DADAKAN_EXPIRED_NOTE }, status: "cancelled" };
}

type VoucherOrder = ConfirmOrder & Pick<Order, "voucher" | "customerId">;

export type DadakanUpdate = { patch: Record<string, unknown>; internal: Record<string, unknown> };

export function expireDadakanUpdate(order: VoucherOrder, orderId: string, nowIso: string, writes: VoucherWrites): DadakanUpdate | null {
  const patch = expireDadakanPatch(order, nowIso);
  if (!patch) return null;
  return { patch: { ...patch, ...releaseOnStatusChange(order, orderId, "cancelled", writes) }, internal: { decision: "expired", decidedAt: nowIso } };
}

export function decideDadakanUpdate(
  order: VoucherOrder,
  orderId: string,
  input: { accept: boolean; scheduledDate?: unknown; deliverBy?: unknown; note?: unknown; by: string; nowIso: string },
  writes: VoucherWrites,
): DadakanUpdate | { status: number; error: string } {
  const result = decideDadakan(order, input);
  if ("error" in result) return result;
  const voucherPatch = result.cancelled ? releaseOnStatusChange(order, orderId, "cancelled", writes) : {};
  return { patch: { ...result.patch, ...voucherPatch }, internal: result.internal };
}

export const DADAKAN_KEY_PREFIX = "dadakan-";
export const PRIORITAS_KEY_PREFIX = "prioritas-";

export type FlexType = "dadakan" | "prioritas";

export function dadakanShoppingKey(date: string) {
  return `${DADAKAN_KEY_PREFIX}${date}`;
}

export function prioritasShoppingKey(date: string) {
  return `${PRIORITAS_KEY_PREFIX}${date}`;
}

export function flexKeyInfo(key: string): { type: FlexType; date: string } | null {
  for (const [prefix, type] of [[DADAKAN_KEY_PREFIX, "dadakan"], [PRIORITAS_KEY_PREFIX, "prioritas"]] as const) {
    if (!key.startsWith(prefix)) continue;
    const date = key.slice(prefix.length);
    return validDate(date) ? { type, date } : null;
  }
  return null;
}

export function isFlexKey(key: string) {
  return key.startsWith(DADAKAN_KEY_PREFIX) || key.startsWith(PRIORITAS_KEY_PREFIX);
}

export function dadakanDateFromKey(key: string): string | null {
  return flexKeyInfo(key)?.date ?? null;
}

export function shoppingKeyOf(order: Partial<Pick<Order, "batchId" | "orderType" | "confirmation">>) {
  const type = orderTypeOf(order);
  if (type === "batch") return order.batchId ?? "";
  if (type === "antri") return "";
  const c = order.confirmation;
  if (c?.status !== "accepted" || !c.scheduledDate) return "";
  return type === "prioritas" ? prioritasShoppingKey(c.scheduledDate) : dadakanShoppingKey(c.scheduledDate);
}

export function shoppingKeyLabel(key: string, batches: { id: string; number: number; name: string }[]) {
  const info = flexKeyInfo(key);
  if (info) return `${info.type === "prioritas" ? "Prioritas" : "Dadakan"} · ${formatDay(info.date)}`;
  const batch = batches.find((b) => b.id === key);
  return batch ? `Batch #${batch.number} · ${batch.name}` : key;
}

export function shoppingPath(key: string) {
  const info = flexKeyInfo(key);
  return info ? `/admin/shopping/${info.type}/${info.date}` : `/admin/shopping/${encodeURIComponent(key)}`;
}

export type DadakanDay = { date: string; key: string; type: FlexType; orders: number; paid: number; unpaid: number; total: number };

export function dadakanDays(orders: (Partial<Pick<Order, "orderType" | "confirmation" | "batchId">> & Pick<Order, "status" | "paymentStatus" | "total">)[]): DadakanDay[] {
  const days = new Map<string, DadakanDay>();
  for (const o of orders) {
    if (o.status === "cancelled") continue;
    const key = shoppingKeyOf(o);
    const info = flexKeyInfo(key);
    if (!info) continue;
    const day = days.get(key) ?? { date: info.date, key, type: info.type, orders: 0, paid: 0, unpaid: 0, total: 0 };
    day.orders += 1;
    if (o.paymentStatus === "paid") {
      day.paid += 1;
      day.total += o.total;
    } else if (o.paymentStatus !== "refunded") day.unpaid += 1;
    days.set(key, day);
  }
  return Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

type ScheduleOrder = Partial<Pick<Order, "orderType" | "confirmation" | "requestedDate" | "deliverBy" | "queue">>;

export function scheduleText(order: ScheduleOrder) {
  const type = orderTypeOf(order);
  if (type === "dadakan") return `Order dadakan · belanja ${formatDay(scheduledDateOf(order))}`;
  if (type === "prioritas") return order.deliverBy ? `Order prioritas · sampai paling lambat ${formatDay(order.deliverBy.slice(0, 10))} ${order.deliverBy.slice(11, 16)}` : "Order prioritas";
  if (type === "antri") return order.queue ? `Jasa antri · ${order.queue.placeName} · ${formatDay(order.queue.date)} ${order.queue.arrivalTime}` : "Jasa antri";
  return "";
}

export function confirmCopy(order: ScheduleOrder) {
  const type = orderTypeOf(order);
  const label = ORDER_TYPE_LABEL[type];
  const pending =
    type === "prioritas"
      ? `Admin bakal cek dulu restonya masih buka dan pesananmu bisa sampai paling lambat ${order.deliverBy ? `${formatDay(order.deliverBy.slice(0, 10))} ${order.deliverBy.slice(11, 16)}` : "jam pilihanmu"}.`
      : type === "antri"
        ? `Admin bakal cek dulu ketersediaan antrian ${order.queue?.placeName ?? ""} tanggal ${order.queue ? formatDay(order.queue.date) : "-"}.`
        : `Admin bakal cek dulu bisa atau gaknya belanja tanggal ${formatDay(scheduledDateOf(order))}.`;
  const accepted =
    type === "prioritas"
      ? `Diantar paling lambat ${order.deliverBy ? `${formatDay(order.deliverBy.slice(0, 10))} ${order.deliverBy.slice(11, 16)}` : "-"}. Sekarang kamu udah bisa bayar.`
      : type === "antri"
        ? `Antrian ${order.queue?.placeName ?? ""} tanggal ${order.queue ? formatDay(order.queue.date) : "-"} siap. Sekarang kamu udah bisa bayar.`
        : `Dijadwalkan belanja ${formatDay(scheduledDateOf(order))}. Sekarang kamu udah bisa bayar.`;
  return {
    label,
    pending: `${pending} Kamu baru bayar setelah dikonfirmasi ya.`,
    acceptedTitle: `${label} diterima`,
    accepted,
    expiredTitle: `${label} kedaluwarsa`,
    rejectedTitle: `${label} ditolak`,
  };
}
