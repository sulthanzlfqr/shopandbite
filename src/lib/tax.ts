import type { Order, OrderTax, Restaurant, RestaurantTax, TaxRounding } from "./types";

export const DEFAULT_TAX_RATE = 0.11;
export const DEFAULT_TAX_ROUNDING: TaxRounding = 100;
export const MAX_TAX_RATE = 0.5;

export const DEFAULT_TAX: RestaurantTax = { pricesIncludeTax: true, rate: DEFAULT_TAX_RATE };

export function isTaxRounding(value: unknown): value is TaxRounding {
  return value === 1 || value === 100;
}

export function restaurantTax(restaurant: Partial<Pick<Restaurant, "tax">> | undefined | null): RestaurantTax {
  const t = restaurant?.tax;
  if (!t || typeof t !== "object") return { ...DEFAULT_TAX };
  const rate = typeof t.rate === "number" && Number.isFinite(t.rate) && t.rate >= 0 && t.rate <= MAX_TAX_RATE ? t.rate : DEFAULT_TAX_RATE;
  return { pricesIncludeTax: t.pricesIncludeTax !== false, rate };
}

export function chargesTax(restaurant: Partial<Pick<Restaurant, "tax">> | undefined | null) {
  const t = restaurantTax(restaurant);
  return !t.pricesIncludeTax && t.rate > 0;
}

export function ratePercent(rate: number) {
  const pct = Math.round(rate * 10000) / 100;
  return `${pct.toString().replace(".", ",")}%`;
}

export function taxBadge(restaurant: Partial<Pick<Restaurant, "tax">> | undefined | null) {
  return chargesTax(restaurant) ? `+PPN ${ratePercent(restaurantTax(restaurant).rate)}` : null;
}

export function roundTax(raw: number, rounding: TaxRounding = DEFAULT_TAX_ROUNDING) {
  if (raw <= 0) return 0;
  const clean = Math.round(raw * 100) / 100;
  return Math.ceil(clean / rounding) * rounding;
}

export function taxFor(productAmount: number, rate: number, rounding: TaxRounding = DEFAULT_TAX_ROUNDING) {
  return roundTax(productAmount * rate, rounding);
}

export type TaxLine = { restaurantId: string; price: number; qty: number };

export function orderTaxes(lines: TaxLine[], restaurants: Map<string, Partial<Pick<Restaurant, "tax">>>, rounding: TaxRounding = DEFAULT_TAX_ROUNDING): OrderTax[] {
  const subtotals = new Map<string, number>();
  for (const l of lines) subtotals.set(l.restaurantId, (subtotals.get(l.restaurantId) ?? 0) + l.price * l.qty);
  return Array.from(subtotals, ([restaurantId, subtotal]) => {
    const t = restaurantTax(restaurants.get(restaurantId));
    const taxAmount = t.pricesIncludeTax ? 0 : taxFor(subtotal, t.rate, rounding);
    return { restaurantId, taxRate: t.rate, taxAmount, pricesIncludeTax: t.pricesIncludeTax };
  });
}

export function sumTax(taxes: Pick<OrderTax, "taxAmount">[] | undefined | null) {
  return (taxes ?? []).reduce((s, t) => s + (t.taxAmount > 0 ? t.taxAmount : 0), 0);
}

type TaxOrder = Partial<Pick<Order, "taxes" | "taxTotal">>;

export function orderTaxTotal(order: TaxOrder) {
  if (typeof order.taxTotal === "number") return order.taxTotal;
  return sumTax(order.taxes);
}

export function taxSnapshotOf(order: TaxOrder, restaurantId: string): OrderTax | null {
  const t = (order.taxes ?? []).find((x) => x.restaurantId === restaurantId);
  return t && !t.pricesIncludeTax && t.taxRate > 0 ? t : null;
}

export function itemTaxRate(order: TaxOrder, restaurantId: string) {
  return taxSnapshotOf(order, restaurantId)?.taxRate ?? 0;
}

export function refundTaxFor(order: TaxOrder, restaurantId: string, productAmount: number) {
  const snap = taxSnapshotOf(order, restaurantId);
  if (!snap || productAmount <= 0) return 0;
  return Math.min(snap.taxAmount, Math.round(productAmount * snap.taxRate));
}

export function priceDeltaTax(order: TaxOrder, restaurantId: string, delta: number) {
  const rate = itemTaxRate(order, restaurantId);
  if (!rate || delta === 0) return 0;
  return Math.sign(delta) * Math.round(Math.abs(delta) * rate);
}

export function taxRowsFor(order: TaxOrder & Pick<Order, "items">, fallbackName = "Resto") {
  return (order.taxes ?? [])
    .filter((t) => !t.pricesIncludeTax && t.taxAmount > 0)
    .map((t) => ({ ...t, restaurantName: order.items.find((i) => i.restaurantId === t.restaurantId)?.restaurantName || fallbackName, label: `PPN ${ratePercent(t.taxRate)}` }));
}


export function parseTaxInput(raw: unknown): RestaurantTax | { error: string } {
  if (raw === undefined || raw === null) return { ...DEFAULT_TAX };
  if (typeof raw !== "object") return { error: "Pengaturan PPN gak valid." };
  const r = raw as { pricesIncludeTax?: unknown; rate?: unknown };
  const rate = r.rate === undefined || r.rate === null ? DEFAULT_TAX_RATE : r.rate;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > MAX_TAX_RATE) return { error: "Tarif PPN harus 0–50%." };
  return { pricesIncludeTax: r.pricesIncludeTax !== false, rate: Math.round(rate * 10000) / 10000 };
}
