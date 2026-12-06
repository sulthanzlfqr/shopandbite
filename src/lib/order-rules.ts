import { lineTotal } from "./cart-check";
import { AWAITING_VERIFICATION } from "./proof/rules";
import type { Order, OrderItem, OrderStatus, Product } from "./types";

export const LOCKED_STATUSES: OrderStatus[] = ["shopping", "ready-to-ship", "shipping", "completed"];

export const REFUND_NEEDS_CHECK_MESSAGE = "Bukti bayar belum diverifikasi. Cek dulu uangnya udah masuk atau belum sebelum refund.";

export const LOCKED_MESSAGE = "Pesanan udah masuk tahap belanja, jadi gak bisa diubah atau dibatalkan lagi.";

type RuleOrder = Pick<Order, "status" | "paymentStatus" | "total" | "items"> & Partial<Pick<Order, "cancelRequest" | "refund" | "jastipTotal" | "voucherDiscount">>;

export function voucherShare(order: Partial<Pick<Order, "jastipTotal" | "voucherDiscount">>, item: Pick<OrderItem, "jastipFee" | "qty">) {
  const discount = order.voucherDiscount ?? 0;
  const jastip = order.jastipTotal ?? 0;
  if (discount <= 0 || jastip <= 0) return 0;
  return Math.min(item.jastipFee * item.qty, Math.round((discount * item.jastipFee * item.qty) / jastip));
}

export type RuleResult = { patch: Record<string, unknown>; cancelled?: boolean } | { error: string; status: number };

const fail = (status: number, error: string): RuleResult => ({ error, status });

export function orderLocked(order: Pick<Order, "status">) {
  return LOCKED_STATUSES.includes(order.status);
}

export function canEditOrder(order: Pick<Order, "status">) {
  return order.status !== "cancelled" && !orderLocked(order);
}

export function canRequestCancel(order: Pick<Order, "status"> & Partial<Pick<Order, "cancelRequest">>) {
  return canEditOrder(order) && order.cancelRequest?.status !== "pending";
}

export function hasPendingCancel(order: Partial<Pick<Order, "cancelRequest">> & Pick<Order, "status">) {
  return order.status !== "cancelled" && order.cancelRequest?.status === "pending";
}

function editGuard(order: Pick<Order, "status">): RuleResult | null {
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  if (orderLocked(order)) return fail(409, LOCKED_MESSAGE);
  return null;
}

export function requestCancel(order: RuleOrder, rawReason: unknown, now: string): RuleResult {
  const guard = editGuard(order);
  if (guard) return guard;
  if (order.cancelRequest?.status === "pending") return fail(409, "Pengajuan pembatalan kamu lagi dicek admin.");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (reason.length < 5 || reason.length > 300) return fail(400, "Tulis alasan pembatalan 5–300 karakter ya.");
  return { patch: { cancelRequest: { reason, requestedAt: now, status: "pending" } } };
}

export function decideCancel(order: RuleOrder, input: { approve: boolean; note?: unknown; by: string; now: string }): RuleResult {
  const request = order.cancelRequest;
  if (!request || request.status !== "pending") return fail(409, "Gak ada pengajuan pembatalan yang perlu diputuskan.");
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
  if (!input.approve) {
    if (note.length < 3) return fail(400, "Tulis catatan penolakan minimal 3 karakter.");
    return { patch: { cancelRequest: { ...request, status: "rejected", decidedBy: input.by, decidedAt: input.now, note } } };
  }
  if (orderLocked(order)) return fail(409, LOCKED_MESSAGE);
  const decided = { ...request, status: "approved", decidedBy: input.by, decidedAt: input.now, ...(note ? { note } : {}) };
  const plan = cancelRefundPlan(order);
  const refund = plan ? { status: "pending", amount: plan.amount, ...(plan.needsCheck ? { needsCheck: true } : {}) } : null;
  return { patch: { status: "cancelled", cancelRequest: decided, refund }, cancelled: true };
}

function parseDate(raw: unknown, fallback: string) {
  if (raw === undefined || raw === null || raw === "") return fallback.slice(0, 10);
  return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

export function markRefunded(order: RuleOrder, input: { note?: unknown; refundedAt?: unknown; by: string; now: string }): RuleResult {
  if (!order.refund) return fail(409, "Pesanan ini gak punya refund.");
  if (order.refund.status === "refunded") return fail(409, "Refund pesanan ini udah ditandai selesai.");
  const refundedAt = parseDate(input.refundedAt, input.now);
  if (!refundedAt) return fail(400, "Tanggal refund gak valid.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
  return {
    patch: {
      refund: { ...order.refund, status: "refunded", refundedAt, refundedBy: input.by, ...(note ? { note } : {}) },
      paymentStatus: "refunded",
    },
  };
}

function itemIndex(order: RuleOrder, productId: unknown) {
  return typeof productId === "string" ? order.items.findIndex((i) => i.productId === productId) : -1;
}

function stockOutGuard(order: RuleOrder): RuleResult | null {
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  if (order.status === "completed") return fail(409, "Pesanan ini udah selesai.");
  return null;
}

export function replaceItem(order: RuleOrder, input: { productId: unknown; replacement: Product | undefined; by: string; now: string }): RuleResult {
  const guard = stockOutGuard(order);
  if (guard) return guard;
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  if (item.stockOut) return fail(409, "Item ini udah ditandai habis.");
  const r = input.replacement;
  if (!r) return fail(404, "Produk pengganti gak ketemu.");
  if (r.id === item.productId) return fail(400, "Pilih produk pengganti yang beda.");
  if (r.restaurantId !== item.restaurantId) return fail(400, "Produk pengganti harus dari resto yang sama.");
  if (r.price !== item.price) return fail(400, "Harga produk pengganti harus sama persis dengan item yang habis.");
  if (order.items.some((i) => i.productId === r.id)) return fail(409, "Produk pengganti udah ada di pesanan ini.");
  const next: OrderItem = {
    ...item,
    productId: r.id,
    name: r.name,
    stockOut: { action: "replace", from: { productId: item.productId, name: item.name }, at: input.now, by: input.by },
  };
  return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
}

export function refundItem(order: RuleOrder, input: { productId: unknown; by: string; now: string }): RuleResult {
  const guard = stockOutGuard(order);
  if (guard) return guard;
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  if (item.stockOut) return fail(409, "Item ini udah ditandai habis.");
  const next: OrderItem = { ...item, stockOut: { action: "refund", amount: lineTotal(item) - voucherShare(order, item), status: "pending", at: input.now, by: input.by } };
  return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
}

export function markItemRefunded(order: RuleOrder, input: { productId: unknown; note?: unknown; refundedAt?: unknown; now: string }): RuleResult {
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  const so = item.stockOut;
  if (!so || so.action !== "refund") return fail(409, "Item ini gak punya refund.");
  if (so.status === "refunded") return fail(409, "Refund item ini udah ditandai selesai.");
  const refundedAt = parseDate(input.refundedAt, input.now);
  if (!refundedAt) return fail(400, "Tanggal refund gak valid.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
  const next: OrderItem = { ...item, stockOut: { ...so, status: "refunded", refundedAt, ...(note ? { note } : {}) } };
  return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
}

export function customerEditGuard(order: Pick<Order, "status">): RuleResult | null {
  return editGuard(order);
}

export function itemRefundTotal(order: Pick<Order, "items">) {
  return order.items.reduce((s, i) => s + (i.stockOut?.action === "refund" ? i.stockOut.amount : 0), 0);
}

export function cancelRefundPlan(order: Pick<Order, "paymentStatus" | "total" | "items">) {
  const paid = order.paymentStatus === "paid";
  const needsCheck = AWAITING_VERIFICATION.includes(order.paymentStatus);
  if (!paid && !needsCheck) return null;
  const itemRefunds = itemRefundTotal(order);
  const amount = Math.max(0, order.total - itemRefunds);
  if (amount <= 0 && !needsCheck) return null;
  return { total: order.total, itemRefunds, amount, needsCheck };
}

export function activeItems(order: Pick<Order, "items">) {
  return order.items.filter((i) => i.stockOut?.action !== "refund");
}

export function effectiveTotals(order: Pick<Order, "items" | "subtotal" | "jastipTotal">) {
  const refunded = order.items.filter((i) => i.stockOut?.action === "refund");
  return {
    subtotal: order.subtotal - refunded.reduce((s, i) => s + i.price * i.qty, 0),
    jastip: order.jastipTotal - refunded.reduce((s, i) => s + i.jastipFee * i.qty, 0),
  };
}
