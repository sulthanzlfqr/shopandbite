import { batchJoinable, productListedInBatch } from "./batch-availability";
import { groupKey, groupQuantities, resolveFee } from "./fees";
import { NO_BATCH_FOR_MENU } from "./availability";
import type { Batch, Order, Product, Restaurant } from "./types";

export type ReorderLine = {
  productId: string;
  name: string;
  restaurantName: string;
  qty: number;
  price: number;
  jastipFee: number;
  oldPrice: number;
  oldFee: number;
  priceChanged: boolean;
};

export type ReorderMissing = { name: string; restaurantName: string; reason: string };

export type ReorderPlan = { batchId: string | null; dadakan: boolean; available: ReorderLine[]; unavailable: ReorderMissing[] };

type MergedLine = { productId: string; name: string; restaurantName: string; qty: number; price: number; fee: number };

export const REORDER_STATUSES = ["completed", "cancelled"] as const;

export function canReorder(order: Pick<Order, "status">) {
  return (REORDER_STATUSES as readonly string[]).includes(order.status);
}

export function planReorder(order: Pick<Order, "items">, catalog: { products: Product[]; restaurants: Restaurant[]; batches: Batch[] }, options: { acceptDadakan?: boolean; drinkFee?: number } = {}): ReorderPlan {
  const acceptDadakan = options.acceptDadakan === true;
  const drinkFee = options.drinkFee;
  const products = new Map(catalog.products.map((p) => [p.id, p]));
  const restaurants = new Map(catalog.restaurants.map((r) => [r.id, r]));
  const open = catalog.batches.filter((b) => b.status === "open" && batchJoinable(b));
  const merged = new Map<string, MergedLine>();
  for (const item of order.items) {
    const productId = item.stockOut?.action === "replace" ? item.stockOut.from.productId : item.productId;
    const name = item.stockOut?.action === "replace" ? item.stockOut.from.name : item.name;
    const prev = merged.get(productId);
    if (prev) prev.qty += item.qty;
    else merged.set(productId, { productId, name, restaurantName: item.restaurantName, qty: item.qty, price: item.price, fee: item.jastipFee });
  }

  const unavailable: ReorderMissing[] = [];
  const candidates: { line: MergedLine; product: Product; restaurant: Restaurant }[] = [];
  for (const line of merged.values()) {
    const product = products.get(line.productId);
    if (!product) {
      unavailable.push({ name: line.name, restaurantName: line.restaurantName, reason: "Menu ini udah gak dijual" });
      continue;
    }
    const restaurant = restaurants.get(product.restaurantId);
    if (!restaurant || !restaurant.isAvailable) {
      unavailable.push({ name: product.name, restaurantName: restaurant?.name ?? line.restaurantName, reason: "Restonya lagi gak tersedia" });
      continue;
    }
    if (!product.isAvailable || product.stock === "sold-out") {
      unavailable.push({ name: product.name, restaurantName: restaurant.name, reason: "Lagi habis" });
      continue;
    }
    if (!acceptDadakan && !open.some((b) => productListedInBatch(product, b))) {
      unavailable.push({ name: product.name, restaurantName: restaurant.name, reason: NO_BATCH_FOR_MENU });
      continue;
    }
    candidates.push({ line, product, restaurant });
  }

  const count = (x: Batch) => candidates.filter((c) => productListedInBatch(c.product, x)).length;
  const ranked = [...open].sort((a, b) => count(b) - count(a) || a.shoppingDate.localeCompare(b.shoppingDate))[0];
  const batch = acceptDadakan && ranked && count(ranked) < candidates.length ? undefined : ranked;
  const dadakan = acceptDadakan && !batch;

  const available: ReorderLine[] = [];
  const kept = candidates.filter(({ product, restaurant }) => {
    if (!dadakan && (!batch || !productListedInBatch(product, batch))) {
      unavailable.push({ name: product.name, restaurantName: restaurant.name, reason: "Gak ada di batch yang sama dengan menu lainnya" });
      return false;
    }
    return true;
  });
  const quantities = groupQuantities(kept.map((c) => ({ product: c.product, qty: Math.min(c.line.qty, 20) })));
  for (const { line, product, restaurant } of kept) {
    const fee = resolveFee(product, restaurant, { drinkFee, groupQty: product.feeGroupId ? quantities.get(groupKey(product.restaurantId, product.feeGroupId)) : undefined });
    available.push({
      productId: product.id,
      name: product.name,
      restaurantName: restaurant.name,
      qty: Math.min(line.qty, 20),
      price: product.price,
      jastipFee: fee.amount,
      oldPrice: line.price,
      oldFee: line.fee,
      priceChanged: product.price !== line.price || fee.amount !== line.fee,
    });
  }
  return { batchId: available.length && batch ? batch.id : null, dadakan: dadakan && available.length > 0, available, unavailable };
}
