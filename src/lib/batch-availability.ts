import type { Batch, Product, Restaurant } from "./types";

export type BatchScope = Pick<Batch, "id" | "status" | "deadline"> & { restaurantIds?: string[]; capacity?: number; orderCount?: number };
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

export function batchIsOpen(batch: Pick<Batch, "status">) {
  return batch.status === "open";
}

export type BatchDeadlineNote = { kind: "before"; deadline: string } | { kind: "after" } | null;

export function batchDeadlineNote(batch: Pick<Batch, "status" | "deadline">, nowIso: string | null | undefined): BatchDeadlineNote {
  if (batch.status !== "open") return null;
  return batchDeadlinePassed(batch, nowIso) ? { kind: "after" } : { kind: "before", deadline: batch.deadline };
}

export const BATCH_STILL_OPEN = "Masih bisa ikut batch ini";

export function batchFull(batch: Pick<BatchScope, "capacity" | "orderCount">) {
  const capacity = typeof batch.capacity === "number" && Number.isFinite(batch.capacity) && batch.capacity > 0 ? batch.capacity : null;
  return capacity !== null && (batch.orderCount ?? 0) >= capacity;
}

export function batchJoinable(batch: BatchScope) {
  return batchIsOpen(batch) && !batchFull(batch);
}

export function batchHasRestaurant(batch: Pick<BatchScope, "restaurantIds">, restaurantId: string) {
  return !Array.isArray(batch.restaurantIds) || batch.restaurantIds.includes(restaurantId);
}

export function productListedInBatch(product: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">, batch: Pick<BatchScope, "id" | "restaurantIds">) {
  if (!batchHasRestaurant(batch, product.restaurantId)) return false;
  return !(Array.isArray(product.excludedBatchIds) && product.excludedBatchIds.includes(batch.id));
}

export function productIssue(product: ScopeProduct, restaurant: ScopeRestaurant | undefined | null): "restaurant-unavailable" | "product-unavailable" | null {
  if (!restaurant || !restaurant.isAvailable) return "restaurant-unavailable";
  if (!product.isAvailable || product.stock === "sold-out") return "product-unavailable";
  return null;
}

export function productBatchIssue(product: ScopeProduct, restaurant: ScopeRestaurant | undefined | null, batch: BatchScope): BatchIssue | null {
  if (!batchIsOpen(batch)) return "batch-closed";
  if (!batchHasRestaurant(batch, product.restaurantId)) return "restaurant-not-in-batch";
  if (Array.isArray(product.excludedBatchIds) && product.excludedBatchIds.includes(batch.id)) return "excluded";
  return productIssue(product, restaurant);
}

export function productAvailableInBatch(product: ScopeProduct, restaurant: ScopeRestaurant | undefined | null, batch: BatchScope) {
  return productBatchIssue(product, restaurant, batch) === null;
}

export function openBatchesForProduct<B extends BatchScope>(product: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">, batches: B[]) {
  return batches.filter((b) => batchIsOpen(b) && productListedInBatch(product, b));
}

export function countProductsInBatch(products: Pick<ScopeProduct, "restaurantId" | "excludedBatchIds">[], batch: Pick<BatchScope, "id" | "restaurantIds">) {
  return products.filter((p) => productListedInBatch(p, batch)).length;
}

function productIssueMessage(issue: "restaurant-unavailable" | "product-unavailable", product: { name: string }, restaurant: { name: string } | undefined) {
  if (issue === "restaurant-unavailable") return `${restaurant?.name ?? "Resto"} lagi gak tersedia. Hapus menunya dari keranjang dulu ya.`;
  return `${product.name} lagi habis. Hapus dari keranjang dulu ya.`;
}

export function orderBatchError(
  products: (ScopeProduct & { name: string })[],
  restaurants: Map<string, ScopeRestaurant & { name: string }>,
  batch: BatchScope,
  closedMessage: string,
) {
  for (const p of products) {
    const restaurant = restaurants.get(p.restaurantId);
    const issue = productBatchIssue(p, restaurant, batch);
    if (!issue) continue;
    if (issue === "batch-closed") return closedMessage;
    if (issue === "restaurant-unavailable" || issue === "product-unavailable") return productIssueMessage(issue, p, restaurant);
    return `${p.name} gak tersedia di batch ini.`;
  }
  return null;
}

export function orderDadakanError(products: (ScopeProduct & { name: string })[], restaurants: Map<string, ScopeRestaurant & { name: string }>) {
  for (const p of products) {
    const restaurant = restaurants.get(p.restaurantId);
    const issue = productIssue(p, restaurant);
    if (issue) return productIssueMessage(issue, p, restaurant);
  }
  return null;
}

export type ProductOrderOption<B extends BatchScope = BatchScope> =
  | { kind: "batch"; batch: B }
  | { kind: "dadakan" }
  | { kind: "none" }
  | { kind: "unavailable"; issue: "restaurant-unavailable" | "product-unavailable" };

export function productOrderOption<B extends BatchScope>(
  product: ScopeProduct,
  restaurant: ScopeRestaurant | undefined | null,
  batches: B[],
  acceptDadakan: boolean,
): ProductOrderOption<B> {
  const issue = productIssue(product, restaurant);
  if (issue) return { kind: "unavailable", issue };
  const batch = batches.find((b) => batchJoinable(b) && productBatchIssue(product, restaurant, b) === null);
  if (batch) return { kind: "batch", batch };
  return acceptDadakan ? { kind: "dadakan" } : { kind: "none" };
}

export function canAddToCart(option: ProductOrderOption<BatchScope>) {
  return option.kind === "batch" || option.kind === "dadakan";
}

export type PlanLine = { productId: string; product: ScopeProduct & { name: string }; restaurant?: ScopeRestaurant | null };

export type BatchCheckoutOption<B extends BatchScope, L extends PlanLine> = { batch: B; blocked: { line: L; issue: BatchIssue }[] };

export function checkoutPlan<B extends BatchScope, L extends PlanLine>(lines: L[], batches: B[], acceptDadakan: boolean) {
  const unavailable = lines.filter((l) => productIssue(l.product, l.restaurant) !== null);
  const batchOptions: BatchCheckoutOption<B, L>[] = batches
    .filter((b) => batchJoinable(b))
    .map((batch) => ({
      batch,
      blocked: lines.flatMap((line) => {
        const issue = productBatchIssue(line.product, line.restaurant, batch);
        return issue ? [{ line, issue }] : [];
      }),
    }));
  const fit = batchOptions.find((o) => o.blocked.length === 0);
  const defaultType: "batch" | "dadakan" | null = fit ? "batch" : acceptDadakan ? "dadakan" : null;
  return { unavailable, batchOptions, fitBatch: fit?.batch ?? null, dadakan: acceptDadakan, defaultType };
}
