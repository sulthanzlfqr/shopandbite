import { feeGroupOf, formatFee, groupKey, groupQuantities, nextTier, resolveFee, type ResolvedFee } from "./fees";
import { DEFAULT_TAX_ROUNDING, orderTaxes, sumTax } from "./tax";
import type { ChosenModifier, FeeUnit, OrderItem, OrderTax, Product, Restaurant, TaxRounding } from "./types";

export type PricingInput = { drinkFee?: number; taxRounding?: TaxRounding };

export type PriceLineInput = { product: Product; restaurant: Restaurant | undefined; qty: number; extra?: number; modifiers?: ChosenModifier[] };

export type FeeGroupUsage = {
  restaurantId: string;
  groupId: string;
  name: string;
  unit: FeeUnit;
  qty: number;
  amount: number;
  tierMinQty: number;
  next: { minQty: number; amount: number; need: number } | null;
};

export type PricedLines = {
  items: OrderItem[];
  fees: ResolvedFee[];
  taxes: OrderTax[];
  groups: FeeGroupUsage[];
  subtotal: number;
  jastip: number;
  tax: number;
  total: number;
};

export function priceLines(lines: PriceLineInput[], pricing: PricingInput = {}): PricedLines {
  const quantities = groupQuantities(lines);
  const items: OrderItem[] = [];
  const fees: ResolvedFee[] = [];
  const restaurants = new Map<string, Restaurant>();
  const groups = new Map<string, FeeGroupUsage>();
  for (const l of lines) {
    const p = l.product;
    if (l.restaurant) restaurants.set(l.restaurant.id, l.restaurant);
    const groupQty = p.feeGroupId ? quantities.get(groupKey(p.restaurantId, p.feeGroupId)) ?? l.qty : l.qty;
    const fee = resolveFee(p, l.restaurant, { drinkFee: pricing.drinkFee, groupQty });
    fees.push(fee);
    items.push({
      productId: p.id,
      restaurantId: p.restaurantId,
      restaurantName: l.restaurant?.name ?? "",
      name: p.name,
      price: p.price + (l.extra ?? 0),
      jastipFee: fee.amount,
      feeUnit: fee.unit,
      ...(fee.group ? { feeGroupId: fee.group.id, feeGroupName: fee.group.name, feeTierMinQty: fee.group.minQty } : {}),
      qty: l.qty,
      ...(l.modifiers?.length ? { modifiers: l.modifiers } : {}),
    });
    if (fee.source === "group" && fee.group) {
      const key = groupKey(p.restaurantId, fee.group.id);
      if (!groups.has(key)) {
        const group = feeGroupOf(p, l.restaurant)!;
        const next = nextTier(group, groupQty);
        groups.set(key, {
          restaurantId: p.restaurantId,
          groupId: group.id,
          name: group.name,
          unit: group.unit,
          qty: groupQty,
          amount: fee.amount,
          tierMinQty: fee.group.minQty,
          next: next ? { minQty: next.minQty, amount: next.amount, need: next.need } : null,
        });
      }
    }
  }
  const taxes = orderTaxes(items, restaurants, pricing.taxRounding ?? DEFAULT_TAX_ROUNDING);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const jastip = items.reduce((s, i) => s + i.jastipFee * i.qty, 0);
  const tax = sumTax(taxes);
  return { items, fees, taxes, groups: Array.from(groups.values()), subtotal, jastip, tax, total: subtotal + jastip + tax };
}

export function groupRateText(g: Pick<FeeGroupUsage, "name" | "qty" | "unit" | "amount">) {
  return `${g.name}: ${g.qty} ${g.unit} · biaya jasa ${formatFee(g.amount, g.unit)}`;
}

export function groupHint(g: Pick<FeeGroupUsage, "next" | "unit">) {
  if (!g.next) return null;
  return `Tambah ${g.next.need} ${g.unit} lagi, biaya jasa jadi ${formatFee(g.next.amount, g.unit)}`;
}

export function orderTotal(parts: { subtotal: number; jastip: number; tax: number; priorityFee?: number; voucherDiscount?: number }) {
  return parts.subtotal + parts.tax + parts.jastip + (parts.priorityFee ?? 0) - (parts.voucherDiscount ?? 0);
}
