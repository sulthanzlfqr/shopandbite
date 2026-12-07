import { orderTypeOf } from "./dadakan";
import { outstandingCharges, pendingItemRefunds } from "./price-adjust";
import type { CompletedBy, Order, OrderStatus } from "./types";

export const DEFAULT_AUTO_COMPLETE_DAYS = 3;
export const AUTO_COMPLETE_LIMITS = { min: 1, max: 30 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export const COMPLETED_BY_LABEL: Record<CompletedBy, string> = {
  customer: "customer",
  system: "sistem (otomatis)",
  admin: "admin",
};

type CompleteOrder = Pick<Order, "status" | "delivery"> & Partial<Pick<Order, "orderType" | "queue" | "customerId">>;

export const COMPLETE_FROM: Record<"courier" | "pickup", OrderStatus[]> = {
  courier: ["shipping"],
  pickup: ["ready-to-ship", "shipping"],
};

export function handoverStatus(order: Pick<Order, "status" | "delivery">) {
  return COMPLETE_FROM[order.delivery === "pickup" ? "pickup" : "courier"].includes(order.status);
}

export function canCompleteOrder(order: CompleteOrder) {
  if (orderTypeOf(order) === "antri") return false;
  return handoverStatus(order);
}

export type CompleteResult = { patch: Record<string, unknown> } | { status: number; error: string };

export function completePatch(by: CompletedBy, now: string) {
  return { status: "completed" as const, completedBy: by, completedAt: now };
}

export function customerCompleteOrder(order: CompleteOrder | undefined, uid: string, now: string): CompleteResult {
  if (!order || order.customerId !== uid) return { status: 404, error: "Pesanan gak ketemu." };
  if (orderTypeOf(order) === "antri") return { status: 409, error: "Jasa antri diselesaikan admin setelah antrian beres." };
  if (order.status === "completed") return { status: 409, error: "Pesanan ini udah selesai." };
  if (order.status === "cancelled") return { status: 409, error: "Pesanan ini udah dibatalkan." };
  if (!handoverStatus(order)) return { status: 409, error: order.delivery === "pickup" ? "Pesanan bisa diselesaikan setelah siap diambil." : "Pesanan bisa diselesaikan setelah dikirim." };
  return { patch: completePatch("customer", now) };
}

export function handoverPatch(order: Pick<Order, "status" | "delivery"> & Partial<Pick<Order, "handoverAt">>, nextStatus: OrderStatus | undefined, now: string) {
  if (!nextStatus || nextStatus === order.status) return {};
  if (!handoverStatus({ status: nextStatus, delivery: order.delivery })) return {};
  if (order.handoverAt && handoverStatus(order)) return {};
  return { handoverAt: now };
}

export function adminCompletePatch(order: Pick<Order, "status">, nextStatus: OrderStatus | undefined, now: string) {
  if (nextStatus !== "completed" || order.status === "completed") return {};
  return { completedBy: "admin" as const, completedAt: now };
}

function localMs(iso: string) {
  const ms = Date.parse(`${iso.slice(0, 16)}:00+07:00`);
  return Number.isNaN(ms) ? null : ms;
}

export function autoCompleteDueMs(handoverAt: string | null | undefined, days: number) {
  if (!handoverAt) return null;
  const start = localMs(handoverAt);
  return start === null ? null : start + days * DAY_MS;
}

export function autoCompleteDue(order: CompleteOrder & Partial<Pick<Order, "handoverAt">>, days: number, nowMs: number, fallbackAt?: string | null) {
  if (!canCompleteOrder(order)) return false;
  const due = autoCompleteDueMs(order.handoverAt ?? fallbackAt ?? null, days);
  return due !== null && due <= nowMs;
}

export function autoCompleteDaysLeft(order: Partial<Pick<Order, "handoverAt">>, days: number, nowMs: number) {
  const due = autoCompleteDueMs(order.handoverAt, days);
  if (due === null) return days;
  return Math.max(0, Math.ceil((due - nowMs) / DAY_MS));
}

export function planAutoComplete<T extends CompleteOrder & Partial<Pick<Order, "handoverAt">> & { id: string; updatedAt?: string | null }>(orders: T[], days: number, nowMs: number) {
  return orders.filter((o) => autoCompleteDue(o, days, nowMs, o.updatedAt ?? null)).map((o) => o.id);
}

export function completionReminders(order: Pick<Order, "status" | "items"> & Partial<Pick<Order, "extraCharges" | "refund">>) {
  if (order.status !== "completed") return [];
  const out: string[] = [];
  if (outstandingCharges(order).length) out.push("Masih ada tagihan tambahan yang belum lunas.");
  if (pendingItemRefunds(order).length || order.refund?.status === "pending") out.push("Masih ada refund yang belum ditransfer.");
  return out;
}

export function parseAutoCompleteDays(raw: unknown) {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= AUTO_COMPLETE_LIMITS.min && raw <= AUTO_COMPLETE_LIMITS.max ? raw : DEFAULT_AUTO_COMPLETE_DAYS;
}

export function validateAutoCompleteDays(raw: unknown): { autoCompleteDays: number } | { error: string } {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < AUTO_COMPLETE_LIMITS.min || raw > AUTO_COMPLETE_LIMITS.max) return { error: `Otomatis selesai harus ${AUTO_COMPLETE_LIMITS.min}–${AUTO_COMPLETE_LIMITS.max} hari.` };
  return { autoCompleteDays: raw };
}
