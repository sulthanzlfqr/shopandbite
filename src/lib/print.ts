import { taxRowsFor } from "./tax";
import { orderRestaurantNotes } from "./restaurant-notes";
import { itemRefundTotal } from "./order-rules";
import { chargesOf, chargeTotals, cheaperOf, priceDiffTotal, shortageOf, shortageRefundAmount } from "./price-adjust";
import { deliveredLines } from "./shortage";
import { modifierLabel } from "./modifiers";
import { matchesKey, PACKING_STATUS } from "./shopping";
import { combinedDateOf, shoppingKeyMatch } from "./shopping-hub";
import { dadakanDateFromKey, orderTypeOf, shoppingKeyOf } from "./dadakan";
import type { Order, OrderItem, Product } from "./types";

export type PrintFormat = "thermal" | "a6" | "a4";
export type PrintFilter = "all" | "packing" | "unprinted";

export const PRINT_FORMATS: Record<PrintFormat, { label: string; page: string; width: number; height: number; perPage: number }> = {
  thermal: { label: "Label 100×150 mm", page: "100mm 150mm", width: 100, height: 150, perPage: 1 },
  a6: { label: "A6", page: "105mm 148mm", width: 105, height: 148, perPage: 1 },
  a4: { label: "A4 (4 label)", page: "210mm 297mm", width: 105, height: 148.5, perPage: 4 },
};

export const PRINT_FILTERS: Record<PrintFilter, string> = {
  all: "Semua order",
  packing: "Status packing",
  unprinted: "Belum dicetak",
};

export const FORMAT_STORAGE_KEY = "shopandbite-print-format";

export function isPrintFormat(value: unknown): value is PrintFormat {
  return typeof value === "string" && value in PRINT_FORMATS;
}

export function isPrintFilter(value: unknown): value is PrintFilter {
  return typeof value === "string" && value in PRINT_FILTERS;
}

type PrintOrder = Pick<Order, "id" | "batchId" | "status" | "createdAt"> & Partial<Pick<Order, "printedAt" | "orderType" | "confirmation" | "paymentStatus">>;

export function printableOrders<T extends PrintOrder>(orders: T[], query: { batchId?: string | null; orderId?: string | null; filter: PrintFilter; batches?: { id: string; shoppingDate: string }[] }) {
  if (query.orderId) return orders.filter((o) => o.id === query.orderId && orderTypeOf(o) !== "antri");
  if (!query.batchId) return [];
  const paidOnly = dadakanDateFromKey(query.batchId) !== null || combinedDateOf(query.batchId) !== null;
  const match = shoppingKeyMatch(query.batchId, query.batches ?? []);
  return orders
    .filter((o) => orderTypeOf(o) !== "antri" && matchesKey(match, shoppingKeyOf(o)) && o.status !== "cancelled" && (!paidOnly || o.paymentStatus === "paid"))
    .filter((o) => (query.filter === "packing" ? o.status === PACKING_STATUS : query.filter === "unprinted" ? !o.printedAt : true))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export type LabelLine = { name: string; qty: number; unit: string; replacedFrom?: string; ordered?: number; modifiers?: string };

export function labelGroups(order: Pick<Order, "items"> & Partial<Pick<Order, "restaurantNotes">>, products: Pick<Product, "id" | "unit">[] = []) {
  const units = new Map(products.map((p) => [p.id, p.unit]));
  const groups = new Map<string, LabelLine[]>();
  const notes = new Map<string, string>();
  for (const item of order.items) {
    const note = order.restaurantNotes?.[item.restaurantId];
    if (note && !notes.has(item.restaurantName)) notes.set(item.restaurantName, note);
    if (item.stockOut?.action === "refund") continue;
    const list = groups.get(item.restaurantName) ?? [];
    const mods = item.modifiers?.length ? modifierLabel(item.modifiers) : undefined;
    if (shortageOf(item) || typeof item.fulfilledQty === "number") {
      for (const l of deliveredLines(item)) {
        list.push({ name: l.name, qty: l.qty, unit: units.get(l.productId) || item.feeUnit || "pcs", ...(l.substituteFor ? { replacedFrom: l.substituteFor } : { ordered: item.qty, ...(mods ? { modifiers: mods } : {}) }) });
      }
    } else {
      list.push({
        name: item.name,
        qty: item.qty,
        unit: units.get(item.productId) || item.feeUnit || "pcs",
        replacedFrom: item.stockOut?.action === "replace" ? item.stockOut.from.name : undefined,
        ...(mods ? { modifiers: mods } : {}),
      });
    }
    if (list.length) groups.set(item.restaurantName, list);
  }
  return Array.from(groups.entries()).map(([restaurant, items]) => ({ restaurant, items, ...(notes.get(restaurant) ? { note: notes.get(restaurant) } : {}) }));
}

export function notaLines(order: Pick<Order, "items" | "subtotal" | "jastipTotal" | "total" | "deliveryFee"> & Partial<Pick<Order, "voucher" | "extraCharges" | "taxes" | "taxTotal" | "restaurantNotes">>) {
  const refunds = order.items.filter((i): i is OrderItem & { stockOut: { action: "refund"; amount: number } } => i.stockOut?.action === "refund");
  const cheaper = order.items.flatMap((i) => {
    const adj = cheaperOf(i);
    return adj?.resolution === "refund" ? [{ productId: `${i.productId}-diff`, name: `selisih ${i.name}`, amount: adj.amount }] : [];
  });
  const shortages = order.items.flatMap((i) => {
    const amount = shortageRefundAmount(i);
    return amount > 0 ? [{ productId: `${i.productId}-short`, name: `kurang ${shortageOf(i)?.qty ?? 0}× ${i.name}`, amount }] : [];
  });
  const refundTotal = itemRefundTotal(order);
  const charges = chargeTotals(order);
  return {
    items: order.items.flatMap((i) =>
      shortageOf(i) || typeof i.fulfilledQty === "number"
        ? deliveredLines(i).map((l) => ({ productId: l.substituteFor ? `${i.productId}-sub-${l.productId}` : i.productId, name: l.substituteFor ? `${l.name} (ganti ${l.substituteFor})` : `${l.name} (dapat ${l.qty}/${i.qty})`, qty: l.qty, price: l.price, fee: l.fee, refunded: false }))
        : [{ productId: i.productId, name: i.name, qty: i.qty, price: i.price, fee: i.jastipFee, refunded: i.stockOut?.action === "refund" }],
    ),
    subtotal: order.subtotal,
    jastip: order.jastipTotal,
    taxes: taxRowsFor(order).map((t) => ({ restaurantId: t.restaurantId, label: `${t.label} (${t.restaurantName})`, amount: t.taxAmount })),
    voucher:
 order.voucher ? { code: order.voucher.code, discount: order.voucher.discount } : null,
    legacyDelivery: order.deliveryFee,
    total: order.total,
    refunds: [...refunds.map((i) => ({ productId: i.productId, name: i.name, amount: i.stockOut.amount })), ...cheaper, ...shortages],
    refundTotal,
    priceDiff: priceDiffTotal(order),
    charges: chargesOf(order).map((c) => ({ id: c.id, reason: c.reason, amount: c.amount, status: c.status })),
    extraPaid: charges.paid,
    extraOutstanding: charges.outstanding,
    net: order.total + charges.paid - refundTotal,
    restaurantNotes: orderRestaurantNotes(order),
  };
}

export function chunk<T>(list: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function adminOrderPath(orderId: string) {
  return `/admin/orders?open=${encodeURIComponent(orderId)}`;
}
