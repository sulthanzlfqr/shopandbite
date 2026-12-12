import { addDays, dadakanShoppingKey, flexKeyInfo, orderTypeOf, prioritasShoppingKey, shoppingKeyOf } from "./dadakan";
import { formatDay } from "./format";
import { activeItems } from "./order-rules";
import { deliveredLines } from "./shortage";
import { aggregateShopping, itemProgress, matchesKey, type KeyMatch } from "./shopping";
import type { Batch, Order, OrderType, ShoppingState } from "./types";

export const COMBINED_PREFIX = "gabungan-";

export function combinedKey(date: string) {
  return `${COMBINED_PREFIX}${date}`;
}

export function combinedDateOf(key: string) {
  if (!key.startsWith(COMBINED_PREFIX)) return null;
  const date = key.slice(COMBINED_PREFIX.length);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

export function isCombinedKey(key: string) {
  return combinedDateOf(key) !== null;
}

type HubBatch = Pick<Batch, "id" | "number" | "name" | "shoppingDate">;

export function combinedMembers(date: string, batches: Pick<Batch, "id" | "shoppingDate">[]) {
  return [...batches.filter((b) => b.shoppingDate?.slice(0, 10) === date).map((b) => b.id), dadakanShoppingKey(date), prioritasShoppingKey(date)];
}

export function shoppingKeyMatch(key: string, batches: Pick<Batch, "id" | "shoppingDate">[]): KeyMatch {
  const date = combinedDateOf(key);
  if (!date) return key;
  const members = new Set(combinedMembers(date, batches));
  return (k: string) => members.has(k);
}

export function combinedLabel(date: string) {
  return `Gabungan hari ini · ${formatDay(date)}`;
}

export function combinedPath(date: string) {
  return `/admin/shopping/hari-ini?tanggal=${date}`;
}

export type HubType = Exclude<OrderType, "antri">;
export type HubStatus = "idle" | "shopping" | "done";

export const HUB_STATUS_LABEL: Record<HubStatus, string> = { idle: "Belum mulai", shopping: "Lagi belanja", done: "Selesai belanja" };
export const HUB_TYPE_ORDER: Record<HubType, number> = { prioritas: 0, dadakan: 1, batch: 2 };

export type HubGroup = {
  key: string;
  type: HubType;
  date: string;
  batch?: HubBatch;
  paid: number;
  unpaid: number;
  ready: number;
  shopping: number;
  after: number;
  earliestDeliverBy?: string;
  paidIds: string[];
  status: HubStatus;
};

const AFTER_SHOPPING = ["ready-to-ship", "shipping", "completed"];

export function hubStatus(g: Pick<HubGroup, "ready" | "shopping" | "after">): HubStatus {
  if (g.shopping > 0) return "shopping";
  if (g.ready > 0) return "idle";
  return g.after > 0 ? "done" : "idle";
}

export function shoppingGroups(orders: Order[], batches: HubBatch[]): HubGroup[] {
  const map = new Map<string, HubGroup>();
  for (const b of batches) {
    map.set(b.id, { key: b.id, type: "batch", date: b.shoppingDate?.slice(0, 10) ?? "", batch: b, paid: 0, unpaid: 0, ready: 0, shopping: 0, after: 0, paidIds: [], status: "idle" });
  }
  for (const o of orders) {
    if (orderTypeOf(o) === "antri" || o.status === "cancelled") continue;
    const key = shoppingKeyOf(o);
    if (!key) continue;
    let g = map.get(key);
    if (!g) {
      const info = flexKeyInfo(key);
      if (!info) continue;
      g = { key, type: info.type, date: info.date, paid: 0, unpaid: 0, ready: 0, shopping: 0, after: 0, paidIds: [], status: "idle" };
      map.set(key, g);
    }
    if (o.paymentStatus === "paid") {
      g.paid += 1;
      g.paidIds.push(o.id);
      if (o.status === "shopping") g.shopping += 1;
      else if (AFTER_SHOPPING.includes(o.status)) g.after += 1;
      else g.ready += 1;
    } else if (o.paymentStatus !== "refunded") g.unpaid += 1;
    if (g.type === "prioritas" && o.deliverBy && (o.paymentStatus === "paid" || o.confirmation?.status === "accepted") && (!g.earliestDeliverBy || o.deliverBy < g.earliestDeliverBy)) g.earliestDeliverBy = o.deliverBy;
  }
  return Array.from(map.values())
    .filter((g) => g.paid + g.unpaid > 0)
    .map((g) => ({ ...g, status: hubStatus(g) }))
    .sort((a, b) => a.date.localeCompare(b.date) || HUB_TYPE_ORDER[a.type] - HUB_TYPE_ORDER[b.type] || (a.earliestDeliverBy ?? "").localeCompare(b.earliestDeliverBy ?? "") || a.key.localeCompare(b.key));
}

export type HubWhen = "today" | "tomorrow" | "all";
export type HubFilter = { when: HubWhen; type: HubType | "all" };

export const DEFAULT_HUB_FILTER: HubFilter = { when: "today", type: "all" };

export function filterGroups(groups: HubGroup[], filter: HubFilter, today: string) {
  const tomorrow = addDays(today, 1);
  return groups.filter((g) => {
    if (filter.type !== "all" && g.type !== filter.type) return false;
    if (filter.when === "today") return g.date === today || g.status === "shopping";
    if (filter.when === "tomorrow") return g.date === tomorrow;
    return g.status !== "done" || g.date >= today;
  });
}

export function hubTitle(g: HubGroup) {
  if (g.type === "batch") return g.batch ? `Batch #${g.batch.number} · ${g.batch.name}` : g.key;
  return `${g.type === "prioritas" ? "Prioritas" : "Dadakan"} · ${formatDay(g.date)}`;
}

export function hubSubtitle(g: HubGroup) {
  const parts: string[] = [];
  if (g.type === "batch" && g.date) parts.push(`belanja ${formatDay(g.date)}`);
  parts.push(`${g.paid} order lunas`);
  if (g.unpaid) parts.push(`${g.unpaid} belum bayar`);
  if (g.earliestDeliverBy) parts.push(`antar paling cepat ${g.earliestDeliverBy.slice(11, 16)}`);
  return parts.join(" · ");
}

export function hubProgress(g: HubGroup, orders: Order[], states: (Pick<ShoppingState, "items"> | null)[]) {
  const inGroup = orders.filter((o) => shoppingKeyOf(o) === g.key && o.paymentStatus === "paid" && o.status !== "cancelled" && orderTypeOf(o) !== "antri");
  if (g.shopping > 0) {
    const items = aggregateShopping(inGroup, g.key).flatMap((r) => r.items);
    return { done: items.filter((i) => states.some((s) => itemProgress(i, s).done)).length, total: items.length };
  }
  const products = new Set(inGroup.filter((o) => (g.status === "done" ? AFTER_SHOPPING.includes(o.status) : !AFTER_SHOPPING.includes(o.status))).flatMap((o) => activeItems(o).map((i) => i.productId)));
  return { done: g.status === "done" ? products.size : 0, total: products.size };
}

export function combinedOrders(orders: Order[], date: string, batches: Pick<Batch, "id" | "shoppingDate">[]) {
  const match = shoppingKeyMatch(combinedKey(date), batches);
  return orders.filter((o) => orderTypeOf(o) !== "antri" && o.status !== "cancelled" && matchesKey(match, shoppingKeyOf(o)));
}

export function antriToday(orders: Pick<Order, "status" | "paymentStatus" | "orderType" | "queue">[], today: string) {
  return orders.filter((o) => orderTypeOf(o) === "antri" && o.status !== "cancelled" && o.paymentStatus === "paid" && o.queue?.date === today).length;
}

export type ListRow = { productId: string; name: string; price: number; qty: number; orders: number; types: HubType[] };
export type ListNote = { orderId: string; customerName: string; note: string };
export type ListStore = { store: string; rows: ListRow[]; total: number; boxOrders: number; notes: ListNote[] };

export function hubOrders(orders: Order[], keys: string[]) {
  const set = new Set(keys);
  return orders.filter((o) => orderTypeOf(o) !== "antri" && o.status !== "cancelled" && o.paymentStatus === "paid" && set.has(shoppingKeyOf(o)));
}

export function listStores(orders: Order[]): ListStore[] {
  const stores = new Map<string, { rows: Map<string, ListRow>; boxOrders: number; notes: ListNote[] }>();
  for (const o of orders) {
    const type = orderTypeOf(o);
    if (type === "antri") continue;
    for (const rid of o.boxRestaurantIds ?? []) {
      const name = o.items.find((i) => i.restaurantId === rid)?.restaurantName;
      if (!name) continue;
      const s = stores.get(name) ?? { rows: new Map(), boxOrders: 0, notes: [] };
      s.boxOrders += 1;
      stores.set(name, s);
    }
    for (const i of activeItems(o)) {
      const s = stores.get(i.restaurantName) ?? { rows: new Map<string, ListRow>(), boxOrders: 0, notes: [] };
      const note = o.restaurantNotes?.[i.restaurantId];
      if (note && !s.notes.some((n) => n.orderId === o.id)) s.notes.push({ orderId: o.id, customerName: o.customerName, note });
      for (const l of deliveredLines(i)) {
        const row = s.rows.get(l.productId) ?? { productId: l.productId, name: l.name, price: l.price, qty: 0, orders: 0, types: [] };
        row.qty += l.qty;
        row.orders += 1;
        if (!row.types.includes(type)) row.types.push(type);
        s.rows.set(l.productId, row);
      }
      stores.set(i.restaurantName, s);
    }
  }
  return Array.from(stores.entries())
    .map(([store, s]) => {
      const rows = Array.from(s.rows.values()).map((r) => ({ ...r, types: [...r.types].sort((a, b) => HUB_TYPE_ORDER[a] - HUB_TYPE_ORDER[b]) }));
      return { store, rows, total: rows.reduce((sum, r) => sum + r.price * r.qty, 0), boxOrders: s.boxOrders, notes: [...s.notes].sort((a, b) => a.orderId.localeCompare(b.orderId)) };
    })
    .filter((s) => s.rows.length > 0)
    .sort((a, b) => a.store.localeCompare(b.store));
}

export function parseHubParams(params: { get(name: string): string | null }): { group: string | null; filter: HubFilter } {
  const when = params.get("hari");
  const type = params.get("jenis");
  return {
    group: params.get("group") || null,
    filter: {
      when: when === "besok" ? "tomorrow" : when === "semua" ? "all" : "today",
      type: type === "batch" || type === "dadakan" || type === "prioritas" ? type : "all",
    },
  };
}

export function hubHref(input: { group?: string; when?: HubWhen; type?: HubType | "all" }) {
  const q = new URLSearchParams();
  if (input.group) q.set("group", input.group);
  if (input.when && input.when !== "today") q.set("hari", input.when === "tomorrow" ? "besok" : "semua");
  if (input.type && input.type !== "all") q.set("jenis", input.type);
  const s = q.toString();
  return `/admin/shopping-list${s ? `?${s}` : ""}`;
}
