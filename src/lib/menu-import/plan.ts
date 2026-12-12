import { DEFAULT_FEE_RULE, DRINK_FEE, feeGroupId, resolveFee, validateFeeGroups } from "../fees";
import { DEFAULT_TAX_RATE, restaurantTax } from "../tax";
import { productBaseCategory } from "../food-categories";
import { slugify } from "../format";
import { modifierSlug, validateModifierGroups } from "../modifiers";
import { DAY_KEYS, type OpeningHours } from "../opening-hours";
import { nextPosition } from "../positions";
import { normalizeInstagram } from "../restaurant-info";
import type { Batch, FeeGroup, FeeRule, FoodCategory, ModifierGroup, Product, Restaurant, RestaurantTax } from "../types";
import { normalizeName, type MenuImport, type MenuImportModifier, type MenuImportProduct } from "./schema";

export type FieldChange = { field: string; label: string; before: unknown; after: unknown };
export type ProductStatus = "new" | "price" | "other" | "same";
export type ProductRow = {
  index: number;
  status: ProductStatus;
  name: string;
  existingId: string | null;
  existingName: string | null;
  existingActive: boolean | null;
  priceBefore: number | null;
  price: number;
  category: FoodCategory | null;
  changes: FieldChange[];
  needsReview: boolean;
  warnings: string[];
};
export type MissingRow = { id: string; name: string; price: number };
export type RestaurantPlan = {
  status: "new" | "update" | "same";
  id: string | null;
  name: string;
  matchedBy: "target" | "slug" | "name" | null;
  changes: FieldChange[];
  warnings: string[];
};
export type ImportCounts = { new: number; price: number; other: number; same: number; missing: number; review: number };
export type ImportPlan = { mode: MenuImport["mode"]; restaurant: RestaurantPlan; rows: ProductRow[]; missing: MissingRow[]; counts: ImportCounts; error: string | null };

export type ImportContext = {
  restaurants: Restaurant[];
  products: Product[];
  batches: Pick<Batch, "id" | "status" | "restaurantIds" | "name" | "number">[];
  targetRestaurantId?: string | null;
};

export type ImportDecisions = { deactivateIds: string[]; addToBatches: boolean };

type Doc = Record<string, unknown>;
export type DocWrite = { id: string; isNew: boolean; data: Doc; before: Doc; unset: string[] };
export type ImportSummary = { created: number; updated: number; deactivated: number; feeUpdated: number; unchanged: number };
export type ImportWrites = { restaurant: DocWrite | null; restaurantId: string; restaurantName: string; restaurantIsNew: boolean; products: DocWrite[]; batchIds: string[]; summary: ImportSummary };
export type ImportSnapshot = { restaurant: { id: string; isNew: boolean; before: Doc; unset: string[] }; products: { id: string; isNew: boolean; before: Doc; unset: string[] }[]; batchIds: string[] };

const TONES = ["#FFE08A", "#E47AB5", "#F28AB8", "#65B77C", "#F5C7DE", "#BDE8CB", "#C3DBEE", "#F6CDB0"];
const PRICE_JUMP = 0.5;

const LABEL: Record<string, string> = {
  name: "Nama",
  price: "Harga",
  foodCategory: "Kategori",
  category: "Seksi menu",
  description: "Deskripsi",
  isDrink: "Minuman",
  isBundle: "Bundling",
  feeOverride: "Override biaya jasa",
  modifiers: "Varian",
  jastipFee: "Biaya jasa",
  instagram: "Instagram",
  address: "Alamat",
  openingHours: "Jam buka",
  feeRule: "Biaya jasa resto",
  bundleFee: "Biaya jasa bundling",
  tax: "PPN",
  feeGroups: "Grup biaya jasa",
  feeGroupId: "Grup biaya jasa",
  menuCategories: "Seksi menu",
};

function same(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function toOpeningHours(raw: NonNullable<MenuImport["restaurant"]["openingHours"]>): OpeningHours {
  const out = {} as OpeningHours;
  for (const key of DAY_KEYS) {
    const v = raw[key];
    out[key] = v === "tutup" ? null : { open: v.slice(0, 5), close: v.slice(6, 11) };
  }
  return out;
}

export function toFeeRule(fee: NonNullable<MenuImport["restaurant"]["fee"]>): FeeRule {
  const rule: FeeRule = { amount: fee.amount, unit: fee.unit };
  if (fee.minQty && fee.minQty > 1) rule.minQty = fee.minQty;
  if (fee.boxMultiple && fee.boxMultiple > 1) rule.boxMultiple = fee.boxMultiple;
  return rule;
}

export function toTax(tax: NonNullable<MenuImport["restaurant"]["tax"]>): RestaurantTax {
  return { pricesIncludeTax: tax.pricesIncludeTax, rate: typeof tax.rate === "number" ? Math.round(tax.rate * 10000) / 10000 : DEFAULT_TAX_RATE };
}

export function toFeeGroups(groups: NonNullable<MenuImport["restaurant"]["feeGroups"]>, existing: FeeGroup[] = []): FeeGroup[] {
  const ids: string[] = [];
  const draft = groups.map((g) => {
    const match = existing.find((x) => normalizeName(x.name) === normalizeName(g.name));
    const id = match && !ids.includes(match.id) ? match.id : feeGroupId(g.name, [...ids, ...existing.map((x) => x.id)]);
    ids.push(id);
    return { id, name: g.name.trim(), unit: g.unit, tiers: g.tiers.map((t) => ({ minQty: t.minQty, amount: t.amount })) };
  });
  const valid = validateFeeGroups(draft);
  return "error" in valid ? [] : valid;
}

function groupIdByName(groups: FeeGroup[] | undefined, name: string | null | undefined) {
  if (!name) return undefined;
  return (groups ?? []).find((g) => normalizeName(g.name) === normalizeName(name))?.id;
}

function cleanFeeRule(rule: FeeRule | undefined) {
  if (!rule) return null;
  const out: FeeRule = { amount: rule.amount, unit: rule.unit };
  if (rule.minQty && rule.minQty > 1) out.minQty = rule.minQty;
  if (rule.boxMultiple && rule.boxMultiple > 1) out.boxMultiple = rule.boxMultiple;
  return out;
}

export function toModifierGroups(mods: MenuImportModifier[]): ModifierGroup[] | { error: string } {
  const ids = new Map<string, string>();
  const raw = mods.map((m, i) => {
    const id = modifierSlug(m.name) || `grup-${i + 1}`;
    ids.set(normalizeName(m.name), id);
    return { m, id };
  });
  const groups = raw.map(({ m, id }) => {
    const entry = Object.entries(m.showIf ?? {})[0];
    let showWhen: ModifierGroup["showWhen"] = null;
    if (entry) {
      const parent = mods.find((x) => normalizeName(x.name) === normalizeName(entry[0]));
      const option = parent?.options.find((o) => normalizeName(o.name) === normalizeName(entry[1]));
      const groupId = ids.get(normalizeName(entry[0]));
      if (parent && option && groupId) showWhen = { groupId, optionId: modifierSlug(option.name) || "opsi" };
    }
    return {
      id,
      name: m.name,
      required: m.required === true,
      multi: m.multiple === true,
      options: m.options.map((o, k) => ({ id: modifierSlug(o.name) || `opsi-${k + 1}`, name: o.name, price: o.price ?? 0 })),
      showWhen,
    };
  });
  return validateModifierGroups(groups);
}

function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

export function similarNames(a: string, b: string) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y || x === y) return false;
  const compactX = x.replace(/ /g, "");
  const compactY = y.replace(/ /g, "");
  if (compactX === compactY) return true;
  if (Math.min(compactX.length, compactY.length) >= 5 && editDistance(compactX, compactY) <= 2) return true;
  const tx = new Set(x.split(" "));
  const ty = new Set(y.split(" "));
  const shared = [...tx].filter((t) => ty.has(t)).length;
  const union = new Set([...tx, ...ty]).size;
  if (union >= 3 && shared / union >= 0.75) return true;
  return (tx.size >= 2 && [...tx].every((t) => ty.has(t))) || (ty.size >= 2 && [...ty].every((t) => tx.has(t)));
}

export function matchRestaurant(data: MenuImport, ctx: ImportContext): { restaurant: Restaurant | null; by: RestaurantPlan["matchedBy"]; error: string | null } {
  if (ctx.targetRestaurantId) {
    const r = ctx.restaurants.find((x) => x.id === ctx.targetRestaurantId);
    if (!r) return { restaurant: null, by: null, error: "Resto tujuan yang dipilih gak ketemu." };
    return { restaurant: r, by: "target", error: null };
  }
  const slug = data.restaurant.slug;
  if (slug) {
    const r = ctx.restaurants.find((x) => x.slug === slug);
    if (r) return { restaurant: r, by: "slug", error: null };
  }
  const key = normalizeName(data.restaurant.name);
  const r = ctx.restaurants.find((x) => normalizeName(x.name) === key);
  return r ? { restaurant: r, by: "name", error: null } : { restaurant: null, by: null, error: null };
}

export function matchProduct(name: string, products: Product[]) {
  const key = normalizeName(name);
  const found = products.filter((p) => normalizeName(p.name) === key);
  return found.find((p) => p.isAvailable !== false) ?? found[0] ?? null;
}

function hashIndex(value: string, size: number) {
  let h = 0;
  for (const ch of value) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % size;
}

function uniqueSlug(base: string, restaurants: Restaurant[]) {
  const root = base || "resto";
  if (!restaurants.some((r) => r.slug === root)) return root;
  for (let i = 2; i < 1000; i++) if (!restaurants.some((r) => r.slug === `${root}-${i}`)) return `${root}-${i}`;
  return `${root}-${Date.now().toString(36)}`;
}

function mostCommon(values: (FoodCategory | null | undefined)[]): FoodCategory | null {
  const counts = new Map<FoodCategory, number>();
  for (const v of values) if (v && v !== "Minuman" && v !== "Viral Food") counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: FoodCategory | null = null;
  for (const [k, n] of counts) if (!best || n > (counts.get(best) ?? 0)) best = k;
  return best;
}

type Computed = {
  plan: ImportPlan;
  restaurantDoc: Restaurant | null;
  restaurantPatch: Doc;
  restaurantBefore: Doc;
  restaurantUnset: string[];
  productWrites: Map<string, { isNew: boolean; data: Doc; before: Doc; unset: string[] }>;
  products: Product[];
  nextRestaurant: Restaurant | null;
};

function diff(target: Doc, current: Doc, fields: string[], patch: Doc, before: Doc, unset: string[], changes: FieldChange[] | null) {
  for (const f of fields) {
    if (!(f in target)) continue;
    if (same(target[f], current[f])) continue;
    patch[f] = target[f];
    if (current[f] === undefined) unset.push(f);
    else before[f] = current[f];
    if (changes) changes.push({ field: f, label: LABEL[f] ?? f, before: current[f] ?? null, after: target[f] });
  }
}

const DRINK_SECTION = /minum|kopi|coffee|\bteh\b|\btea\b|drink|\bjus\b|juice|kombucha/i;

function sectionFor(p: MenuImportProduct, isDrink: boolean, category: FoodCategory | null, sections: string[], restaurant: Pick<Restaurant, "category">) {
  if (p.section) return p.section;
  const existing = sections.find((s) => DRINK_SECTION.test(s) === isDrink);
  if (existing) return existing;
  if (isDrink) return "Minuman";
  return category || restaurant.category || "Menu";
}

function compute(data: MenuImport, ctx: ImportContext, newId: (prefix: string) => string, today: string): Computed {
  const match = matchRestaurant(data, ctx);
  const rWarnings: string[] = [];
  const empty: Computed = {
    plan: { mode: data.mode, restaurant: { status: "same", id: null, name: data.restaurant.name, matchedBy: null, changes: [], warnings: [] }, rows: [], missing: [], counts: { new: 0, price: 0, other: 0, same: 0, missing: 0, review: 0 }, error: match.error },
    restaurantDoc: null,
    restaurantPatch: {},
    restaurantBefore: {},
    restaurantUnset: [],
    productWrites: new Map(),
    products: [],
    nextRestaurant: null,
  };
  if (match.error) return empty;
  const existing = match.restaurant;
  const src = data.restaurant;

  let instagram: string | null | undefined;
  if (src.instagram !== undefined && src.instagram !== null) {
    const ig = normalizeInstagram(src.instagram);
    if (typeof ig === "string") instagram = ig || null;
    else rWarnings.push(`Instagram "${src.instagram}" gak valid, diabaikan.`);
  }
  const target: Doc = {};
  if (instagram !== undefined) target.instagram = instagram;
  if (src.category) target.category = src.category;
  if (src.address) target.address = src.address;
  if (src.description) target.description = src.description;
  if (src.openingHours) target.openingHours = toOpeningHours(src.openingHours);
  if (src.fee) {
    target.feeRule = toFeeRule(src.fee);
    if (src.fee.bundleAmount !== undefined && src.fee.bundleAmount !== null) target.bundleFee = src.fee.bundleAmount > 0 ? src.fee.bundleAmount : null;
  }
  if (src.tax) target.tax = toTax(src.tax);
  if (src.feeGroups) target.feeGroups = toFeeGroups(src.feeGroups, existing?.feeGroups ?? []);

  const rChanges: FieldChange[] = [];
  const restaurantPatch: Doc = {};
  const restaurantBefore: Doc = {};
  const restaurantUnset: string[] = [];
  let restaurantDoc: Restaurant | null = null;
  let nextRestaurant: Restaurant;
  const restaurantId = existing?.id ?? newId("r-");

  if (existing) {
    if (match.by !== "name" && normalizeName(existing.name) !== normalizeName(src.name)) rWarnings.push(`Nama di JSON "${src.name}", nama resto tetap "${existing.name}".`);
    if (src.slug && src.slug !== existing.slug) rWarnings.push(`Slug di JSON "${src.slug}" beda, slug resto tetap "${existing.slug}".`);
    const current: Doc = { ...existing, feeRule: cleanFeeRule(existing.feeRule) ?? undefined, tax: existing.tax ? restaurantTax(existing) : undefined, feeGroups: existing.feeGroups?.length ? existing.feeGroups : undefined };
    if (target.feeGroups && (target.feeGroups as FeeGroup[]).length === 0 && current.feeGroups === undefined) delete target.feeGroups;
    diff(target, current, ["instagram", "category", "address", "description", "openingHours", "feeRule", "bundleFee", "tax", "feeGroups"], restaurantPatch, restaurantBefore, restaurantUnset, rChanges);
    if (restaurantPatch.tax && existing.tax) restaurantBefore.tax = existing.tax;
    if (restaurantPatch.feeGroups && existing.feeGroups) restaurantBefore.feeGroups = existing.feeGroups;
    if (restaurantPatch.feeRule && existing.feeRule) restaurantBefore.feeRule = existing.feeRule;
    nextRestaurant = { ...existing, ...(restaurantPatch as Partial<Restaurant>) };
  } else {
    const category = src.category ?? mostCommon(data.products.map((p) => p.category)) ?? "Snack";
    if (!src.category) rWarnings.push(`Kategori resto kosong, pakai "${category}".`);
    if (!src.fee) rWarnings.push(`Biaya jasa resto kosong, pakai default Rp${DEFAULT_FEE_RULE.amount.toLocaleString("id-ID")}/${DEFAULT_FEE_RULE.unit}.`);
    const slug = uniqueSlug(src.slug ?? slugify(src.name), ctx.restaurants);
    if (src.slug && slug !== src.slug) rWarnings.push(`Slug "${src.slug}" sudah dipakai, jadi "${slug}".`);
    restaurantDoc = {
      id: restaurantId,
      slug,
      name: src.name,
      description: src.description ?? "",
      coverImage: "",
      logo: "",
      coverCrop: null,
      logoCrop: null,
      tone: TONES[hashIndex(src.name, TONES.length)],
      category,
      location: "Bandung",
      address: src.address ?? "",
      instagram: instagram ?? null,
      openingHours: (target.openingHours as OpeningHours | undefined) ?? null,
      isAvailable: true,
      menuCategories: [],
      featured: false,
      popular: false,
      viral: false,
      createdAt: today,
      infoVerified: false,
      position: nextPosition(ctx.restaurants),
      feeRule: (target.feeRule as FeeRule | undefined) ?? { ...DEFAULT_FEE_RULE },
      bundleFee: (target.bundleFee as number | null | undefined) ?? null,
      ...(target.tax ? { tax: target.tax as RestaurantTax } : {}),
      feeGroups: (target.feeGroups as FeeGroup[] | undefined) ?? [],
    };
    nextRestaurant = restaurantDoc;
    for (const f of ["name", "slug", "category", "instagram", "address", "description", "openingHours", "feeRule", "bundleFee", "tax", "feeGroups"]) {
      const v = (restaurantDoc as unknown as Doc)[f];
      if (v !== null && v !== "" && v !== undefined && !(Array.isArray(v) && v.length === 0)) rChanges.push({ field: f, label: LABEL[f] ?? f, before: null, after: v });
    }
  }

  const owned = ctx.products.filter((p) => p.restaurantId === restaurantId);
  const sections = [...nextRestaurant.menuCategories];
  const rows: ProductRow[] = [];
  const productWrites = new Map<string, { isNew: boolean; data: Doc; before: Doc; unset: string[] }>();
  const matched = new Set<string>();
  let position = nextPosition(ctx.products);

  data.products.forEach((p, index) => {
    const ex = matchProduct(p.name, owned);
    const warnings: string[] = [];
    if (p.needsReview) warnings.push("Ditandai perlu dicek (needsReview).");
    if (!p.category) warnings.push("Kategori kosong, pakai otomatis.");
    if (ex) matched.add(ex.id);
    const isDrink = p.isDrink ?? (p.category === "Minuman" ? true : ex ? !!ex.isDrink : false);
    let feeOverride = p.feeOverride ?? undefined;
    if (feeOverride && isDrink) {
      warnings.push(`Minuman pakai biaya jasa ${DRINK_FEE.amount.toLocaleString("id-ID")}/${DRINK_FEE.unit}, feeOverride diabaikan.`);
      feeOverride = undefined;
    }
    let modifiers: ModifierGroup[] | undefined;
    if (p.modifiers && p.modifiers.length) {
      const res = toModifierGroups(p.modifiers);
      if ("error" in res) warnings.push(`Varian gak bisa dipakai: ${res.error}`);
      else modifiers = res;
    } else if (p.modifiers && p.modifiers.length === 0 && ex?.modifiers?.length) warnings.push("Varian kosong di JSON, varian lama dipertahankan.");

    const chosenCategory = p.category ?? null;
    const groupId = groupIdByName(nextRestaurant.feeGroups, p.feeGroup);
    if (p.feeGroup && !groupId) warnings.push(`Grup biaya jasa "${p.feeGroup}" gak ada di resto ini, diabaikan.`);
    if (ex?.feeOverride && !feeOverride && groupId) warnings.push('Override biaya jasa lama menutupi grup biaya jasa. Pakai tombol "Pakai tarif grup" di admin Menu.');

    if (!ex) {
      const section = sectionFor(p, isDrink, chosenCategory, sections, nextRestaurant);
      if (!sections.includes(section)) sections.push(section);
      const doc: Product = {
        id: newId("m"),
        restaurantId,
        slug: `${slugify(p.name)}-${newId("").slice(-4)}`,
        name: p.name,
        description: p.description ?? "",
        image: "",
        imageCrop: null,
        price: p.price,
        jastipFee: 0,
        feeUnit: "pcs",
        feeOverride: feeOverride ?? null,
        ...(groupId ? { feeGroupId: groupId } : {}),
        isBundle: p.isBundle ?? false,
        isDrink,
        category: section,
        foodCategory: null,
        viral: false,
        stock: "in-stock",
        isAvailable: true,
        excludedBatchIds: [],
        popular: false,
        isDemo: false,
        unit: "",
        position: --position,
        modifiers: modifiers ?? [],
      };
      const auto = productBaseCategory(doc, nextRestaurant);
      if (chosenCategory && chosenCategory !== auto) doc.foodCategory = chosenCategory;
      const fee = resolveFee(doc, nextRestaurant);
      doc.jastipFee = fee.amount;
      doc.feeUnit = fee.unit;
      productWrites.set(doc.id, { isNew: true, data: doc as unknown as Doc, before: {}, unset: [] });
      const dupes = owned.filter((o) => similarNames(o.name, p.name)).map((o) => o.name);
      if (dupes.length) warnings.push(`Mungkin duplikat dengan: ${dupes.slice(0, 3).join(", ")}.`);
      rows.push({ index, status: "new", name: p.name, existingId: null, existingName: null, existingActive: null, priceBefore: null, price: p.price, category: chosenCategory ?? productBaseCategory(doc, nextRestaurant), changes: [], needsReview: !!p.needsReview, warnings });
      return;
    }

    const t: Doc = { name: p.name, price: p.price };
    if (p.section) {
      t.category = p.section;
      if (!sections.includes(p.section)) sections.push(p.section);
    }
    if (p.description) t.description = p.description;
    if (p.isDrink !== undefined && p.isDrink !== null) t.isDrink = p.isDrink;
    else if (isDrink && !ex.isDrink) t.isDrink = true;
    if (p.isBundle !== undefined && p.isBundle !== null) t.isBundle = p.isBundle;
    if (feeOverride) t.feeOverride = feeOverride;
    if (groupId) t.feeGroupId = groupId;
    if (modifiers) t.modifiers = modifiers;
    const draft = { ...ex, ...(t as Partial<Product>) };
    const currentCat = productBaseCategory(ex, existing ?? nextRestaurant);
    if (chosenCategory && chosenCategory !== currentCat) {
      const auto = productBaseCategory({ ...draft, foodCategory: null }, nextRestaurant);
      t.foodCategory = chosenCategory === auto ? null : chosenCategory;
    }
    const patch: Doc = {};
    const before: Doc = {};
    const unset: string[] = [];
    const changes: FieldChange[] = [];
    diff(t, ex as unknown as Doc, ["name", "price", "category", "description", "isDrink", "isBundle", "feeOverride", "feeGroupId", "modifiers"], patch, before, unset, changes);

    if ("foodCategory" in t && !same(t.foodCategory, ex.foodCategory)) {
      patch.foodCategory = t.foodCategory;
      if (ex.foodCategory === undefined) unset.push("foodCategory");
      else before.foodCategory = ex.foodCategory;
      changes.push({ field: "foodCategory", label: LABEL.foodCategory, before: currentCat, after: chosenCategory });
    }
    const merged = { ...ex, ...(patch as Partial<Product>) };
    const fee = resolveFee(merged, nextRestaurant);
    if (ex.jastipFee !== fee.amount || ex.feeUnit !== fee.unit) {
      patch.jastipFee = fee.amount;
      patch.feeUnit = fee.unit;
      if (ex.jastipFee === undefined) unset.push("jastipFee");
      else before.jastipFee = ex.jastipFee;
      if (ex.feeUnit === undefined) unset.push("feeUnit");
      else before.feeUnit = ex.feeUnit;
    }
    if (Object.keys(patch).length) productWrites.set(ex.id, { isNew: false, data: patch, before, unset });
    if (ex.price > 0 && Math.abs(p.price - ex.price) / ex.price > PRICE_JUMP) warnings.push(`Harga berubah lebih dari 50% (${ex.price.toLocaleString("id-ID")} → ${p.price.toLocaleString("id-ID")}).`);
    if (ex.isAvailable === false) warnings.push("Produk ini lagi nonaktif dan tetap nonaktif.");
    const status: ProductStatus = "price" in patch ? "price" : changes.length ? "other" : "same";
    rows.push({ index, status, name: p.name, existingId: ex.id, existingName: ex.name, existingActive: ex.isAvailable !== false, priceBefore: ex.price, price: p.price, category: chosenCategory ?? currentCat, changes, needsReview: !!p.needsReview, warnings });
  });

  if (existing) {
    if (!same(sections, existing.menuCategories)) {
      restaurantPatch.menuCategories = sections;
      restaurantBefore.menuCategories = existing.menuCategories ?? [];
      rChanges.push({ field: "menuCategories", label: LABEL.menuCategories, before: existing.menuCategories ?? [], after: sections });
    }
  } else if (restaurantDoc) restaurantDoc.menuCategories = sections;
  nextRestaurant = { ...nextRestaurant, menuCategories: sections };

  for (const p of owned) {
    if (matched.has(p.id)) continue;
    const fee = resolveFee(p, nextRestaurant);
    if (p.jastipFee === fee.amount && p.feeUnit === fee.unit) continue;
    const before: Doc = {};
    const unset: string[] = [];
    if (p.jastipFee === undefined) unset.push("jastipFee");
    else before.jastipFee = p.jastipFee;
    if (p.feeUnit === undefined) unset.push("feeUnit");
    else before.feeUnit = p.feeUnit;
    productWrites.set(p.id, { isNew: false, data: { jastipFee: fee.amount, feeUnit: fee.unit }, before, unset });
  }

  const missing = owned.filter((p) => !matched.has(p.id) && p.isAvailable !== false).map((p) => ({ id: p.id, name: p.name, price: p.price }));
  const counts: ImportCounts = {
    new: rows.filter((r) => r.status === "new").length,
    price: rows.filter((r) => r.status === "price").length,
    other: rows.filter((r) => r.status === "other").length,
    same: rows.filter((r) => r.status === "same").length,
    missing: missing.length,
    review: rows.filter((r) => r.needsReview).length,
  };
  const rStatus: RestaurantPlan["status"] = !existing ? "new" : rChanges.length ? "update" : "same";
  return {
    plan: { mode: data.mode, restaurant: { status: rStatus, id: existing?.id ?? null, name: existing?.name ?? src.name, matchedBy: match.by, changes: rChanges, warnings: rWarnings }, rows, missing, counts, error: null },
    restaurantDoc,
    restaurantPatch,
    restaurantBefore,
    restaurantUnset,
    productWrites,
    products: owned,
    nextRestaurant,
  };
}

let previewCounter = 0;

function previewId(prefix: string) {
  previewCounter += 1;
  return `${prefix}preview${previewCounter.toString(36).padStart(4, "0")}`;
}

export function previewImport(data: MenuImport, ctx: ImportContext): ImportPlan {
  return compute(data, ctx, previewId, "").plan;
}

export function defaultDeactivate(plan: ImportPlan) {
  return plan.mode === "replace" ? plan.missing.map((m) => m.id) : [];
}

export function buildImportWrites(data: MenuImport, ctx: ImportContext, decisions: ImportDecisions, deps: { newId: (prefix: string) => string; today: string }): { writes: ImportWrites; plan: ImportPlan } | { error: string } {
  const c = compute(data, ctx, deps.newId, deps.today);
  if (c.plan.error) return { error: c.plan.error };
  const restaurantId = c.restaurantDoc?.id ?? c.plan.restaurant.id!;
  const products: DocWrite[] = [];
  const missingIds = new Set(c.plan.missing.map((m) => m.id));
  const deactivate = new Set(decisions.deactivateIds.filter((id) => missingIds.has(id)));
  for (const [id, w] of c.productWrites) {
    const write: DocWrite = { id, ...w, data: { ...w.data }, before: { ...w.before }, unset: [...w.unset] };
    if (deactivate.has(id)) {
      write.data.isAvailable = false;
      write.before.isAvailable = true;
      deactivate.delete(id);
    }
    products.push(write);
  }
  for (const id of deactivate) products.push({ id, isNew: false, data: { isAvailable: false }, before: { isAvailable: true }, unset: [] });

  let restaurant: DocWrite | null = null;
  if (c.restaurantDoc) restaurant = { id: restaurantId, isNew: true, data: c.restaurantDoc as unknown as Doc, before: {}, unset: [] };
  else if (Object.keys(c.restaurantPatch).length) restaurant = { id: restaurantId, isNew: false, data: c.restaurantPatch, before: c.restaurantBefore, unset: c.restaurantUnset };

  const batchIds = c.restaurantDoc && decisions.addToBatches ? ctx.batches.filter((b) => b.status === "open" && Array.isArray(b.restaurantIds) && !b.restaurantIds.includes(restaurantId)).map((b) => b.id) : [];
  const rows = c.plan.rows;
  const jsonIds = new Set(rows.map((r) => r.existingId).filter(Boolean));
  const summary: ImportSummary = {
    created: rows.filter((r) => r.status === "new").length,
    updated: rows.filter((r) => r.status === "price" || r.status === "other").length,
    deactivated: products.filter((p) => p.data.isAvailable === false).length,
    feeUpdated: products.filter((p) => !p.isNew && !jsonIds.has(p.id) && "jastipFee" in p.data).length,
    unchanged: rows.filter((r) => r.status === "same").length,
  };
  return {
    writes: { restaurant, restaurantId, restaurantName: c.plan.restaurant.name, restaurantIsNew: !!c.restaurantDoc, products, batchIds, summary },
    plan: c.plan,
  };
}

export function snapshotOf(writes: ImportWrites): ImportSnapshot {
  return {
    restaurant: { id: writes.restaurantId, isNew: writes.restaurantIsNew, before: writes.restaurant?.before ?? {}, unset: writes.restaurant?.unset ?? [] },
    products: writes.products.map((p) => ({ id: p.id, isNew: p.isNew, before: p.before, unset: p.unset })),
    batchIds: writes.batchIds,
  };
}

export type UndoWrites = {
  restaurant: { id: string; set: Doc; unset: string[] } | null;
  products: { id: string; set: Doc; unset: string[] }[];
  batchIds: string[];
  restaurantId: string;
};

export function buildUndo(snapshot: ImportSnapshot): UndoWrites {
  const r = snapshot.restaurant;
  const restaurant = r.isNew ? { id: r.id, set: { isAvailable: false }, unset: [] } : Object.keys(r.before).length || r.unset.length ? { id: r.id, set: { ...r.before }, unset: [...r.unset] } : null;
  const products = snapshot.products.map((p) => (p.isNew ? { id: p.id, set: { isAvailable: false }, unset: [] } : { id: p.id, set: { ...p.before }, unset: [...p.unset] })).filter((p) => Object.keys(p.set).length || p.unset.length);
  return { restaurant, products, batchIds: r.isNew ? [...snapshot.batchIds] : [], restaurantId: r.id };
}

export const IMPORT_ACTION = "menu-import";
export const UNDO_ACTION = "menu-import-undo";

export type ImportLogEntry = { id: string; action?: unknown; restaurantId?: unknown; atMs?: unknown; undone?: unknown };

export function latestImport<L extends ImportLogEntry>(logs: L[], restaurantId: string): L | null {
  const list = logs.filter((l) => l.action === IMPORT_ACTION && l.restaurantId === restaurantId);
  list.sort((a, b) => (Number(b.atMs) || 0) - (Number(a.atMs) || 0));
  return list[0] ?? null;
}

export function summaryText(s: Pick<ImportSummary, "created" | "updated" | "deactivated">) {
  return `${s.created} baru, ${s.updated} diperbarui, ${s.deactivated} dinonaktifkan`;
}
