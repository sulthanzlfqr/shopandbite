import type { Batch, Product, Restaurant } from "./types";

export type BatchScope = Pick<Batch, "id" | "status" | "deadline"> & { restaurantIds?: string[] };
export type ScopeProduct = Pick<Product, "id" | "restaurantId" | "isAvailable" | "stock"> & { excludedBatchIds?: string[] };
export type ScopeRestaurant = Pick<Restaurant, "id" | "isAvailable">;

export type BatchIssue = "batch-closed" | "restaurant-not-in-batch" | "excluded" | "restaurant-unavailable" | "product-unavailable";

export const BATCH_ISSUE_MESSAGE: Record<BatchIssue, string> = {
  "batch-closed": "Batch ini udah gak buka.",
  "restaurant-not-in-batch": "Resto ini gak ikut batch ini.",
  excluded: "Menu ini gak ikut batch ini.",
  "restaurant-unavailable": "Resto ini lagi gak tersedia.",
  "product-unavailable": "Menu ini lagi habis.",
};

export function batchDeadlinePassed(batch: Pick<Batch, "deadline">, nowIso: string | null | undefined) {
  if (!nowIso || typeof batch.deadline !== "string" || batch.deadline.length < 16) return false;
  return nowIso.slice(0, 16) > batch.deadline.slice(0, 16);
}

export function batchIsOpen(batch: Pick<Batch, "status" | "deadline">, nowIso?: string | null) {
  return batch.status === "open" && !batchDeadlinePassed(batch, nowIso);
}

export function batchHasRestaurant(batch: Pick<BatchScope, "restaurantIds">, restaurantId: string) {
  return !Array.isArray(batch.restaurantIds) || batch.restaurantIds.includes(restaurantId);
}

export function productListedInBatch(product: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">, batch: Pick<BatchScope, "id" | "restaurantIds">) {
  if (!batchHasRestaurant(batch, product.restaurantId)) return false;
  return !(Array.isArray(product.excludedBatchIds) && product.excludedBatchIds.includes(batch.id));
}

export function productBatchIssue(product: ScopeProduct, restaurant: ScopeRestaurant | undefined | null, batch: BatchScope, nowIso?: string | null): BatchIssue | null {
  if (!batchIsOpen(batch, nowIso)) return "batch-closed";
  if (!batchHasRestaurant(batch, product.restaurantId)) return "restaurant-not-in-batch";
  if (Array.isArray(product.excludedBatchIds) && product.excludedBatchIds.includes(batch.id)) return "excluded";
  if (!restaurant || !restaurant.isAvailable) return "restaurant-unavailable";
  if (!product.isAvailable || product.stock === "sold-out") return "product-unavailable";
  return null;
}

export function productAvailableInBatch(product: ScopeProduct, restaurant: ScopeRestaurant | undefined | null, batch: BatchScope, nowIso?: string | null) {
  return productBatchIssue(product, restaurant, batch, nowIso) === null;
}

export function openBatchesForProduct<B extends BatchScope>(product: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">, batches: B[], nowIso?: string | null) {
  return batches.filter((b) => batchIsOpen(b, nowIso) && productListedInBatch(product, b));
}

export function countProductsInBatch(products: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">[], batch: Pick<BatchScope, "id" | "restaurantIds">) {
  return products.filter((p) => productListedInBatch(p, batch)).length;
}

export function orderBatchError(
  products: (ScopeProduct & { name: string })[],
  restaurants: Map<string, ScopeRestaurant & { name: string }>,
  batch: BatchScope,
  nowIso: string | null,
  closedMessage: string,
) {
  for (const p of products) {
    const restaurant = restaurants.get(p.restaurantId);
    const issue = productBatchIssue(p, restaurant, batch, nowIso);
    if (!issue) continue;
    if (issue === "batch-closed") return closedMessage;
    if (issue === "restaurant-unavailable") return `${restaurant?.name ?? "Resto"} lagi gak tersedia. Hapus menunya dari keranjang dulu ya.`;
    if (issue === "product-unavailable") return `${p.name} lagi habis. Hapus dari keranjang dulu ya.`;
    return `${p.name} gak tersedia di batch ini.`;
  }
  return null;
}
