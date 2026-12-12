import { feeGroupOf, formatFee, overrideShadowsGroup, tierRangesText } from "../fees";
import type { FeeGroup, Product, ProductFee, Restaurant } from "../types";

type ProductRow = Pick<Product, "id" | "name" | "restaurantId"> & Partial<Pick<Product, "feeOverride" | "feeGroupId" | "isDrink">>;
type RestaurantRow = Pick<Restaurant, "id" | "name"> & Partial<Pick<Restaurant, "feeGroups">>;

export type ShadowedOverride = {
  productId: string;
  productName: string;
  restaurantId: string;
  restaurantName: string;
  override: ProductFee;
  group: Pick<FeeGroup, "id" | "name" | "unit">;
  tiers: string;
  sameAsFirstTier: boolean;
};

export type OverrideReport = { checked: number; withOverride: number; shadowed: ShadowedOverride[]; orphanGroupIds: { productId: string; productName: string; restaurantName: string; feeGroupId: string }[] };

export function findShadowedOverrides(restaurants: RestaurantRow[], products: ProductRow[]): OverrideReport {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const shadowed: ShadowedOverride[] = [];
  const orphanGroupIds: OverrideReport["orphanGroupIds"] = [];
  let withOverride = 0;
  for (const p of products) {
    const r = byId.get(p.restaurantId);
    if (p.feeOverride) withOverride++;
    const group = feeGroupOf(p, r);
    if (p.feeGroupId && !group) orphanGroupIds.push({ productId: p.id, productName: p.name, restaurantName: r?.name ?? p.restaurantId, feeGroupId: p.feeGroupId });
    if (!group || !overrideShadowsGroup(p, r) || !p.feeOverride) continue;
    shadowed.push({
      productId: p.id,
      productName: p.name,
      restaurantId: p.restaurantId,
      restaurantName: r?.name ?? p.restaurantId,
      override: p.feeOverride,
      group: { id: group.id, name: group.name, unit: group.unit },
      tiers: tierRangesText(group),
      sameAsFirstTier: p.feeOverride.amount === [...group.tiers].sort((a, b) => a.minQty - b.minQty)[0].amount && p.feeOverride.unit === group.unit,
    });
  }
  shadowed.sort((a, b) => a.restaurantName.localeCompare(b.restaurantName) || a.productName.localeCompare(b.productName));
  return { checked: products.length, withOverride, shadowed, orphanGroupIds };
}

export function overrideReportLines(report: OverrideReport) {
  const lines = [`Menu dicek: ${report.checked}, punya override biaya jasa: ${report.withOverride}`, `Override yang menutupi grup biaya jasa bertingkat: ${report.shadowed.length}`];
  for (const s of report.shadowed) {
    lines.push(`  [${s.productId}] ${s.restaurantName} / ${s.productName}: override ${formatFee(s.override.amount, s.override.unit)} menang atas grup ${s.group.name} (${s.tiers})${s.sameAsFirstTier ? ", sama dengan tarif tingkat pertama" : ""}`);
  }
  if (report.orphanGroupIds.length) {
    lines.push(`Menu dengan grup yang udah gak ada di resto: ${report.orphanGroupIds.length}`);
    for (const o of report.orphanGroupIds) lines.push(`  [${o.productId}] ${o.restaurantName} / ${o.productName}: feeGroupId "${o.feeGroupId}"`);
  }
  return lines;
}
