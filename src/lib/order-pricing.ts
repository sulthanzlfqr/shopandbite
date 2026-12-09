import { checkRestaurantRules, validBoxIds } from "./cart-check";
import { chooseModifiers } from "./modifiers";
import { priceLines, type FeeGroupUsage, type PriceLineInput, type PricingInput } from "./pricing";
import type { OrderItem, OrderTax, Product, Restaurant } from "./types";

export type PricedOrder = {
  items: OrderItem[];
  restaurantIds: string[];
  boxRestaurantIds: string[];
  subtotal: number;
  jastipTotal: number;
  taxTotal: number;
  taxes: OrderTax[];
  groups: FeeGroupUsage[];
  deliveryFee: number;
  total: number;
};

export function priceOrder(
  lines: { productId: string; qty: number; modifiers?: Record<string, string[]> }[],
  products: Map<string, Product>,
  restaurants: Map<string, Restaurant>,
  requestedBoxIds: string[] = [],
  pricing: PricingInput = {},
): PricedOrder | { error: string } {
  const inputs: PriceLineInput[] = [];
  for (const line of lines) {
    const p = products.get(line.productId);
    if (!p) return { error: "Ada menu yang udah gak tersedia. Cek keranjangmu ya." };
    const r = restaurants.get(p.restaurantId);
    if (!r) return { error: "Ada resto yang udah gak tersedia. Cek keranjangmu ya." };
    const mods = chooseModifiers(p.modifiers, line.modifiers);
    if ("error" in mods) return { error: `${p.name}: ${mods.error}` };
    inputs.push({ product: p, restaurant: r, qty: line.qty, extra: mods.extra, modifiers: mods.chosen });
  }

  const priced = priceLines(inputs, pricing);
  const items = priced.items;
  const restaurantIds = Array.from(new Set(items.map((i) => i.restaurantId)));
  const boxRestaurantIds = validBoxIds(restaurantIds, restaurants, requestedBoxIds);
  const issues = checkRestaurantRules(
    inputs.map((l) => ({ restaurantId: l.product.restaurantId, qty: l.qty, isDrink: !!l.product.isDrink })),
    restaurants,
    boxRestaurantIds,
  );
  if (issues.length) return { error: issues.map((i) => i.message).join(". ") + "." };

  return {
    items,
    restaurantIds,
    boxRestaurantIds,
    subtotal: priced.subtotal,
    jastipTotal: priced.jastip,
    taxTotal: priced.tax,
    taxes: priced.taxes,
    groups: priced.groups,
    deliveryFee: 0,
    total: priced.total,
  };
}
