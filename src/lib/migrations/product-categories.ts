import { isDrinkProduct, isFoodCategory, productBaseCategory } from "../food-categories";

export type RawDoc = { id: string; data: Record<string, unknown> };

const DRINK_HINT = /\b(minuman|kopi|coffee|latte|espresso|americano|cappuccino|kombucha|jus|juice|smoothie|soda|lemonade|frappe|teh|tea|boba|es kopi|es teh|es susu|susu segar|milk tea)\b/i;

const FOOD_HINT = /\b(roti|bolu|bread|saltbread|salt bread|donat|donut|cake|kue|brownies?|cookies?|croissant|pastry|pastri|bolen|butter|mochi|tart|bun|shokupan|kataifi|cheesecake|pudding|puding|waffle|crepe|bomboloni|choux|roll)\b/i;

export type ProductCategoryPlan = {
  productPatches: { id: string; restaurantId: string; name: string; patch: Record<string, unknown>; reason: string }[];
  restaurantPatches: { id: string; name: string; addMenuCategories: string[] }[];
  reports: string[];
};

function str(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}

export function planProductCategories(restaurants: RawDoc[], products: RawDoc[]): ProductCategoryPlan {
  const byId = new Map(restaurants.map((r) => [r.id, r.data]));
  const productPatches: ProductCategoryPlan["productPatches"] = [];
  const missingMenu = new Map<string, Set<string>>();
  const reports: string[] = [];

  for (const r of restaurants) {
    if (!isFoodCategory(r.data.category)) reports.push(`Resto "${str(r.data.name) || r.id}" kategori utamanya gak valid: ${JSON.stringify(r.data.category ?? null)}`);
  }

  for (const { id, data } of products) {
    const name = str(data.name) || id;
    const restaurantId = str(data.restaurantId);
    const r = byId.get(restaurantId);
    if (!r) {
      reports.push(`Menu "${name}" restonya gak ada (${restaurantId || "kosong"})`);
      continue;
    }
    const menuCategories = Array.isArray(r.menuCategories) ? (r.menuCategories as unknown[]).filter((c): c is string => typeof c === "string") : [];
    const category = str(data.category);
    const patch: Record<string, unknown> = {};
    const reasons: string[] = [];

    if (!category) {
      if (menuCategories[0]) {
        patch.category = menuCategories[0];
        reasons.push(`kategori menu kosong, diisi "${menuCategories[0]}"`);
      } else reports.push(`Menu "${name}" kategori menunya kosong dan restonya belum punya kategori menu`);
    } else if (!menuCategories.includes(category)) {
      if (!missingMenu.has(restaurantId)) missingMenu.set(restaurantId, new Set());
      missingMenu.get(restaurantId)!.add(category);
    }

    if (data.foodCategory !== undefined && data.foodCategory !== null && !isFoodCategory(data.foodCategory)) {
      patch.foodCategory = null;
      reasons.push(`foodCategory gak valid (${JSON.stringify(data.foodCategory)}), dikosongkan`);
    }

    const effective = { restaurantId, category: (patch.category as string) ?? category, isAvailable: data.isAvailable === true, isDrink: data.isDrink === true, foodCategory: patch.foodCategory === null ? null : (data.foodCategory as never) };
    const looksDrink = DRINK_HINT.test(`${category} ${name}`) && !FOOD_HINT.test(`${category} ${name}`);
    if (looksDrink && !isDrinkProduct(effective) && productBaseCategory(effective, { id: restaurantId, category: r.category as never, isAvailable: r.isAvailable === true }) !== "Minuman") {
      patch.foodCategory = "Minuman";
      reasons.push(`kelihatan minuman (seksi "${category}") tapi belum dihitung Minuman, foodCategory jadi "Minuman"`);
    }

    if (reasons.length) productPatches.push({ id, restaurantId, name, patch, reason: reasons.join("; ") });
  }

  const restaurantPatches = [...missingMenu].map(([id, set]) => ({ id, name: str(byId.get(id)?.name) || id, addMenuCategories: [...set].sort() }));
  return { productPatches, restaurantPatches, reports };
}
