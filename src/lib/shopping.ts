import { flexKeyInfo, orderTypeOf, shoppingKeyOf } from "./dadakan";
import { formatDay, ORDER_FLOW } from "./format";
import { activeItems, refundItem, replaceItem, type ReplacePricing } from "./order-rules";
import { modifierLabel } from "./modifiers";
import { paidAtOf } from "./shortage";
import type { Order, OrderStatus, OrderType, Product, Restaurant, ShoppingState } from "./types";

export const PRE_SHOPPING_STATUSES: OrderStatus[] = ["pending-confirmation", "awaiting-payment", "processing"];

export function nextStatus(status: OrderStatus): OrderStatus | null {
  const i = ORDER_FLOW.indexOf(status);
  return i >= 0 && i < ORDER_FLOW.length - 1 ? ORDER_FLOW[i + 1] : null;
}

export const PACKING_STATUS = nextStatus("shopping") as OrderStatus;

export type KeyMatch = string | ((key: string) => boolean);

export function matchesKey(match: KeyMatch, key: string) {
  return typeof match === "string" ? key === match : !!key && match(key);
}

type PlanOrder = Pick<Order, "id" | "batchId" | "status" | "paymentStatus"> & Partial<Pick<Order, "cancelRequest" | "orderType" | "confirmation">>;

export function planStart<T extends PlanOrder>(orders: T[], batchId: KeyMatch) {
  const inBatch = orders.filter((o) => orderTypeOf(o) !== "antri" && matchesKey(batchId, shoppingKeyOf(o)) && PRE_SHOPPING_STATUSES.includes(o.status));
  const pendingCancel = inBatch.filter((o) => o.cancelRequest?.status === "pending");
  const ready = inBatch.filter((o) => o.cancelRequest?.status !== "pending");
  return {
    start: ready.filter((o) => o.paymentStatus === "paid"),
    unpaid: ready.filter((o) => o.paymentStatus !== "paid" && o.paymentStatus !== "refunded"),
    pendingCancel,
    shopping: orders.filter((o) => matchesKey(batchId, shoppingKeyOf(o)) && o.status === "shopping").length,
  };
}

export function planFinish<T extends PlanOrder>(orders: T[], batchId: KeyMatch) {
  return { finish: orders.filter((o) => orderTypeOf(o) !== "antri" && matchesKey(batchId, shoppingKeyOf(o)) && o.status === "shopping"), next: PACKING_STATUS };
}

export type ShoppingOrderRef = { orderId: string; customerName: string; createdAt: string; qty: number; orderType?: OrderType; paidAt?: string; fulfilled?: number; modifiers?: string };

export type ShoppingItem = {
  productId: string;
  restaurantId: string;
  name: string;
  unit: string;
  price: number;
  qty: number;
  orders: ShoppingOrderRef[];
  allocated?: boolean;
};

export type ShoppingNote = { orderId: string; customerName: string; note: string };

export type ShoppingGroup = {
  restaurantId: string;
  name: string;
  address?: string;
  hours?: string;
  location?: string;
  items: ShoppingItem[];
  notes: ShoppingNote[];
};

export function aggregateShopping(
  orders: Order[],
  batchId: KeyMatch,
  catalog: { restaurants?: Pick<Restaurant, "id" | "name" | "address" | "hours" | "location">[]; products?: Pick<Product, "id" | "unit">[] } = {},
): ShoppingGroup[] {
  const restaurants = new Map((catalog.restaurants ?? []).map((r) => [r.id, r]));
  const units = new Map((catalog.products ?? []).map((p) => [p.id, p.unit]));
  const groups = new Map<string, ShoppingGroup>();
  for (const order of orders) {
    if (orderTypeOf(order) === "antri" || !matchesKey(batchId, shoppingKeyOf(order)) || order.status !== "shopping") continue;
    for (const item of activeItems(order)) {
      const r = restaurants.get(item.restaurantId);
      const group = groups.get(item.restaurantId) ?? {
        restaurantId: item.restaurantId,
        name: r?.name ?? item.restaurantName,
        address: r?.address,
        hours: r?.hours,
        location: r?.location,
        items: [],
        notes: [],
      };
      const note = order.restaurantNotes?.[item.restaurantId];
      if (note && !group.notes.some((n) => n.orderId === order.id)) group.notes.push({ orderId: order.id, customerName: order.customerName, note });
      let row = group.items.find((x) => x.productId === item.productId);
      if (!row) {
        row = { productId: item.productId, restaurantId: item.restaurantId, name: item.name, unit: units.get(item.productId) || item.feeUnit || "pcs", price: item.price, qty: 0, orders: [] };
        group.items.push(row);
      }
      row.qty += item.qty;
      if (typeof item.fulfilledQty === "number" || item.shortage) row.allocated = true;
      const mods = item.modifiers?.length ? modifierLabel(item.modifiers) : "";
      row.orders.push({ orderId: order.id, customerName: order.customerName, createdAt: order.createdAt, qty: item.qty, orderType: orderTypeOf(order), paidAt: paidAtOf(order), ...(typeof item.fulfilledQty === "number" ? { fulfilled: item.fulfilledQty } : {}), ...(mods ? { modifiers: mods } : {}) });
      groups.set(item.restaurantId, group);
    }
  }
  return Array.from(groups.values())
    .map((g) => ({
      ...g,
      notes: [...g.notes].sort((a, b) => a.orderId.localeCompare(b.orderId)),
      items: g.items
        .map((i) => ({ ...i, orders: [...i.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.orderId.localeCompare(a.orderId)) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function itemKey(item: Pick<ShoppingItem, "productId">) {
  return item.productId;
}

export function itemProgress(item: Pick<ShoppingItem, "productId" | "qty">, state: Pick<ShoppingState, "items"> | null) {
  const s = state?.items[itemKey(item)];
  const bought = Math.max(0, Math.min(item.qty, s?.bought ?? 0));
  return { bought, done: !!s?.done || bought >= item.qty };
}

export function groupProgress(group: Pick<ShoppingGroup, "items">, state: Pick<ShoppingState, "items"> | null) {
  return { done: group.items.filter((i) => itemProgress(i, state).done).length, total: group.items.length };
}

export function unfinishedItems(groups: ShoppingGroup[], state: Pick<ShoppingState, "items"> | null) {
  return groups.flatMap((g) => g.items).filter((i) => !itemProgress(i, state).done);
}

export function suggestShortage(orders: ShoppingOrderRef[], shortQty: number) {
  const picked: string[] = [];
  let covered = 0;
  for (const o of orders) {
    if (covered >= shortQty) break;
    picked.push(o.orderId);
    covered += o.qty;
  }
  return picked;
}

export type StockOutInput = { productId: unknown; orderIds: unknown; action: unknown; replacement?: Product; resolution?: unknown; note?: unknown; newChargeId?: () => string; pricing?: ReplacePricing };

export type StockOutPlan = { updates: { orderId: string; patch: Record<string, unknown> }[] } | { error: string; status: number };

export function planStockOut(orders: Order[], input: StockOutInput, by: string, now: string): StockOutPlan {
  if (input.action !== "replace" && input.action !== "refund") return { error: "Pilih ganti varian atau refund.", status: 400 };
  if (typeof input.productId !== "string" || !input.productId) return { error: "Item gak valid.", status: 400 };
  if (!Array.isArray(input.orderIds) || input.orderIds.length === 0) return { error: "Pilih minimal satu pesanan yang kena.", status: 400 };
  const ids = Array.from(new Set(input.orderIds.filter((x): x is string => typeof x === "string")));
  if (ids.length !== input.orderIds.length) return { error: "Daftar pesanan gak valid.", status: 400 };
  const updates: { orderId: string; patch: Record<string, unknown> }[] = [];
  for (const id of ids) {
    const order = orders.find((o) => o.id === id);
    if (!order) return { error: `Pesanan ${id} gak ketemu.`, status: 404 };
    const result =
      input.action === "replace"
        ? replaceItem(order, { productId: input.productId, replacement: input.replacement, resolution: input.resolution, note: input.note, chargeId: input.newChargeId?.(), pricing: input.pricing, by, now })

        : refundItem(order, { productId: input.productId, by, now });
    if ("error" in result) return { error: `${id}: ${result.error}`, status: result.status };
    updates.push({ orderId: id, patch: result.patch });
  }
  return { updates };
}

export const MAX_ACTUAL_TOTAL = 100_000_000;

export function parseActualTotal(raw: unknown): { amount: number | null } | { error: string } {
  if (raw === null || raw === undefined || raw === "") return { amount: null };
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > MAX_ACTUAL_TOTAL) return { error: "Total belanja harus angka bulat 0 sampai 100 juta." };
  return { amount: raw };
}

export function shoppingExpenseId(batchId: string, restaurantId: string) {
  return `shopping-${batchId}-${restaurantId}`;
}

export function shoppingExpense(batch: { id: string; number?: number }, restaurant: { id: string; name: string }, amount: number | null) {
  const id = shoppingExpenseId(batch.id, restaurant.id);
  if (!amount) return { id, data: null };
  const flex = flexKeyInfo(batch.id);
  return {
    id,
    data: {
      label: `Belanja ${restaurant.name}${flex ? ` · ${flex.type === "prioritas" ? "Prioritas" : "Dadakan"} ${formatDay(flex.date)}` : batch.number ? ` · Batch #${batch.number}` : ""}`,
      amount,
      batchId: batch.id,
      restaurantId: restaurant.id,
      source: "shopping" as const,
    },
  };
}

export function mapsUrl(name: string, address?: string, location?: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address || location].filter(Boolean).join(", "))}`;
}
