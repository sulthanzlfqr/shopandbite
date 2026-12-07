import type { FeeRule, FeeUnit, Product, ProductFee, Restaurant } from "./types";

export const FEE_UNITS: FeeUnit[] = ["pcs", "box", "porsi", "bundling", "cup", "roti"];

export const DRINK_FEE: ProductFee = { amount: 5000, unit: "cup" };

export const DEFAULT_FEE_RULE: FeeRule = { amount: 10000, unit: "pcs" };

export type FeeSource = "product" | "drink" | "bundle" | "restaurant" | "legacy";

export type ResolvedFee = ProductFee & { source: FeeSource };

type FeeProduct = Pick<Product, "isBundle" | "isDrink"> & Partial<Pick<Product, "feeOverride" | "jastipFee" | "feeUnit">>;
type FeeRestaurant = Partial<Pick<Restaurant, "feeRule" | "bundleFee">>;

export function isFeeUnit(value: unknown): value is FeeUnit {
  return typeof value === "string" && (FEE_UNITS as string[]).includes(value);
}

function validAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0;
}

function validFee(fee: unknown): fee is ProductFee {
  if (!fee || typeof fee !== "object") return false;
  const { amount, unit } = fee as { amount?: unknown; unit?: unknown };
  return validAmount(amount) && isFeeUnit(unit);
}

export function bundleFeeOf(restaurant: FeeRestaurant | undefined): ProductFee | null {
  const amount = restaurant?.bundleFee;
  return validAmount(amount) && amount > 0 ? { amount, unit: "bundling" } : null;
}

export function restaurantFee(product: FeeProduct, restaurant: FeeRestaurant | undefined): ResolvedFee | null {
  if (product.isDrink) return { ...DRINK_FEE, source: "drink" };
  if (product.isBundle) {
    const bundle = bundleFeeOf(restaurant);
    if (bundle) return { ...bundle, source: "bundle" };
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
  return `Biaya jasa ${formatFee(fee.jastipFee, fee.feeUnit)}`;
}

export function feeRuleSummary(restaurant: FeeRestaurant, options: { hasDrinks?: boolean } = {}) {
  const parts: string[] = [];
  const rule = restaurant.feeRule;
  if (validFee(rule)) parts.push(`Biaya jasa ${formatFee(rule.amount, rule.unit)}`);
  const bundle = bundleFeeOf(restaurant);
  if (bundle) parts.push(`bundling ${formatFee(bundle.amount, bundle.unit)}`);
  if (options.hasDrinks) parts.push(`minuman ${formatFee(DRINK_FEE.amount, DRINK_FEE.unit)}`);
  if (rule?.minQty && rule.minQty > 1) parts.push(`minimal ${rule.minQty} pcs per order`);
  if (rule?.boxMultiple && rule.boxMultiple > 1) parts.push(`pakai box: kelipatan ${rule.boxMultiple}`);
  return parts.join(" · ");
}

export function boxEligible(restaurant: FeeRestaurant | undefined) {
  return !!restaurant?.feeRule?.boxMultiple && restaurant.feeRule.boxMultiple > 1;
}
