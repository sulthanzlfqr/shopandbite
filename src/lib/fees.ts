import type { FeeGroup, FeeRule, FeeTier, FeeUnit, Product, ProductFee, Restaurant } from "./types";

export const FEE_UNITS: FeeUnit[] = ["pcs", "box", "porsi", "bundling", "cup", "roti", "botol"];

export const DEFAULT_DRINK_FEE = 5000;

export const DRINK_FEE: ProductFee = { amount: DEFAULT_DRINK_FEE, unit: "cup" };

export const DEFAULT_FEE_RULE: FeeRule = { amount: 10000, unit: "pcs" };

export const MAX_FEE_GROUPS = 10;
export const MAX_FEE_TIERS = 6;

export type FeeSource = "product" | "group" | "drink" | "bundle" | "restaurant" | "legacy";

export type ResolvedFee = ProductFee & { source: FeeSource; group?: { id: string; name: string; minQty: number } };

export type FeeOptions = { drinkFee?: number; groupQty?: number };

type FeeProduct = Pick<Product, "isBundle" | "isDrink"> & Partial<Pick<Product, "feeOverride" | "jastipFee" | "feeUnit" | "feeGroupId">>;
type FeeRestaurant = Partial<Pick<Restaurant, "feeRule" | "bundleFee" | "feeGroups">>;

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

export function drinkFeeOf(options: FeeOptions = {}): ProductFee {
  return { amount: validAmount(options.drinkFee) ? options.drinkFee : DEFAULT_DRINK_FEE, unit: "cup" };
}

export function validFeeGroup(group: unknown): group is FeeGroup {
  if (!group || typeof group !== "object") return false;
  const g = group as Partial<FeeGroup>;
  if (typeof g.id !== "string" || !g.id || typeof g.name !== "string" || !isFeeUnit(g.unit) || !Array.isArray(g.tiers) || !g.tiers.length) return false;
  return g.tiers.every((t) => t && Number.isInteger(t.minQty) && t.minQty >= 1 && validAmount(t.amount));
}

export function sortedTiers(group: Pick<FeeGroup, "tiers">): FeeTier[] {
  return [...group.tiers].sort((a, b) => a.minQty - b.minQty);
}

export function feeGroupOf(product: Partial<Pick<Product, "feeGroupId">>, restaurant: FeeRestaurant | undefined): FeeGroup | null {
  if (!product.feeGroupId || !Array.isArray(restaurant?.feeGroups)) return null;
  const group = restaurant.feeGroups.find((g) => g.id === product.feeGroupId);
  return validFeeGroup(group) ? group : null;
}

export function tierFor(group: Pick<FeeGroup, "tiers">, qty: number): FeeTier {
  const tiers = sortedTiers(group);
  let chosen = tiers[0];
  for (const t of tiers) if (qty >= t.minQty) chosen = t;
  return chosen;
}

export function nextTier(group: Pick<FeeGroup, "tiers">, qty: number): (FeeTier & { need: number }) | null {
  const current = tierFor(group, qty);
  const next = sortedTiers(group).find((t) => t.minQty > qty && t.amount < current.amount);
  return next ? { ...next, need: next.minQty - qty } : null;
}

export function bundleFeeOf(restaurant: FeeRestaurant | undefined): ProductFee | null {
  const amount = restaurant?.bundleFee;
  return validAmount(amount) && amount > 0 ? { amount, unit: "bundling" } : null;
}

export function restaurantFee(product: FeeProduct, restaurant: FeeRestaurant | undefined, options: FeeOptions = {}): ResolvedFee | null {
  const group = feeGroupOf(product, restaurant);
  if (group) {
    const tier = tierFor(group, Math.max(1, options.groupQty ?? 1));
    return { amount: tier.amount, unit: group.unit, source: "group", group: { id: group.id, name: group.name, minQty: tier.minQty } };
  }
  if (product.isDrink) return { ...drinkFeeOf(options), source: "drink" };
  if (product.isBundle) {
    const bundle = bundleFeeOf(restaurant);
    if (bundle) return { ...bundle, source: "bundle" };
  }
  if (validFee(restaurant?.feeRule)) return { amount: restaurant.feeRule.amount, unit: restaurant.feeRule.unit, source: "restaurant" };
  return null;
}

export function resolveFee(product: FeeProduct, restaurant: FeeRestaurant | undefined, options: FeeOptions = {}): ResolvedFee {
  if (validFee(product.feeOverride)) return { amount: product.feeOverride.amount, unit: product.feeOverride.unit, source: "product" };
  const fromRestaurant = restaurantFee(product, restaurant, options);
  if (fromRestaurant) return fromRestaurant;
  return { amount: product.jastipFee ?? 0, unit: isFeeUnit(product.feeUnit) ? product.feeUnit : "pcs", source: "legacy" };
}

export function groupKey(restaurantId: string, groupId: string) {
  return `${restaurantId}::${groupId}`;
}

export function groupQuantities(lines: { product: Pick<Product, "restaurantId" | "feeGroupId" | "feeOverride">; qty: number }[]) {
  const out = new Map<string, number>();
  for (const l of lines) {
    if (!l.product.feeGroupId || validFee(l.product.feeOverride)) continue;
    const key = groupKey(l.product.restaurantId, l.product.feeGroupId);
    out.set(key, (out.get(key) ?? 0) + l.qty);
  }
  return out;
}

export function withFee<P extends Product>(product: P, restaurant: FeeRestaurant | undefined, options: FeeOptions = {}): P {
  const fee = resolveFee(product, restaurant, options);
  if (product.jastipFee === fee.amount && product.feeUnit === fee.unit) return product;
  return { ...product, jastipFee: fee.amount, feeUnit: fee.unit };
}

export function applyFees(products: Product[], restaurants: Restaurant[], options: FeeOptions = {}) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  return products.map((p) => withFee(p, byId.get(p.restaurantId), options));
}

export function formatRupiahPlain(amount: number) {
  return `Rp${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function formatFee(amount: number, unit: FeeUnit | undefined) {
  return `${formatRupiahPlain(amount)}/${unit ?? "pcs"}`;
}

export function feeLabel(fee: { jastipFee: number; feeUnit?: FeeUnit }) {
  return `Biaya jasa ${formatFee(fee.jastipFee, fee.feeUnit)}`;
}

export function groupTierText(group: Pick<FeeGroup, "tiers" | "unit">) {
  const tiers = sortedTiers(group);
  const [first, ...rest] = tiers;
  const more = rest.map((t) => `${formatFee(t.amount, group.unit)} mulai ${t.minQty} ${group.unit}`);
  return `${formatFee(first.amount, group.unit)}${more.length ? ` (${more.join(", ")})` : ""}`;
}

export function productFeeLabel(product: FeeProduct & { jastipFee: number; feeUnit?: FeeUnit }, restaurant: FeeRestaurant | undefined) {
  const group = validFee(product.feeOverride) ? null : feeGroupOf(product, restaurant);
  return group ? `Biaya jasa ${groupTierText(group)}` : feeLabel(product);
}

export function overrideShadowsGroup(product: Partial<Pick<Product, "feeOverride" | "feeGroupId">>, restaurant: FeeRestaurant | undefined) {
  return validFee(product.feeOverride) && !!feeGroupOf(product, restaurant);
}

export type TierRange = { from: number; to: number | null; amount: number };

export function tierRanges(group: Pick<FeeGroup, "tiers">): TierRange[] {
  const tiers = sortedTiers(group);
  return tiers.map((t, i) => ({ from: t.minQty, to: i + 1 < tiers.length ? tiers[i + 1].minQty - 1 : null, amount: t.amount }));
}

export function tierRangesText(group: Pick<FeeGroup, "tiers" | "unit">) {
  return tierRanges(group)
    .map((r) => {
      const span = r.to === null ? `${r.from}+` : r.to === r.from ? `${r.from}` : `${r.from}–${r.to}`;
      return `${span} ${group.unit}: ${formatFee(r.amount, group.unit)}`;
    })
    .join(", ");
}

export type GroupCardFee = { label: string; hint: string | null };

export function groupCardFee(product: FeeProduct & { jastipFee: number; feeUnit?: FeeUnit }, restaurant: FeeRestaurant | undefined, qtyInCart = 0): GroupCardFee {
  const group = validFee(product.feeOverride) ? null : feeGroupOf(product, restaurant);
  if (!group) return { label: feeLabel(product), hint: null };
  if (qtyInCart <= 0) return { label: `Biaya jasa ${groupTierText(group)}`, hint: null };
  const tier = tierFor(group, qtyInCart);
  const next = nextTier(group, qtyInCart);
  return {
    label: `Biaya jasa ${formatFee(tier.amount, group.unit)} (${qtyInCart} ${group.unit} ${group.name} di keranjang)`,
    hint: next ? `Tambah ${next.need} ${group.unit} lagi, biaya jasa jadi ${formatFee(next.amount, group.unit)}` : null,
  };
}

export function feeRuleSummary(restaurant: FeeRestaurant, options: { hasDrinks?: boolean; drinkFee?: number } = {}) {
  const parts: string[] = [];
  const rule = restaurant.feeRule;
  if (validFee(rule)) parts.push(`Biaya jasa ${formatFee(rule.amount, rule.unit)}`);
  const bundle = bundleFeeOf(restaurant);
  if (bundle) parts.push(`bundling ${formatFee(bundle.amount, bundle.unit)}`);
  if (options.hasDrinks) {
    const drink = drinkFeeOf(options);
    parts.push(`minuman ${formatFee(drink.amount, drink.unit)}`);
  }
  for (const g of Array.isArray(restaurant.feeGroups) ? restaurant.feeGroups.filter(validFeeGroup) : []) parts.push(`${g.name} ${groupTierText(g)}`);
  if (rule?.minQty && rule.minQty > 1) parts.push(`minimal ${rule.minQty} pcs per order`);
  if (rule?.boxMultiple && rule.boxMultiple > 1) parts.push(`pakai box: kelipatan ${rule.boxMultiple}`);
  return parts.join(" · ");
}

export function boxEligible(restaurant: FeeRestaurant | undefined) {
  return !!restaurant?.feeRule?.boxMultiple && restaurant.feeRule.boxMultiple > 1;
}

export type FeeGroupInput = { id?: unknown; name?: unknown; unit?: unknown; tiers?: unknown };

export function feeGroupId(name: string, taken: string[]) {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 30) || "grup";
  if (!taken.includes(base)) return base;
  for (let i = 2; i < 100; i++) if (!taken.includes(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now().toString(36)}`;
}

export function validateFeeGroups(raw: unknown): FeeGroup[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return { error: "Grup biaya jasa gak valid." };
  if (raw.length > MAX_FEE_GROUPS) return { error: `Maksimal ${MAX_FEE_GROUPS} grup biaya jasa.` };
  const out: FeeGroup[] = [];
  for (const item of raw as FeeGroupInput[]) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (name.length < 1 || name.length > 40) return { error: "Nama grup biaya jasa 1–40 karakter." };
    if (out.some((g) => g.name.toLowerCase() === name.toLowerCase())) return { error: `Grup "${name}" dobel.` };
    if (!isFeeUnit(item.unit)) return { error: `Satuan grup ${name} gak valid.` };
    if (!Array.isArray(item.tiers) || item.tiers.length === 0) return { error: `Grup ${name} butuh minimal satu tingkatan.` };
    if (item.tiers.length > MAX_FEE_TIERS) return { error: `Grup ${name} maksimal ${MAX_FEE_TIERS} tingkatan.` };
    const tiers: FeeTier[] = [];
    for (const t of item.tiers as { minQty?: unknown; amount?: unknown }[]) {
      const minQty = t?.minQty;
      const amount = t?.amount;
      if (typeof minQty !== "number" || !Number.isInteger(minQty) || minQty < 1 || minQty > 1000) return { error: `Minimal qty di grup ${name} harus angka bulat 1–1000.` };
      if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 10_000_000) return { error: `Biaya jasa di grup ${name} harus angka bulat 0–10 juta.` };
      tiers.push({ minQty, amount });
    }
    for (let i = 1; i < tiers.length; i++) {
      if (tiers[i].minQty <= tiers[i - 1].minQty) return { error: `Minimal qty di grup ${name} harus unik dan urut naik.` };
    }
    if (tiers[0].minQty !== 1) return { error: `Tingkatan pertama grup ${name} harus mulai dari 1.` };
    const rawId = typeof item.id === "string" && /^[a-z0-9-]{1,40}$/.test(item.id) ? item.id : "";
    const id = rawId && !out.some((g) => g.id === rawId) ? rawId : feeGroupId(name, out.map((g) => g.id));
    out.push({ id, name, unit: item.unit, tiers });
  }
  return out;
}
