type R = { id: string; isAvailable?: boolean };
type P = { id: string; restaurantId: string; isAvailable?: boolean; excludedBatchIds?: string[] };

export function planIncludeAll(batchId: string, restaurants: R[], products: P[]) {
  const restaurantIds = restaurants.filter((r) => r.isAvailable !== false).map((r) => r.id);
  const active = new Set(restaurantIds);
  const activeProducts = products.filter((p) => p.isAvailable !== false && active.has(p.restaurantId));
  const unexclude = products.filter((p) => p.isAvailable !== false && Array.isArray(p.excludedBatchIds) && p.excludedBatchIds.includes(batchId)).map((p) => p.id);
  return { restaurantIds, unexclude, restaurantCount: restaurantIds.length, productCount: activeProducts.length };
}

export function includeAllMessage(result: { restaurantCount: number; productCount: number }, batchName: string) {
  return `${result.restaurantCount} resto dan ${result.productCount} menu masuk batch ${batchName}`;
}
