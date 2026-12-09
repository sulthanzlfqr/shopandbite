import { canAddToCart, productOrderOption } from "./batch-availability";
import { boxEligible } from "./fees";
import { selectionExtra } from "./modifiers";
import { priceLines, type FeeGroupUsage, type PricingInput } from "./pricing";
import type { ResolvedFee } from "./fees";
import type { CartLine } from "./store";
import type { Batch, OrderTax, Restaurant } from "./types";

export type RuleLine = { restaurantId: string; qty: number; isDrink?: boolean };

export type RuleIssue = {
  restaurantId: string;
  restaurantName: string;
  kind: "min-qty" | "box-multiple";
  qty: number;
  required: number;
  message: string;
};

type RuleRestaurant = Pick<Restaurant, "name" | "feeRule">;

export function restaurantQty(lines: RuleLine[], restaurantId: string) {
  return lines.filter((l) => l.restaurantId === restaurantId && !l.isDrink).reduce((s, l) => s + l.qty, 0);
}

export function checkRestaurantRules(lines: RuleLine[], restaurants: Map<string, RuleRestaurant>, boxRestaurantIds: string[] = []): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const ids = Array.from(new Set(lines.map((l) => l.restaurantId)));
  for (const id of ids) {
    const r = restaurants.get(id);
    const rule = r?.feeRule;
    if (!r || !rule) continue;
    const qty = restaurantQty(lines, id);
    if (rule.minQty && rule.minQty > 1 && qty < rule.minQty) {
      issues.push({ restaurantId: id, restaurantName: r.name, kind: "min-qty", qty, required: rule.minQty, message: `${r.name} minimal ${rule.minQty} pcs ya` });
    }
    if (rule.boxMultiple && rule.boxMultiple > 1 && boxRestaurantIds.includes(id) && qty % rule.boxMultiple !== 0) {
      issues.push({
        restaurantId: id,
        restaurantName: r.name,
        kind: "box-multiple",
        qty,
        required: rule.boxMultiple,
        message: `${r.name} pakai box harus kelipatan ${rule.boxMultiple} pcs ya (sekarang ${qty} pcs)`,
      });
    }
  }
  return issues;
}

export function validBoxIds(restaurantIds: string[], restaurants: Map<string, Pick<Restaurant, "feeRule">>, requested: string[]) {
  return Array.from(new Set(requested)).filter((id) => restaurantIds.includes(id) && boxEligible(restaurants.get(id)));
}

export type PricedLine = { price: number; jastipFee: number; qty: number };

export function lineTotal(line: PricedLine) {
  return (line.price + line.jastipFee) * line.qty;
}

export function sumTotals(lines: PricedLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const jastip = lines.reduce((s, l) => s + l.jastipFee * l.qty, 0);
  return { subtotal, jastip, total: subtotal + jastip };
}

type RuleCartLine = Pick<CartLine, "qty" | "product" | "restaurant">;

export function activeBoxIds(lines: Pick<CartLine, "restaurant">[], boxRestaurantIds: string[]) {
  return boxRestaurantIds.filter((id) => lines.some((l) => l.restaurant?.id === id && boxEligible(l.restaurant)));
}

export function cartRuleIssues(lines: RuleCartLine[], boxRestaurantIds: string[] = []): RuleIssue[] {
  const restaurants = new Map<string, Restaurant>();
  for (const l of lines) if (l.restaurant) restaurants.set(l.restaurant.id, l.restaurant);
  return checkRestaurantRules(
    lines.map((l) => ({ restaurantId: l.product.restaurantId, qty: l.qty, isDrink: !!l.product.isDrink })),
    restaurants,
    activeBoxIds(lines, boxRestaurantIds),
  );
}

export type CartTotals = {
  subtotal: number;
  jastip: number;
  tax: number;
  total: number;
  fees: Record<string, ResolvedFee>;
  taxes: OrderTax[];
  groups: FeeGroupUsage[];
};

export const EMPTY_CART_TOTALS: CartTotals = { subtotal: 0, jastip: 0, tax: 0, total: 0, fees: {}, taxes: [], groups: [] };

export function cartTotals(lines: (Pick<CartLine, "qty" | "product"> & { modifiers?: CartLine["modifiers"]; restaurant?: Restaurant })[], pricing: PricingInput = {}): CartTotals {
  const priced = priceLines(
    lines.map((l) => ({ product: l.product, restaurant: l.restaurant, qty: l.qty, extra: selectionExtra(l.product.modifiers, l.modifiers) })),
    pricing,
  );
  const fees: Record<string, ResolvedFee> = {};
  lines.forEach((l, i) => (fees[l.product.id] = priced.fees[i]));
  return { subtotal: priced.subtotal, jastip: priced.jastip, tax: priced.tax, total: priced.total, fees, taxes: priced.taxes, groups: priced.groups };
}

export function cartIssues(lines: CartLine[], batches: Batch[], boxRestaurantIds: string[] = [], acceptDadakan = false) {
  const unavailable = lines.filter((l) => !canAddToCart(productOrderOption(l.product, l.restaurant, batches, acceptDadakan)));
  const rules = cartRuleIssues(lines, boxRestaurantIds);
  return { unavailable, rules };
}
