import { lineTotal } from "./cart-check";
import { newCharge } from "./extra-charges";
import { chargesOf, chargeTotals, cheaperOf, cheaperRefundTotal, priceDiffTotal, shortageCheaper, shortageOf, shortageRefundAmount, stockRefundTotal } from "./price-adjust";
import { AWAITING_VERIFICATION } from "./proof/rules";
import { ANTRI_LOCKED_MESSAGE, queueStarted } from "./antri";
import { rupiah } from "./format";
import type { ExtraCharge, Order, OrderItem, OrderStatus, PriceAdjustment, Product } from "./types";

export const LOCKED_STATUSES: OrderStatus[] = ["shopping", "ready-to-ship", "shipping", "completed"];

export const REFUND_NEEDS_CHECK_MESSAGE = "Bukti bayar belum diverifikasi. Cek dulu uangnya udah masuk atau belum sebelum refund.";

export const LOCKED_MESSAGE = "Pesanan udah masuk tahap belanja, jadi gak bisa diubah atau dibatalkan lagi.";

type RuleOrder = Pick<Order, "status" | "paymentStatus" | "total" | "items"> & Partial<Pick<Order, "cancelRequest" | "refund" | "jastipTotal" | "voucherDiscount" | "extraCharges" | "orderType" | "queue">>;

export function voucherShare(order: Partial<Pick<Order, "jastipTotal" | "voucherDiscount">>, item: Pick<OrderItem, "jastipFee" | "qty">) {
  const discount = order.voucherDiscount ?? 0;
  const jastip = order.jastipTotal ?? 0;
  if (discount <= 0 || jastip <= 0) return 0;
  return Math.min(item.jastipFee * item.qty, Math.round((discount * item.jastipFee * item.qty) / jastip));
}

export type RuleResult = { patch: Record<string, unknown>; cancelled?: boolean } | { error: string; status: number };

const fail = (status: number, error: string): RuleResult => ({ error, status });

type LockOrder = Pick<Order, "status"> & Partial<Pick<Order, "orderType" | "queue">>;

export function orderLocked(order: LockOrder) {
  return LOCKED_STATUSES.includes(order.status) || queueStarted(order);
}

export function lockedMessage(order: LockOrder) {
  return queueStarted(order) ? ANTRI_LOCKED_MESSAGE : LOCKED_MESSAGE;
}

export function canEditOrder(order: LockOrder) {
  return order.status !== "cancelled" && !orderLocked(order);
}

export function canRequestCancel(order: LockOrder & Partial<Pick<Order, "cancelRequest">>) {
  return canEditOrder(order) && order.cancelRequest?.status !== "pending";
}

export function hasPendingCancel(order: Partial<Pick<Order, "cancelRequest">> & Pick<Order, "status">) {
  return order.status !== "cancelled" && order.cancelRequest?.status === "pending";
}

function editGuard(order: LockOrder): RuleResult | null {
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  if (orderLocked(order)) return fail(409, lockedMessage(order));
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
  if (orderLocked(order)) return fail(409, lockedMessage(order));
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

export type ReplaceInput = { productId: unknown; replacement: Product | undefined; resolution?: unknown; note?: unknown; chargeId?: string; by: string; now: string };

export function replacementPriceCheck(item: Pick<OrderItem, "price" | "qty">, replacement: Pick<Product, "price">, input: { resolution?: unknown; note?: unknown }): RuleResult | null {
  if (replacement.price >= item.price) return null;
  if (input.resolution !== "refund" && input.resolution !== "other") return fail(400, `Pengganti lebih murah ${rupiah((item.price - replacement.price) * item.qty)}. Pilih selisihnya direfund atau sesuai kesepakatan.`);
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (input.resolution === "other" && note.length < 3) return fail(400, "Tulis catatan kesepakatan dengan customer dulu ya (minimal 3 karakter).");
  if (note.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
  return null;
}

export function replaceItem(order: RuleOrder, input: ReplaceInput): RuleResult {
  const guard = stockOutGuard(order);
  if (guard) return guard;
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  if (item.stockOut) return fail(409, "Item ini udah ditandai habis.");
  if (item.shortage) return fail(409, "Stok item ini udah dibagi di mode belanja.");
  const r = input.replacement;
  if (!r) return fail(404, "Produk pengganti gak ketemu.");
  if (r.id === item.productId) return fail(400, "Pilih produk pengganti yang beda.");
  if (r.restaurantId !== item.restaurantId) return fail(400, "Produk pengganti harus dari resto yang sama.");
  if (order.items.some((i) => i.productId === r.id)) return fail(409, "Produk pengganti udah ada di pesanan ini.");
  const priceError = replacementPriceCheck(item, r, input);
  if (priceError) return priceError;
  const delta = (r.price - item.price) * item.qty;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  let priceAdjustment: PriceAdjustment | null = null;
  let charge: ExtraCharge | null = null;
  if (delta < 0) {
    priceAdjustment =
      input.resolution === "other"
        ? { type: "cheaper", amount: -delta, resolution: "other", note, status: "settled" }
        : { type: "cheaper", amount: -delta, resolution: "refund", ...(note ? { note } : {}), status: "pending" };
  } else if (delta > 0) {
    if (!input.chargeId) return fail(500, "Gagal bikin tagihan tambahan.");
    charge = newCharge({ id: input.chargeId, reason: `Ganti varian ${item.name} → ${r.name} (${item.qty}×)`, amount: delta, productId: r.id, by: input.by, now: input.now });
    priceAdjustment = { type: "pricier", amount: delta, chargeId: input.chargeId };
  }
  const next: OrderItem = {
    ...item,
    productId: r.id,
    name: r.name,
    price: r.price,
    stockOut: { action: "replace", from: { productId: item.productId, name: item.name, price: item.price }, at: input.now, by: input.by, ...(priceAdjustment ? { priceAdjustment } : {}) },
  };
  const patch: Record<string, unknown> = { items: order.items.map((i, j) => (j === idx ? next : i)) };
  if (charge) patch.extraCharges = [...chargesOf(order), charge];
  return { patch };
}

export function refundItem(order: RuleOrder, input: { productId: unknown; by: string; now: string }): RuleResult {
  const guard = stockOutGuard(order);
  if (guard) return guard;
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  if (item.stockOut) return fail(409, "Item ini udah ditandai habis.");
  if (item.shortage) return fail(409, "Stok item ini udah dibagi di mode belanja.");
  const next: OrderItem = { ...item, stockOut: { action: "refund", amount: lineTotal(item) - voucherShare(order, item), status: "pending", at: input.now, by: input.by } };
  return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
}

export function markItemRefunded(order: RuleOrder, input: { productId: unknown; note?: unknown; refundedAt?: unknown; now: string }): RuleResult {
  const idx = itemIndex(order, input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  const so = item.stockOut;
  const cheaper = cheaperOf(item);
  const shortage = shortageOf(item);
  if (!so && shortage && shortageRefundAmount(item) > 0) {
    if (shortage.status === "refunded") return fail(409, "Refund kekurangan item ini udah ditandai selesai.");
    const refundedAtShort = parseDate(input.refundedAt, input.now);
    if (!refundedAtShort) return fail(400, "Tanggal refund gak valid.");
    const noteShort = typeof input.note === "string" ? input.note.trim() : "";
    if (noteShort.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
    const sc = shortageCheaper(item);
    const substitute = shortage.substitute && sc?.resolution === "refund" ? { ...shortage.substitute, priceAdjustment: { ...sc, status: "refunded" as const, refundedAt: refundedAtShort } } : shortage.substitute;
    const next: OrderItem = { ...item, shortage: { ...shortage, status: "refunded", refundedAt: refundedAtShort, ...(noteShort ? { refundNote: noteShort } : {}), ...(substitute ? { substitute } : {}) } };
    return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
  }
  const refundable = (so?.action === "refund" && so.status) || (cheaper?.resolution === "refund" && cheaper.status) || null;
  if (!so || !refundable) return fail(409, "Item ini gak punya refund.");
  if (refundable === "refunded") return fail(409, "Refund item ini udah ditandai selesai.");
  const refundedAt = parseDate(input.refundedAt, input.now);
  if (!refundedAt) return fail(400, "Tanggal refund gak valid.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 300) return fail(400, "Catatan maksimal 300 karakter.");
  if (so.action === "replace" && cheaper && cheaper.resolution === "refund") {
    const adjusted = { ...cheaper, status: "refunded" as const, refundedAt, ...(note ? { refundNote: note } : {}) };
    const next: OrderItem = { ...item, stockOut: { ...so, priceAdjustment: adjusted } };
    return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
  }
  if (so.action !== "refund") return fail(409, "Item ini gak punya refund.");
  const next: OrderItem = { ...item, stockOut: { ...so, status: "refunded", refundedAt, ...(note ? { note } : {}) } };
  return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) } };
}

export function customerEditGuard(order: Pick<Order, "status">): RuleResult | null {
  return editGuard(order);
}

export function itemRefundTotal(order: Pick<Order, "items">) {
  return stockRefundTotal(order) + cheaperRefundTotal(order);
}

export function cancelRefundPlan(order: Pick<Order, "paymentStatus" | "total" | "items"> & Partial<Pick<Order, "extraCharges">>) {
  const paid = order.paymentStatus === "paid";
  const needsCheck = AWAITING_VERIFICATION.includes(order.paymentStatus);
  if (!paid && !needsCheck) return null;
  const itemRefunds = itemRefundTotal(order);
  const extraPaid = chargeTotals(order).paid;
  const amount = Math.max(0, order.total + extraPaid - itemRefunds);
  if (amount <= 0 && !needsCheck) return null;
  return { total: order.total, itemRefunds, extraPaid, amount, needsCheck };
}

export function activeItems(order: Pick<Order, "items">) {
  return order.items.filter((i) => i.stockOut?.action !== "refund");
}

export function effectiveTotals(order: Pick<Order, "items" | "subtotal" | "jastipTotal">) {
  const refundedQty = (i: OrderItem) => (i.stockOut?.action === "refund" ? i.qty : shortageOf(i)?.refundQty ?? 0);
  return {
    subtotal: order.subtotal - order.items.reduce((s, i) => s + i.price * refundedQty(i), 0) + priceDiffTotal(order),
    jastip: order.jastipTotal - order.items.reduce((s, i) => s + i.jastipFee * refundedQty(i), 0),
  };
}
