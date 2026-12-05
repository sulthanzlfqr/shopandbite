import { boxEligible, checkRestaurantRules, resolveFee } from "./fees";
import type { OrderItem, Product, Restaurant } from "./types";

export type PricedOrder = {
  items: OrderItem[];
  restaurantIds: string[];
  boxRestaurantIds: string[];
  subtotal: number;
  jastipTotal: number;
};

export function priceOrder(
  lines: { productId: string; qty: number }[],
  products: Map<string, Product>,
  restaurants: Map<string, Restaurant>,
  requestedBoxIds: string[] = [],
): PricedOrder | { error: string } {
  const items: OrderItem[] = [];
  for (const line of lines) {
    const p = products.get(line.productId);
    if (!p) return { error: "Ada menu yang udah gak tersedia. Cek keranjangmu ya." };
    const r = restaurants.get(p.restaurantId);
    if (!r) return { error: "Ada resto yang udah gak tersedia. Cek keranjangmu ya." };
    const fee = resolveFee(p, r);
    items.push({
      productId: p.id,
      restaurantId: p.restaurantId,
      restaurantName: r.name,
      name: p.name,
      price: p.price,
      jastipFee: fee.amount,
      feeUnit: fee.unit,
      qty: line.qty,
    });
  }

  const restaurantIds = Array.from(new Set(items.map((i) => i.restaurantId)));
  const boxRestaurantIds = Array.from(new Set(requestedBoxIds)).filter((id) => restaurantIds.includes(id) && boxEligible(restaurants.get(id)));
  const issues = checkRestaurantRules(items, restaurants, boxRestaurantIds);
  if (issues.length) return { error: issues.map((i) => i.message).join(". ") + "." };

  return {
    items,
    restaurantIds,
    boxRestaurantIds,
    subtotal: items.reduce((s, i) => s + i.price * i.qty, 0),
    jastipTotal: items.reduce((s, i) => s + i.jastipFee * i.qty, 0),
  };
}
