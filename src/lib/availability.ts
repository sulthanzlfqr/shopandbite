import { batchIsOpen, canAddToCart, openBatchesForProduct, productBatchIssue, productListedInBatch, productOrderOption, type ProductOrderOption } from "./batch-availability";
import { batchTitle, joinBatchText } from "./batch-status";
import type { Availability, Batch, Product, Restaurant } from "./types";

export function openBatches(batches: Batch[]) {
  return batches.filter((b) => batchIsOpen(b));
}

export function openBatchesFor(product: Product, batches: Batch[]) {
  return openBatchesForProduct(product, batches);
}

export function nextBatchFor(product: Product, batches: Batch[]) {
  return batches
    .filter((b) => b.status === "closed" && productListedInBatch(product, b))
    .sort((a, b) => a.shoppingDate.localeCompare(b.shoppingDate))[0];
}

export function getAvailability(product: Product, batches: Batch[], batchId?: string, restaurant?: Restaurant, acceptDadakan = false): Availability {
  if (product.stock === "sold-out" || !product.isAvailable) return "sold-out";
  const scope = restaurant ?? { id: product.restaurantId, isAvailable: true };
  if (!scope.isAvailable) return "next";
  const pool = batchId ? batches.filter((b) => b.id === batchId) : batches;
  if (!acceptDadakan && !pool.some((b) => productBatchIssue(product, scope, b) === null)) return "next";
  return product.stock === "limited" ? "limited" : "available";
}

export function isPurchasable(a: Availability) {
  return a === "available" || a === "limited";
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  available: "Tersedia",
  limited: "Stok terbatas",
  next: "Batch berikutnya",
  "sold-out": "Habis",
};

export const NO_BATCH_FOR_MENU = "Belum ada batch buka buat menu ini";

export function batchLabel(b: Batch) {
  return batchTitle(b);
}

export function orderOptionLabel(option: ProductOrderOption<Batch>) {
  if (option.kind === "batch") return joinBatchText(option.batch);
  if (option.kind === "dadakan") return "Bisa order dadakan";
  if (option.kind === "none") return NO_BATCH_FOR_MENU;
  return option.issue === "restaurant-unavailable" ? "Resto lagi tutup" : "Lagi habis";
}

export function productAvailabilityView(product: Product, restaurant: Restaurant | undefined, batches: Batch[], acceptDadakan: boolean) {
  const availability = getAvailability(product, batches, undefined, restaurant, acceptDadakan);
  const option = productOrderOption(product, restaurant ?? { id: product.restaurantId, isAvailable: true }, batches, acceptDadakan);
  return { availability, option, label: orderOptionLabel(option), canBuy: canAddToCart(option) };
}
