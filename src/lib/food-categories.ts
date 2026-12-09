import type { FoodCategory, Product, Restaurant } from "./types";

export type FoodCategoryInfo = { name: FoodCategory; slug: string; blurb: string; tone: string };

export const FOOD_CATEGORIES: FoodCategoryInfo[] = [
  { name: "Roti & Bakery", slug: "roti-bakery", blurb: "Sourdough, roti manis, pastry", tone: "bg-yellow" },
  { name: "Dessert", slug: "dessert", blurb: "Bolu, cake, yang manis-manis", tone: "bg-pink" },
  { name: "Snack", slug: "snack", blurb: "Camilan buat nemenin nugas", tone: "bg-paper" },
  { name: "Minuman", slug: "minuman", blurb: "Kopi, teh, yang seger", tone: "bg-green" },
  { name: "Makanan Berat", slug: "makanan-berat", blurb: "Biar kenyang beneran", tone: "bg-pink-soft" },
  { name: "Viral Food", slug: "viral-food", blurb: "Yang lagi rame di FYP", tone: "bg-pink-strong" },
];

export const VIRAL_CATEGORY: FoodCategory = "Viral Food";

const NAMES = new Set<string>(FOOD_CATEGORIES.map((c) => c.name));

export function isFoodCategory(value: unknown): value is FoodCategory {
  return typeof value === "string" && NAMES.has(value);
}

export function categoryHref(category: FoodCategoryInfo | FoodCategory) {
  const info = typeof category === "string" ? FOOD_CATEGORIES.find((c) => c.name === category) : category;
  return info ? `/restaurants?kategori=${info.slug}` : "/restaurants";
}

export function parseCategoryParam(params: { get(name: string): string | null }): FoodCategory | null {
  const slug = params.get("kategori")?.trim().toLowerCase();
  const bySlug = slug ? FOOD_CATEGORIES.find((c) => c.slug === slug) : undefined;
  if (bySlug) return bySlug.name;
  const legacy = params.get("category");
  return isFoodCategory(legacy) ? legacy : null;
}

type CatProduct = Pick<Product, "restaurantId" | "category" | "isAvailable"> & Partial<Pick<Product, "isDrink" | "isDemo" | "foodCategory" | "viral">>;
type CatRestaurant = Pick<Restaurant, "id" | "category" | "isAvailable"> & Partial<Pick<Restaurant, "viral">>;

export function isDrinkProduct(p: Pick<CatProduct, "category" | "isDrink">) {
  return p.isDrink === true || (typeof p.category === "string" && /^minuman\b/i.test(p.category.trim()));
}

export function isViralRestaurant(r: Pick<CatRestaurant, "category" | "viral">) {
  return r.viral === true || r.category === VIRAL_CATEGORY;
}

export function productBaseCategory(p: CatProduct, r: CatRestaurant | undefined): FoodCategory | null {
  if (isFoodCategory(p.foodCategory)) return p.foodCategory;
  if (isDrinkProduct(p)) return "Minuman";
  return r && isFoodCategory(r.category) ? r.category : null;
}

export function productCategories(p: CatProduct, r: CatRestaurant | undefined): FoodCategory[] {
  const out = new Set<FoodCategory>();
  const base = productBaseCategory(p, r);
  if (base) out.add(base);
  if (p.viral === true || (r && isViralRestaurant(r))) out.add(VIRAL_CATEGORY);
  return [...out];
}

export function isActiveListing(p: CatProduct, r: CatRestaurant | undefined) {
  return !!r && r.isAvailable === true && p.isAvailable === true && p.isDemo !== true;
}

export function productInCategory(p: CatProduct, r: CatRestaurant | undefined, category: FoodCategory) {
  return isActiveListing(p, r) && productCategories(p, r).includes(category);
}

export type CategoryStat = { restaurants: number; menus: number };

export function categoryStats(restaurants: CatRestaurant[], products: CatProduct[]): Record<FoodCategory, CategoryStat> {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const restos = new Map<FoodCategory, Set<string>>();
  const stats = Object.fromEntries(FOOD_CATEGORIES.map((c) => [c.name, { restaurants: 0, menus: 0 }])) as Record<FoodCategory, CategoryStat>;
  for (const p of products) {
    const r = byId.get(p.restaurantId);
    if (!isActiveListing(p, r)) continue;
    for (const c of productCategories(p, r)) {
      stats[c].menus++;
      if (!restos.has(c)) restos.set(c, new Set());
      restos.get(c)!.add(p.restaurantId);
    }
  }
  for (const [c, set] of restos) stats[c].restaurants = set.size;
  return stats;
}

export function restaurantIdsInCategory(restaurants: CatRestaurant[], products: CatProduct[], category: FoodCategory) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const ids = new Set<string>();
  for (const p of products) if (productInCategory(p, byId.get(p.restaurantId), category)) ids.add(p.restaurantId);
  return ids;
}

export function visibleCategories(stats: Record<FoodCategory, CategoryStat>) {
  return FOOD_CATEGORIES.filter((c) => c.name !== VIRAL_CATEGORY || stats[c.name].restaurants > 0);
}

export function categoryCountLabel(stat: CategoryStat) {
  return `${stat.restaurants} resto · ${stat.menus} menu`;
}
