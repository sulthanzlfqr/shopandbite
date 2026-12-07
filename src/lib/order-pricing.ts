import { checkRestaurantRules, sumTotals, validBoxIds } from "./cart-check";
import { resolveFee } from "./fees";
import { chooseModifiers } from "./modifiers";
import type { OrderItem, Product, Restaurant } from "./types";

export type PricedOrder = {
  items: OrderItem[];
  restaurantIds: string[];
  boxRestaurantIds: string[];
  subtotal: number;
  jastipTotal: number;
  deliveryFee: number;
  total: number;
};

export function priceOrder(
  lines: { productId: string; qty: number; modifiers?: Record<string, string[]> }[],
  products: Map<string, Product>,
  restaurants: Map<string, Restaurant>,
  requestedBoxIds: string[] = [],
): PricedOrder | { error: string } {
  const items: OrderItem[] = [];
  const drinks = new Set<string>();
  for (const line of lines) {
    const p = products.get(line.productId);
    if (!p) return { error: "Ada menu yang udah gak tersedia. Cek keranjangmu ya." };
    const r = restaurants.get(p.restaurantId);
    if (!r) return { error: "Ada resto yang udah gak tersedia. Cek keranjangmu ya." };
    const fee = resolveFee(p, r);
    if (p.isDrink) drinks.add(p.id);
    const mods = chooseModifiers(p.modifiers, line.modifiers);
    if ("error" in mods) return { error: `${p.name}: ${mods.error}` };
    items.push({
      productId: p.id,
      restaurantId: p.restaurantId,
      restaurantName: r.name,
      name: p.name,
      price: p.price + mods.extra,
      jastipFee: fee.amount,
      feeUnit: fee.unit,
      qty: line.qty,
      ...(mods.chosen.length ? { modifiers: mods.chosen } : {}),
    });
  }

  const restaurantIds = Array.from(new Set(items.map((i) => i.restaurantId)));
  const boxRestaurantIds = validBoxIds(restaurantIds, restaurants, requestedBoxIds);
  const issues = checkRestaurantRules(
    items.map((i) => ({ restaurantId: i.restaurantId, qty: i.qty, isDrink: drinks.has(i.productId) })),
    restaurants,
    boxRestaurantIds,
  );
  if (issues.length) return { error: issues.map((i) => i.message).join(". ") + "." };

  const totals = sumTotals(items);
  return {
    items,
    restaurantIds,
    boxRestaurantIds,
    subtotal: totals.subtotal,
    jastipTotal: totals.jastip,
    deliveryFee: 0,
    total: totals.total,
  };
}
