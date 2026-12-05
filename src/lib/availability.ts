import type { Availability, Batch, Product, Restaurant } from "./types";

export function openBatches(batches: Batch[]) {
  return batches.filter((b) => b.status === "open");
}

export function openBatchesFor(product: Product, batches: Batch[]) {
  return batches.filter((b) => b.status === "open" && product.batchIds.includes(b.id));
}

export function nextBatchFor(product: Product, batches: Batch[]) {
  return batches
    .filter((b) => b.status === "closed" && product.batchIds.includes(b.id))
    .sort((a, b) => a.shoppingDate.localeCompare(b.shoppingDate))[0];
}

export function getAvailability(product: Product, batches: Batch[], batchId?: string, restaurant?: Restaurant): Availability {
  if (product.stock === "sold-out" || !product.isAvailable) return "sold-out";
  if (restaurant && !restaurant.isAvailable) return "next";
  const pool = batchId ? batches.filter((b) => b.id === batchId) : batches;
  const inOpen = pool.some((b) => b.status === "open" && product.batchIds.includes(b.id));
  if (!inOpen) return "next";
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
