import type { FeeOverride, FeeOverrideMatch, FeeRule, FeeUnit, Product, ProductFee, Restaurant } from "./types";

export const FEE_UNITS: FeeUnit[] = ["pcs", "box", "bundling", "cup", "roti"];

export const FEE_MATCH_LABEL: Record<FeeOverrideMatch, string> = {
  bundle: "Produk bundling",
  drink: "Minuman",
};

export const DEFAULT_FEE_RULE: FeeRule = { amount: 10000, unit: "pcs" };

export type FeeSource = "product" | FeeOverrideMatch | "restaurant" | "legacy";

export type ResolvedFee = ProductFee & { source: FeeSource };

type FeeProduct = Pick<Product, "isBundle" | "isDrink"> & Partial<Pick<Product, "feeOverride" | "jastipFee" | "feeUnit">>;
type FeeRestaurant = Partial<Pick<Restaurant, "feeRule" | "feeOverrides">>;

export function isFeeUnit(value: unknown): value is FeeUnit {
  return typeof value === "string" && (FEE_UNITS as string[]).includes(value);
}

function validFee(fee: unknown): fee is ProductFee {
  if (!fee || typeof fee !== "object") return false;
  const { amount, unit } = fee as { amount?: unknown; unit?: unknown };
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0 && isFeeUnit(unit);
}

export function overrideFor(restaurant: FeeRestaurant | undefined, match: FeeOverrideMatch): FeeOverride | undefined {
  return (restaurant?.feeOverrides ?? []).find((o) => o.match === match && validFee(o));
}

export function restaurantFee(product: FeeProduct, restaurant: FeeRestaurant | undefined): ResolvedFee | null {
  if (product.isBundle) {
    const o = overrideFor(restaurant, "bundle");
    if (o) return { amount: o.amount, unit: o.unit, source: "bundle" };
  }
  if (product.isDrink) {
    const o = overrideFor(restaurant, "drink");
    if (o) return { amount: o.amount, unit: o.unit, source: "drink" };
  }
  if (validFee(restaurant?.feeRule)) return { amount: restaurant.feeRule.amount, unit: restaurant.feeRule.unit, source: "restaurant" };
  return null;
}

export function resolveFee(product: FeeProduct, restaurant: FeeRestaurant | undefined): ResolvedFee {
  if (validFee(product.feeOverride)) return { amount: product.feeOverride.amount, unit: product.feeOverride.unit, source: "product" };
  const fromRestaurant = restaurantFee(product, restaurant);
  if (fromRestaurant) return fromRestaurant;
  return { amount: product.jastipFee ?? 0, unit: isFeeUnit(product.feeUnit) ? product.feeUnit : "pcs", source: "legacy" };
}

export function withFee<P extends Product>(product: P, restaurant: FeeRestaurant | undefined): P {
  const fee = resolveFee(product, restaurant);
  if (product.jastipFee === fee.amount && product.feeUnit === fee.unit) return product;
  return { ...product, jastipFee: fee.amount, feeUnit: fee.unit };
}

export function applyFees(products: Product[], restaurants: Restaurant[]) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  return products.map((p) => withFee(p, byId.get(p.restaurantId)));
}

export function formatFee(amount: number, unit: FeeUnit | undefined) {
  const digits = Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp${digits}/${unit ?? "pcs"}`;
}

export function feeLabel(fee: { jastipFee: number; feeUnit?: FeeUnit }) {
  return `Fee jastip ${formatFee(fee.jastipFee, fee.feeUnit)}`;
}

export function feeRuleSummary(restaurant: FeeRestaurant) {
  const parts: string[] = [];
  const rule = restaurant.feeRule;
  if (validFee(rule)) parts.push(`Fee jastip ${formatFee(rule.amount, rule.unit)}`);
  for (const o of restaurant.feeOverrides ?? []) {
    if (validFee(o)) parts.push(`${FEE_MATCH_LABEL[o.match].toLowerCase()} ${formatFee(o.amount, o.unit)}`);
  }
  if (rule?.minQty && rule.minQty > 1) parts.push(`minimal ${rule.minQty} pcs per order`);
  if (rule?.boxMultiple && rule.boxMultiple > 1) parts.push(`pakai box: kelipatan ${rule.boxMultiple}`);
  return parts.join(" · ");
}

export type RuleLine = { restaurantId: string; qty: number };

export type RuleIssue = {
  restaurantId: string;
  restaurantName: string;
  kind: "min-qty" | "box-multiple";
  qty: number;
  required: number;
  message: string;
};

export function restaurantQty(lines: RuleLine[], restaurantId: string) {
  return lines.filter((l) => l.restaurantId === restaurantId).reduce((s, l) => s + l.qty, 0);
}

export function checkRestaurantRules(
  lines: RuleLine[],
  restaurants: Map<string, Pick<Restaurant, "name"> & FeeRestaurant>,
  boxRestaurantIds: string[] = [],
): RuleIssue[] {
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

export function boxEligible(restaurant: FeeRestaurant | undefined) {
  return !!restaurant?.feeRule?.boxMultiple && restaurant.feeRule.boxMultiple > 1;
}
