import { orderTypeOf } from "./dadakan";
import { rupiah } from "./format";
import { adjustmentFor, refundableTotal, refundedSoFar, replacementDelta, replacementPriceCheck, voucherShare, type ReplacePricing } from "./order-rules";
import { chargesOf, fulfilledQtyOf, shortageOf, shortageRefundAmount } from "./price-adjust";
import { refundTaxFor } from "./tax";
import type { ExtraCharge, ItemShortage, Order, OrderItem, OrderType, Product, Restaurant, ShortageSubstitute } from "./types";

export { refundableTotal, refundedSoFar };

export type AllocationOrder = { orderId: string; customerName: string; qty: number; orderType: OrderType; paidAt: string; createdAt: string };

export function paidAtOf(order: Pick<Order, "createdAt"> & Partial<Pick<Order, "verifiedAt" | "proof">>) {
  return order.verifiedAt || order.proof?.uploadedAt || order.createdAt;
}

export function allocationOrders(orders: Order[], productId: string): AllocationOrder[] {
  return orders.flatMap((o) => {
    const item = o.items.find((i) => i.productId === productId && i.stockOut?.action !== "refund");
    return item ? [{ orderId: o.id, customerName: o.customerName, qty: item.qty, orderType: orderTypeOf(o), paidAt: paidAtOf(o), createdAt: o.createdAt }] : [];
  });
}

export function allocationRank(a: AllocationOrder, b: AllocationOrder) {
  const pa = a.orderType === "prioritas" ? 0 : 1;
  const pb = b.orderType === "prioritas" ? 0 : 1;
  return pa - pb || a.paidAt.localeCompare(b.paidAt) || a.createdAt.localeCompare(b.createdAt) || a.orderId.localeCompare(b.orderId);
}

export function defaultAllocation(orders: AllocationOrder[], bought: number): Record<string, number> {
  let left = Math.max(0, bought);
  const out: Record<string, number> = {};
  for (const o of [...orders].sort(allocationRank)) {
    const give = Math.min(o.qty, left);
    out[o.orderId] = give;
    left -= give;
  }
  return out;
}

export function allocationError(orders: AllocationOrder[], bought: number, allocation: Record<string, number>) {
  const total = orders.reduce((s, o) => s + o.qty, 0);
  if (!Number.isInteger(bought) || bought < 0 || bought > total) return `Jumlah dibeli harus 0 sampai ${total}.`;
  for (const o of orders) {
    const v = allocation[o.orderId];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > o.qty) return `Alokasi ${o.orderId} harus 0 sampai ${o.qty}.`;
  }
  if (Object.keys(allocation).some((id) => !orders.some((o) => o.orderId === id))) return "Ada pesanan yang gak pesan item ini.";
  const sum = orders.reduce((s, o) => s + allocation[o.orderId], 0);
  if (sum !== bought) return `Total alokasi ${sum}, harus sama dengan jumlah dibeli (${bought}).`;
  return null;
}

export type ReplacementInfo = Pick<Product, "id" | "name" | "price" | "restaurantId"> & Partial<Pick<Product, "feeGroupId" | "feeOverride" | "isBundle" | "isDrink">>;

export type SubstituteInput =
 { productId?: unknown; qty?: unknown; resolution?: unknown; note?: unknown };
export type AllocationInput = { orderId: string; qty: number; substitute?: SubstituteInput | null };

type ShortageOrder = Pick<Order, "items"> & Partial<Pick<Order, "jastipTotal" | "voucherDiscount" | "taxes" | "taxTotal">>;
type ShortageItem = Pick<OrderItem, "price" | "jastipFee" | "qty"> & Partial<Pick<OrderItem, "restaurantId">>;

export function shortageRefundParts(order: ShortageOrder, item: ShortageItem, refundQty: number) {
  if (refundQty <= 0) return { amount: 0, tax: 0 };
  const share = voucherShare(order, item);
  const voucherCut = item.qty > 0 ? Math.round((share * refundQty) / item.qty) : 0;
  const tax = item.restaurantId ? refundTaxFor(order, item.restaurantId, item.price * refundQty) : 0;
  return { amount: Math.max(0, (item.price + item.jastipFee) * refundQty - voucherCut + tax), tax };
}

export function shortageRefundFor(order: ShortageOrder, item: ShortageItem, refundQty: number) {
  return shortageRefundParts(order, item, refundQty).amount;
}

export type ShortageResult = { patch: Record<string, unknown>; shortage: ItemShortage | null } | { error: string; status: number };

export function shortageForOrder(
  order: Order,
  input: { productId: string; fulfilled: number; substitute?: SubstituteInput | null; replacement?: ReplacementInfo; chargeId?: string; pricing?: ReplacePricing; by: string; now: string },
): ShortageResult {
  const fail = (status: number, error: string) => ({ error: `${order.id}: ${error}`, status });
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  if (order.status === "completed") return fail(409, "Pesanan ini udah selesai.");
  const idx = order.items.findIndex((i) => i.productId === input.productId);
  if (idx < 0) return fail(404, "Item gak ada di pesanan ini.");
  const item = order.items[idx];
  if (item.stockOut) return fail(409, "Item ini udah ditandai habis.");
  if (item.shortage) return fail(409, "Stok item ini udah dibagi.");
  const fulfilled = input.fulfilled;
  if (!Number.isInteger(fulfilled) || fulfilled < 0 || fulfilled > item.qty) return fail(400, "Alokasi gak valid.");
  const short = item.qty - fulfilled;
  if (short === 0) {
    if (input.substitute) return fail(400, "Pesanan ini gak kekurangan, gak perlu ganti varian.");
    const next: OrderItem = { ...item, fulfilledQty: fulfilled };
    return { patch: { items: order.items.map((i, j) => (j === idx ? next : i)) }, shortage: null };
  }

  let substitute: ShortageSubstitute | null = null;
  let charge: ExtraCharge | null = null;
  const sub = input.substitute;
  if (sub) {
    const r = input.replacement;
    if (!r) return fail(404, "Produk pengganti gak ketemu.");
    if (r.id === item.productId) return fail(400, "Pilih produk pengganti yang beda.");
    if (r.restaurantId !== item.restaurantId) return fail(400, "Produk pengganti harus dari resto yang sama.");
    const qty = sub.qty;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > short) return fail(400, `Jumlah pengganti 1 sampai ${short}.`);
    const delta = replacementDelta(order, idx, r, qty, input.pricing);
    const priceError = replacementPriceCheck(delta.total, sub);
    if (priceError && "error" in priceError) return fail(priceError.status, priceError.error);
    const adj = adjustmentFor(delta, { resolution: sub.resolution, note: sub.note, chargeId: input.chargeId, reason: `Stok kurang: ${item.name} → ${r.name} (${qty}×)`, productId: r.id, by: input.by, now: input.now });
    if ("error" in adj) return fail(adj.status, adj.error);
    charge = adj.charge;
    substitute = { productId: r.id, name: r.name, price: r.price, qty, ...(delta.newFee ? { fee: delta.newFee.amount } : {}), ...(adj.priceAdjustment ? { priceAdjustment: adj.priceAdjustment } : {}) };
  }

  const refundQty = short - (substitute?.qty ?? 0);
  const refund = shortageRefundParts(order, item, refundQty);
  const refundAmount = refund.amount;
  const draft: ItemShortage = {
    qty: short,
    resolution: substitute ? "substitute" : "refund",
    refundQty,
    refundAmount,
    ...(refund.tax ? { refundTax: refund.tax } : {}),
    substitute,
    status: "pending",
    at: input.now,
    by: input.by,
  };
  const owed = shortageRefundAmount({ shortage: draft });
  const shortage: ItemShortage = { ...draft, status: owed > 0 ? "pending" : "none" };
  if (owed > 0 && refundedSoFar(order) + owed > refundableTotal(order)) return fail(409, `Total refund ${rupiah(refundedSoFar(order) + owed)} melebihi yang dibayar ${rupiah(refundableTotal(order))}.`);
  const next: OrderItem = { ...item, fulfilledQty: fulfilled, shortage };
  const patch: Record<string, unknown> = { items: order.items.map((i, j) => (j === idx ? next : i)) };
  if (charge) patch.extraCharges = [...chargesOf(order), charge];
  return { patch, shortage };
}

export type ShortagePlanInput = {
  productId: unknown;
  bought: unknown;
  allocations: unknown;
  replacements?: Map<string, ReplacementInfo>;
  newChargeId?: () => string;
  pricing?: ReplacePricing;
};

export type ShortagePlan = { updates: { orderId: string; patch: Record<string, unknown> }[]; bought: number } | { error: string; status: number };

export function parseAllocations(raw: unknown): AllocationInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return null;
  const out: AllocationInput[] = [];
  for (const a of raw) {
    const r = a && typeof a === "object" ? (a as Record<string, unknown>) : {};
    if (typeof r.orderId !== "string" || typeof r.qty !== "number") return null;
    if (out.some((x) => x.orderId === r.orderId)) return null;
    const substitute = r.substitute && typeof r.substitute === "object" ? (r.substitute as SubstituteInput) : null;
    out.push({ orderId: r.orderId, qty: r.qty, substitute });
  }
  return out;
}

export function planShortage(orders: Order[], input: ShortagePlanInput, by: string, now: string): ShortagePlan {
  if (typeof input.productId !== "string" || !input.productId) return { error: "Item gak valid.", status: 400 };
  const productId = input.productId;
  const allocations = parseAllocations(input.allocations);
  if (!allocations) return { error: "Daftar alokasi gak valid.", status: 400 };
  if (typeof input.bought !== "number") return { error: "Jumlah dibeli gak valid.", status: 400 };
  const refs = allocationOrders(orders, productId);
  if (!refs.length) return { error: "Gak ada pesanan yang lagi dibelanjakan dengan item ini.", status: 404 };
  if (orders.some((o) => o.items.some((i) => i.productId === productId && i.shortage))) return { error: "Stok item ini udah dibagi. Muat ulang halaman ya.", status: 409 };
  if (refs.length !== allocations.length) return { error: "Alokasi harus mencakup semua pesanan yang berisi item ini. Muat ulang halaman ya.", status: 409 };
  const map = Object.fromEntries(allocations.map((a) => [a.orderId, a.qty]));
  const problem = allocationError(refs, input.bought, map);
  if (problem) return { error: problem, status: 400 };
  const updates: { orderId: string; patch: Record<string, unknown> }[] = [];
  for (const a of allocations) {
    const order = orders.find((o) => o.id === a.orderId)!;
    const subId = typeof a.substitute?.productId === "string" ? a.substitute.productId : null;
    if (a.substitute && !subId) return { error: `${a.orderId}: Pilih produk pengganti.`, status: 400 };
    const res = shortageForOrder(order, {
      productId,
      fulfilled: a.qty,
      substitute: a.substitute,
      replacement: subId ? input.replacements?.get(subId) : undefined,
      chargeId: input.newChargeId?.(),
      pricing: input.pricing,
      by,
      now,
    });
    if ("error" in res) return res;
    updates.push({ orderId: a.orderId, patch: res.patch });
  }
  return { updates, bought: input.bought };
}

export function allUnfulfilled(order: Pick<Order, "items">) {
  return order.items.length > 0 && order.items.every((i) => fulfilledQtyOf(i) === 0 && !shortageOf(i)?.substitute && i.stockOut?.action !== "replace");
}

export type DeliveredLine = { productId: string; name: string; qty: number; price: number; fee: number; substituteFor?: string };

export function deliveredLines(item: OrderItem): DeliveredLine[] {
  const out: DeliveredLine[] = [];
  const got = fulfilledQtyOf(item);
  if (got > 0) out.push({ productId: item.productId, name: item.name, qty: got, price: item.price, fee: item.jastipFee });
  const sub = shortageOf(item)?.substitute;
  if (sub) out.push({ productId: sub.productId, name: sub.name, qty: sub.qty, price: sub.price, fee: sub.fee ?? item.jastipFee, substituteFor: item.name });
  return out;
}

export function shortageHandling(item: OrderItem) {
  const sh = shortageOf(item);
  if (!sh) return "";
  const parts: string[] = [];
  if (sh.substitute) parts.push(`ganti ${sh.substitute.qty}× ${sh.substitute.name}`);
  if (sh.refundQty > 0) parts.push(`refund ${sh.refundQty}× ${rupiah(sh.refundAmount)}`);
  const adj = sh.substitute?.priceAdjustment;
  if (adj?.type === "pricier") parts.push(`kurang bayar ${rupiah(adj.amount)}`);
  if (adj?.type === "cheaper" && adj.resolution === "refund") parts.push(`refund selisih ${rupiah(adj.amount)}`);
  if (adj?.type === "cheaper" && adj.resolution === "other") parts.push(`selisih ${rupiah(adj.amount)}: ${adj.note}`);
  return parts.join(", ");
}

export const SHORTAGE_STATUS_LABEL = { pending: "refund lagi diproses", refunded: "refund udah ditransfer", none: "gak ada refund" } as const;

export function shortageSummary(order: Pick<Order, "id" | "customerName" | "items">) {
  const lines = order.items.filter((i) => shortageOf(i)).map((i) => `• ${i.name}: dapat ${fulfilledQtyOf(i)} dari ${i.qty} (${shortageHandling(i)})`);
  if (!lines.length) return null;
  const refund = order.items.reduce((s, i) => s + shortageRefundAmount(i), 0);
  return [
    `Halo kak ${order.customerName}, maaf ya, ada stok yang kurang waktu kami belanja pesanan ${order.id}:`,
    ...lines,
    refund > 0 ? `Total refund ${rupiah(refund)} bakal kami transfer. Mohon kirim nomor rekening/e-wallet buat refund ya.` : null,
    "Kalau ada pertanyaan, balas chat ini aja.",
  ].filter(Boolean).join("\n");
}

type RuleRestaurant = Pick<Restaurant, "id" | "name"> & { feeRule?: Pick<Restaurant["feeRule"], "minQty" | "boxMultiple" | "unit"> };

export function shortageWarnings(order: Pick<Order, "items"> & Partial<Pick<Order, "boxRestaurantIds">>, restaurants: RuleRestaurant[], drinkIds: Set<string> = new Set()) {
  const out: string[] = [];
  const byRestaurant = new Map<string, number>();
  for (const i of order.items) {
    if (!shortageOf(i)) continue;
    byRestaurant.set(i.restaurantId, 0);
  }
  for (const rid of byRestaurant.keys()) {
    const total = order.items
      .filter((i) => i.restaurantId === rid && !drinkIds.has(i.productId))
      .reduce((s, i) => s + deliveredLines(i).reduce((x, l) => x + l.qty, 0), 0);
    const r = restaurants.find((x) => x.id === rid);
    const name = r?.name ?? order.items.find((i) => i.restaurantId === rid)?.restaurantName ?? "Resto";
    const box = r?.feeRule?.boxMultiple ?? 0;
    const min = r?.feeRule?.minQty ?? 0;
    if (box > 1 && order.boxRestaurantIds?.includes(rid) && total % box !== 0) out.push(`${name} jadi ${total} pcs, gak pas kelipatan box ${box}.`);
    if (min > 1 && total > 0 && total < min) out.push(`${name} jadi ${total} pcs, kurang dari minimal ${min} pcs.`);
  }
  return out;
}

export function shortageNotifyOrders(orders: Pick<Order, "id" | "items">[]) {
  return orders
    .map((o) => ({ orderId: o.id, lines: o.items.filter((i) => shortageOf(i)).map((i) => ({ name: i.name, fulfilled: fulfilledQtyOf(i), qty: i.qty, handling: shortageHandling(i) })) }))
    .filter((o) => o.lines.length > 0);
}
