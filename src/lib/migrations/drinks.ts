import { DRINK_FEE } from "../fees";
import type { ModifierGroup } from "../types";
import { DRINK_GROUPS } from "./tji-laki-antri";

export type Temp = "both" | "cold" | "none";
export type DrinkSpec = { name: string; price: number; temp: Temp; category: string };
export type RestaurantSpec = { key: string; label: string; match: RegExp; drinks: DrinkSpec[]; reportOnly?: boolean };

export const ES_GROUP: ModifierGroup = { id: "es", name: "Es", required: true, multi: false, options: [{ id: "normal", name: "Normal", price: 0 }, { id: "less-ice", name: "Less ice", price: 0 }], showWhen: null };

export function drinkModifiers(temp: Temp): ModifierGroup[] {
  if (temp === "both") return DRINK_GROUPS;
  if (temp === "cold") return [ES_GROUP];
  return [];
}

const d = (category: string) => (name: string, price: number, temp: Temp = "none"): DrinkSpec => ({ name, price, temp, category });
const susu = d("Minuman Susu");
const kopi = d("Minuman Kopi");
const tehSusu = d("Teh Susu");
const kombucha = d("Kombucha");
const khas = d("Minuman Khas");
const klasik = d("Kopi Klasik");
const minuman = d("Minuman");

export const DRINK_CATALOG: RestaurantSpec[] = [
  {
    key: "roti-merak",
    label: "Roti Merak",
    match: /roti\s*merak/i,
    drinks: [
      susu("Susu Merak Original", 29000),
      susu("Susu Merak Butterscotch", 29000),
      susu("Susu Merak Vanilla", 29000),
      susu("Susu Merak Cokelat", 29000),
      susu("Susu Merak Strawberry", 29000),
      kopi("Es Kopi Susu Merak", 29000, "cold"),
      kopi("Americano", 29000, "both"),
      kopi("Cold Brew Cream (Montblanc)", 35000, "cold"),
      kopi("Latte", 35000, "both"),
      kopi("Hot Cappuccino", 35000),
      tehSusu("Teh Susu Merak Matcha", 35000),
      tehSusu("Teh Susu Merak Earl Grey", 35000),
      kombucha("Kombucha Black Tea", 35000),
      kombucha("Kombucha Pineapple", 35000),
      kombucha("Kombucha Mango Mint", 35000),
    ],
  },
  {
    key: "tji-laki",
    label: "Tji Laki 9",
    match: /tji\s*laki\s*9/i,
    drinks: [
      khas("Es Kopi Tji Laki", 28000, "cold"),
      khas("Es Kopi Tji Laki Earl Grey", 28000, "cold"),
      khas("Earl Grey Jahe Susu", 28000, "both"),
      ...["Hojicha Susu", "Matcha Susu", "Chai Susu", "Chai Kopi Susu", "Coklat Susu Tji Laki", "Kunyit Susu", "Creamy Teh Strawberry", "Teh Kayu Manis", "Cincau Tji Laki"].map((n) => khas(n, 25000, "both")),
      klasik("Espresso", 25000),
      klasik("Americano", 25000, "both"),
      klasik("Cappuccino", 25000, "both"),
      klasik("Latte", 25000, "both"),
    ],
  },
  {
    key: "brownies-tjihapit",
    label: "Brownies Tjihapit",
    match: /brownies\s*tjihapit/i,
    drinks: [minuman("Tiramisu Latte", 20000), minuman("Es Kopi Susu", 18000, "cold"), minuman("Matcha Latte", 23000), minuman("Iced Earl Grey Milk Tea", 23000, "cold")],
  },
  { key: "tahu-priangan", label: "Tahu Priangan", match: /tahu\s*priangan/i, drinks: [], reportOnly: true },
  { key: "donat-subur-jaya", label: "Donat Subur Jaya", match: /donat\s*subur/i, drinks: [], reportOnly: true },
];

export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .replace(/\(\s*(p\s*\/\s*d|hot\s*\/\s*ice|panas\s*\/\s*dingin|dingin|panas)\s*\)/g, " ")
    .replace(/\bcoklat\b/g, "cokelat")
    .replace(/\bcappucino\b/g, "cappuccino")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const DRINK_CATEGORY = /minum|drink|beverage|kopi|coffee|tea\b|teh\b/i;
const DRINK_WORDS = /\b(kopi|coffee|latte|americano|espresso|cappuccino|teh|tea|matcha|hojicha|chai|kombucha|cold brew|milk|susu|cincau|soda|jus|juice)\b/i;

type R = { id: string; name: string; isAvailable?: boolean; menuCategories?: string[] };
type P = { id: string; restaurantId: string; name: string; price: number; isAvailable?: boolean; isDrink?: boolean; category?: string; excludedBatchIds?: string[]; batchIds?: string[]; modifiers?: ModifierGroup[]; position?: number; jastipFee?: number; feeUnit?: string; feeOverride?: unknown };
type B = { id: string; status: string; name?: string; number?: number; restaurantIds?: string[] };

export type DrinkChange = { id: string; restaurant: string; name: string; changes: string[]; patch: Record<string, unknown>; deleteBatchIds: boolean };
export type DrinkCreate = { id: string; restaurant: string; name: string; data: Record<string, unknown> };

export type DrinkPlan = {
  activate: DrinkChange[];
  create: DrinkCreate[];
  modifiers: { id: string; restaurant: string; name: string; groups: string }[];
  batches: { id: string; label: string; addRestaurantIds: string[] }[];
  reported: { restaurant: string; drinks: { id: string; name: string; status: string }[] }[];
  suspects: { id: string; restaurant: string; name: string }[];
  priceDiffs: { id: string; restaurant: string; name: string; current: number; catalog: number }[];
  categories: { id: string; restaurant: string; add: string[] }[];
  missingRestaurants: string[];
};

const sameGroups = (a: ModifierGroup[] | undefined, b: ModifierGroup[]) => JSON.stringify(a ?? []) === JSON.stringify(b);

function slug(v: string) {
  return v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
}

export function isDrinkProduct(p: P, catalogNames: Set<string>) {
  return !!p.isDrink || DRINK_CATEGORY.test(p.category ?? "") || catalogNames.has(normalizeName(p.name));
}

export function planDrinks(restaurants: R[], products: P[], batches: B[], catalog: RestaurantSpec[] = DRINK_CATALOG): DrinkPlan {
  const plan: DrinkPlan = { activate: [], create: [], modifiers: [], batches: [], reported: [], suspects: [], priceDiffs: [], categories: [], missingRestaurants: [] };
  const activeBatches = batches.filter((b) => b.status === "open");
  const activeIds = new Set(activeBatches.map((b) => b.id));
  const batchAdds = new Map<string, Set<string>>();
  const usedIds = new Set(products.map((p) => p.id));

  for (const spec of catalog) {
    const restaurant = restaurants.find((r) => spec.match.test(r.name));
    if (!restaurant) {
      plan.missingRestaurants.push(spec.label);
      continue;
    }
    const catalogNames = new Set(spec.drinks.map((x) => normalizeName(x.name)));
    const menu = products.filter((p) => p.restaurantId === restaurant.id);
    const drinks = menu.filter((p) => isDrinkProduct(p, catalogNames));
    for (const p of menu) if (!drinks.includes(p) && DRINK_WORDS.test(p.name)) plan.suspects.push({ id: p.id, restaurant: restaurant.name, name: p.name });
    if (spec.reportOnly) plan.reported.push({ restaurant: restaurant.name, drinks: drinks.map((p) => ({ id: p.id, name: p.name, status: p.isAvailable === false ? "nonaktif → diaktifkan" : "aktif" })) });

    for (const p of drinks) {
      const changes: string[] = [];
      const patch: Record<string, unknown> = {};
      if (p.isAvailable === false) { patch.isAvailable = true; changes.push("diaktifkan"); }
      if (!p.isDrink) { patch.isDrink = true; changes.push("ditandai minuman (biaya jasa Rp5.000/cup)"); }
      if (!p.feeOverride && (p.jastipFee !== DRINK_FEE.amount || p.feeUnit !== DRINK_FEE.unit)) { patch.jastipFee = DRINK_FEE.amount; patch.feeUnit = DRINK_FEE.unit; changes.push(`fee ${p.jastipFee ?? "-"} → Rp5.000/cup`); }
      const excluded = (p.excludedBatchIds ?? []).filter((id) => activeIds.has(id));
      if (excluded.length) { patch.excludedBatchIds = (p.excludedBatchIds ?? []).filter((id) => !activeIds.has(id)); changes.push(`gak dikecualikan lagi dari batch aktif (${excluded.join(", ")})`); }
      const deleteBatchIds = Array.isArray(p.batchIds) && p.batchIds.length === 0;
      if (deleteBatchIds) changes.push("batchIds kosong (data lama) dihapus");
      const spec2 = spec.drinks.find((x) => normalizeName(x.name) === normalizeName(p.name));
      if (spec2) {
        const groups = drinkModifiers(spec2.temp);
        if (groups.length && !sameGroups(p.modifiers, groups)) {
          patch.modifiers = groups;
          changes.push(`modifier ${groups.map((g) => g.name).join(" + ")}`);
          plan.modifiers.push({ id: p.id, restaurant: restaurant.name, name: p.name, groups: groups.map((g) => g.name).join(" + ") });
        }
        if (spec2.price !== p.price) plan.priceDiffs.push({ id: p.id, restaurant: restaurant.name, name: p.name, current: p.price, catalog: spec2.price });
      }
      if (changes.length) plan.activate.push({ id: p.id, restaurant: restaurant.name, name: p.name, changes, patch, deleteBatchIds });
    }

    let position = Math.max(0, ...menu.map((p) => p.position ?? 0));
    for (const spec2 of spec.drinks) {
      const key = normalizeName(spec2.name);
      if (menu.some((p) => normalizeName(p.name) === key)) continue;
      let id = `${slug(restaurant.id)}-drink-${slug(spec2.name)}`.slice(0, 100);
      for (let n = 2; usedIds.has(id); n++) id = `${slug(restaurant.id)}-drink-${slug(spec2.name)}-${n}`.slice(0, 100);
      usedIds.add(id);
      const groups = drinkModifiers(spec2.temp);
      position += 1;
      plan.create.push({
        id,
        restaurant: restaurant.name,
        name: spec2.name,
        data: {
          restaurantId: restaurant.id,
          slug: slug(spec2.name),
          name: spec2.name,
          description: `${spec2.name} dari ${restaurant.name}.`,
          image: "",
          price: spec2.price,
          jastipFee: DRINK_FEE.amount,
          feeUnit: DRINK_FEE.unit,
          feeOverride: null,
          isBundle: false,
          isDrink: true,
          category: spec2.category,
          stock: "in-stock",
          isAvailable: true,
          excludedBatchIds: [],
          unit: "1 cup",
          position,
          modifiers: groups,
        },
      });
      if (groups.length) plan.modifiers.push({ id, restaurant: restaurant.name, name: spec2.name, groups: groups.map((g) => g.name).join(" + ") });
    }

    const newCats = Array.from(new Set(plan.create.filter((c) => c.data.restaurantId === restaurant.id).map((c) => String(c.data.category)))).filter((c) => !(restaurant.menuCategories ?? []).includes(c));
    if (newCats.length) plan.categories.push({ id: restaurant.id, restaurant: restaurant.name, add: newCats });
    const touches = drinks.length > 0 || plan.create.some((c) => c.data.restaurantId === restaurant.id);
    if (touches && restaurant.isAvailable !== false) {
      for (const b of activeBatches) {
        if (Array.isArray(b.restaurantIds) && !b.restaurantIds.includes(restaurant.id)) batchAdds.set(b.id, (batchAdds.get(b.id) ?? new Set()).add(restaurant.id));
      }
    }
  }

  for (const [id, set] of batchAdds) {
    const b = batches.find((x) => x.id === id)!;
    plan.batches.push({ id, label: b.number ? `Batch #${b.number}${b.name ? ` · ${b.name}` : ""}` : id, addRestaurantIds: Array.from(set) });
  }
  return plan;
}

