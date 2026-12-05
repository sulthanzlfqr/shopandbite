import { getAvailability, isPurchasable } from "./availability";
import { boxEligible, checkRestaurantRules, type RuleIssue } from "./fees";
import type { CartLine } from "./store";
import type { Batch, Restaurant } from "./types";

export function activeBoxIds(lines: Pick<CartLine, "restaurant">[], boxRestaurantIds: string[]) {
  return boxRestaurantIds.filter((id) => lines.some((l) => l.restaurant?.id === id && boxEligible(l.restaurant)));
}

export function cartRuleIssues(lines: Pick<CartLine, "qty" | "product" | "restaurant">[], boxRestaurantIds: string[] = []): RuleIssue[] {
  const restaurants = new Map<string, Restaurant>();
  for (const l of lines) if (l.restaurant) restaurants.set(l.restaurant.id, l.restaurant);
  return checkRestaurantRules(
    lines.map((l) => ({ restaurantId: l.product.restaurantId, qty: l.qty })),
    restaurants,
    activeBoxIds(lines, boxRestaurantIds),
  );
}

export function cartIssues(lines: CartLine[], batches: Batch[], boxRestaurantIds: string[] = []) {
  const unavailable = lines.filter((l) => !isPurchasable(getAvailability(l.product, batches, l.batchId, l.restaurant)));
  const batchIds = Array.from(new Set(lines.map((l) => l.batchId)));
  const rules = cartRuleIssues(lines, boxRestaurantIds);
  return { unavailable, batchIds, mixed: batchIds.length > 1, rules };
}
