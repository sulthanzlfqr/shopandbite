import { batchIsOpen, openBatchesForProduct, productBatchIssue, productListedInBatch } from "./batch-availability";
import type { Availability, Batch, Product, Restaurant } from "./types";

export function openBatches(batches: Batch[], nowIso?: string | null) {
  return batches.filter((b) => batchIsOpen(b, nowIso));
}

export function openBatchesFor(product: Product, batches: Batch[], nowIso?: string | null) {
  return openBatchesForProduct(product, batches, nowIso);
}

export function nextBatchFor(product: Product, batches: Batch[]) {
  return batches
    .filter((b) => b.status === "closed" && productListedInBatch(product, b))
    .sort((a, b) => a.shoppingDate.localeCompare(b.shoppingDate))[0];
}

export function getAvailability(product: Product, batches: Batch[], batchId?: string, restaurant?: Restaurant, nowIso?: string | null): Availability {
  if (product.stock === "sold-out" || !product.isAvailable) return "sold-out";
  const scope = restaurant ?? { id: product.restaurantId, isAvailable: true };
  if (!scope.isAvailable) return "next";
  const pool = batchId ? batches.filter((b) => b.id === batchId) : batches;
  if (!pool.some((b) => productBatchIssue(product, scope, b, nowIso) === null)) return "next";
  return product.stock === "limited" ? "limited" : "available";
}

export function isPurchasable(a: Availability) {
  return a === "available" || a === "limited";
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  available: "Ada di batch ini",
  limited: "Stok terbatas",
  next: "Batch berikutnya",
  "sold-out": "Habis",
};

export function batchLabel(b: Batch) {
  return `Batch #${b.number} · ${b.name}`;
}
