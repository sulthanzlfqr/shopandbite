import { z } from "zod";
import { FEE_UNITS, MAX_FEE_GROUPS, MAX_FEE_TIERS } from "../fees";
import { MAX_TAX_RATE } from "../tax";
import { FOOD_CATEGORIES } from "../food-categories";
import { MAX_MODIFIER_GROUPS, MAX_MODIFIER_OPTIONS } from "../modifiers";
import { DAY_KEYS } from "../opening-hours";
import type { FeeUnit, FoodCategory } from "../types";

export const MENU_IMPORT_VERSION = 1;
export const MAX_IMPORT_PRODUCTS = 300;

export const IMPORT_CATEGORIES = FOOD_CATEGORIES.map((c) => c.name) as [FoodCategory, ...FoodCategory[]];

const HOURS = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const money = z.number().int().min(0).max(100_000_000);
const text = (max: number) => z.string().trim().max(max);
const feeUnit = z.enum(FEE_UNITS as [FeeUnit, ...FeeUnit[]]);

const dayHours = z.string().refine((v) => v === "tutup" || (HOURS.test(v) && v.slice(6) > v.slice(0, 5)), { message: 'harus "HH:MM-HH:MM" (jam tutup setelah jam buka) atau "tutup"' });

const openingHoursSchema = z.object(Object.fromEntries(DAY_KEYS.map((k) => [k, dayHours])) as Record<(typeof DAY_KEYS)[number], typeof dayHours>);

const restaurantFeeSchema = z.object({
  amount: money,
  unit: feeUnit,
  minQty: z.number().int().min(1).max(1000).nullish(),
  boxMultiple: z.number().int().min(1).max(1000).nullish(),
  bundleAmount: money.nullish(),
});

const productFeeSchema = z.object({ amount: money, unit: feeUnit });

const taxSchema = z.object({
  pricesIncludeTax: z.boolean(),
  rate: z.number().min(0).max(MAX_TAX_RATE).nullish(),
});

const feeTierSchema = z.object({ minQty: z.number().int().min(1).max(1000), amount: money });

const feeGroupSchema = z.object({
  name: text(40).min(1),
  unit: feeUnit,
  tiers: z.array(feeTierSchema).min(1).max(MAX_FEE_TIERS),
});

const optionSchema = z.object({
  name: text(40).min(1),
  price: z.number().int().min(0).max(1_000_000).nullish(),
});

const modifierSchema = z.object({
  name: text(40).min(1),
  required: z.boolean().nullish(),
  multiple: z.boolean().nullish(),
  showIf: z.record(z.string(), z.string()).nullish(),
  options: z.array(optionSchema).min(1).max(MAX_MODIFIER_OPTIONS),
});

const productSchema = z.object({
  name: text(80).min(1),
  price: z.number().int().positive().max(100_000_000),
  category: z.enum(IMPORT_CATEGORIES).nullish(),
  section: text(40).nullish(),
  description: text(500).nullish(),
  isDrink: z.boolean().nullish(),
  isBundle: z.boolean().nullish(),
  feeOverride: productFeeSchema.nullish(),
  feeGroup: text(40).nullish(),
  modifiers: z.array(modifierSchema).max(MAX_MODIFIER_GROUPS).nullish(),
  needsReview: z.boolean().nullish(),
});

const restaurantSchema = z.object({
  name: text(80).min(1),
  slug: z.string().trim().max(80).regex(SLUG, { message: "cuma huruf kecil, angka, dan tanda minus (contoh: tji-laki-9)" }).nullish(),
  instagram: text(80).nullish(),
  category: z.enum(IMPORT_CATEGORIES).nullish(),
  address: text(200).nullish(),
  description: text(500).nullish(),
  openingHours: openingHoursSchema.nullish(),
  fee: restaurantFeeSchema.nullish(),
  tax: taxSchema.nullish(),
  feeGroups: z.array(feeGroupSchema).max(MAX_FEE_GROUPS).nullish(),
});

export const menuImportSchema = z.object({
  schemaVersion: z.literal(MENU_IMPORT_VERSION),
  mode: z.enum(["merge", "replace"]),
  restaurant: restaurantSchema,
  products: z.array(productSchema).min(1).max(MAX_IMPORT_PRODUCTS),
});

export type MenuImport = z.infer<typeof menuImportSchema>;
export type MenuImportProduct = MenuImport["products"][number];
export type MenuImportModifier = NonNullable<MenuImportProduct["modifiers"]>[number];
export type ImportIssue = { path: string; message: string };
export type ParseResult = { ok: true; data: MenuImport; warnings: ImportIssue[] } | { ok: false; errors: ImportIssue[]; warnings: ImportIssue[] };

const KNOWN = {
  root: ["schemaVersion", "mode", "restaurant", "products"],
  restaurant: ["name", "slug", "instagram", "category", "address", "description", "openingHours", "fee", "tax", "feeGroups"],
  fee: ["amount", "unit", "minQty", "boxMultiple", "bundleAmount"],
  tax: ["pricesIncludeTax", "rate"],
  feeGroup: ["name", "unit", "tiers"],
  feeTier: ["minQty", "amount"],
  hours: [...DAY_KEYS],
  product: ["name", "price", "category", "section", "description", "isDrink", "isBundle", "feeOverride", "feeGroup", "modifiers", "needsReview"],
  productFee: ["amount", "unit"],
  modifier: ["name", "required", "multiple", "showIf", "options"],
  option: ["name", "price"],
};

export function normalizeName(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " dan ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function stripCodeFence(input: string) {
  let s = input.replace(/^﻿/, "").trim();
  const fenced = s.match(/^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?\s*```$/);
  if (fenced) s = fenced[1].trim();
  else if (!s.startsWith("{")) {
    const inner = s.match(/```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n\s*```/);
    if (inner) s = inner[1].trim();
    else {
      const start = s.indexOf("{");
      const end = s.lastIndexOf("}");
      if (start >= 0 && end > start) s = s.slice(start, end + 1);
    }
  }
  return s;
}

export function parsePrice(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const s = raw.toLowerCase().replace(/rp\.?/g, "").replace(/idr/g, "").replace(/\s+/g, "").replace(/,-$|\.-$|-$/, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:[.,]\d+)*)(k|rb|ribu|jt|juta)?$/);
  if (!m) return null;
  const [, digits, suffix] = m;
  if (suffix) {
    const mult = suffix === "jt" || suffix === "juta" ? 1_000_000 : 1000;
    const groups = digits.split(/[.,]/);
    const decimal = groups.length === 2 && groups[1].length !== 3 ? Number(`${groups[0]}.${groups[1]}`) : Number(groups.join(""));
    return Number.isFinite(decimal) ? Math.round(decimal * mult) : null;
  }
  const groups = digits.split(/[.,]/);
  if (groups.length > 1 && groups.slice(1).every((g) => g.length === 3)) return Number(groups.join(""));
  if (groups.length === 1) return Number(digits);
  return null;
}

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeHours(value: unknown) {
  if (typeof value !== "string") return value;
  const s = value.trim().toLowerCase();
  if (["tutup", "closed", "libur", "close", "off"].includes(s)) return "tutup";
  const m = s.replace(/\s+/g, "").replace(/[–—]|s\/d|sampai/g, "-").match(/^(\d{1,2})[.:](\d{2})-(\d{1,2})[.:](\d{2})$/);
  if (!m) return value.trim();
  return `${m[1].padStart(2, "0")}:${m[2]}-${m[3].padStart(2, "0")}:${m[4]}`;
}

function matchCategory(value: unknown) {
  if (typeof value !== "string") return value;
  const n = normalizeName(value);
  const found = IMPORT_CATEGORIES.find((c) => normalizeName(c) === n);
  return found ?? value;
}

function prepare(raw: Obj, warnings: ImportIssue[]) {
  const data = JSON.parse(JSON.stringify(raw)) as Obj;
  const unknown = (obj: unknown, known: string[], path: string) => {
    if (!isObj(obj)) return;
    for (const key of Object.keys(obj)) {
      if (!known.includes(key)) {
        warnings.push({ path: path ? `${path}.${key}` : key, message: "gak dikenal, diabaikan" });
        delete obj[key];
      }
    }
  };
  const price = (obj: unknown, key: string, path: string) => {
    if (!isObj(obj) || typeof obj[key] !== "string") return;
    const value = parsePrice(obj[key]);
    if (value === null) return;
    warnings.push({ path: `${path}.${key}`, message: `"${obj[key]}" dibaca jadi ${value}` });
    obj[key] = value;
  };
  const category = (obj: unknown, path: string) => {
    if (!isObj(obj) || !("category" in obj)) return;
    if (typeof obj.category === "string" && !obj.category.trim()) obj.category = null;
    const before = obj.category;
    obj.category = matchCategory(before);
    if (typeof before === "string" && obj.category !== before && IMPORT_CATEGORIES.includes(obj.category as FoodCategory)) warnings.push({ path: `${path}.category`, message: `"${before}" dibaca jadi "${obj.category}"` });
  };

  unknown(data, KNOWN.root, "");
  if (typeof data.schemaVersion === "string" && data.schemaVersion.trim() === String(MENU_IMPORT_VERSION)) data.schemaVersion = MENU_IMPORT_VERSION;
  if (data.mode === undefined || data.mode === null) {
    data.mode = "merge";
    warnings.push({ path: "mode", message: 'gak diisi, dianggap "merge"' });
  } else if (typeof data.mode === "string") data.mode = data.mode.trim().toLowerCase();

  const r = data.restaurant;
  if (isObj(r)) {
    unknown(r, KNOWN.restaurant, "restaurant");
    category(r, "restaurant");
    if (typeof r.slug === "string" && !r.slug.trim()) r.slug = null;
    if (isObj(r.fee)) {
      unknown(r.fee, KNOWN.fee, "restaurant.fee");
      price(r.fee, "amount", "restaurant.fee");
      price(r.fee, "bundleAmount", "restaurant.fee");
      if (typeof r.fee.unit === "string") r.fee.unit = r.fee.unit.trim().toLowerCase();
    }
    if (isObj(r.tax)) {
      unknown(r.tax, KNOWN.tax, "restaurant.tax");
      if (typeof r.tax.rate === "number" && r.tax.rate > 1 && r.tax.rate <= MAX_TAX_RATE * 100) {
        warnings.push({ path: "restaurant.tax.rate", message: `${r.tax.rate} dibaca jadi ${r.tax.rate / 100} (${r.tax.rate}%)` });
        r.tax.rate = r.tax.rate / 100;
      }
    }
    if (Array.isArray(r.feeGroups)) {
      r.feeGroups.forEach((g, i) => {
        const gPath = `restaurant.feeGroups[${i}]`;
        if (!isObj(g)) return;
        unknown(g, KNOWN.feeGroup, gPath);
        if (typeof g.unit === "string") g.unit = g.unit.trim().toLowerCase();
        if (Array.isArray(g.tiers)) g.tiers.forEach((t, j) => {
          unknown(t, KNOWN.feeTier, `${gPath}.tiers[${j}]`);
          price(t, "amount", `${gPath}.tiers[${j}]`);
        });
      });
    }
    if (isObj(r.openingHours)) {
      unknown(r.openingHours, KNOWN.hours, "restaurant.openingHours");
      for (const key of DAY_KEYS) if (key in r.openingHours) r.openingHours[key] = normalizeHours(r.openingHours[key]);
    }
  }

  if (Array.isArray(data.products)) {
    data.products.forEach((p, i) => {
      const path = `products[${i}]`;
      if (!isObj(p)) return;
      unknown(p, KNOWN.product, path);
      price(p, "price", path);
      category(p, path);
      if (typeof p.feeGroup === "string" && !p.feeGroup.trim()) p.feeGroup = null;

      if (isObj(p.feeOverride)) {
        unknown(p.feeOverride, KNOWN.productFee, `${path}.feeOverride`);
        price(p.feeOverride, "amount", `${path}.feeOverride`);
        if (typeof p.feeOverride.unit === "string") p.feeOverride.unit = p.feeOverride.unit.trim().toLowerCase();
      }
      if (Array.isArray(p.modifiers)) {
        p.modifiers.forEach((m, j) => {
          const mPath = `${path}.modifiers[${j}]`;
          unknown(m, KNOWN.modifier, mPath);
          if (isObj(m) && Array.isArray(m.options)) m.options.forEach((o, k) => {
            unknown(o, KNOWN.option, `${mPath}.options[${k}]`);
            price(o, "price", `${mPath}.options[${k}]`);
          });
        });
      }
    });
  }
  return data;
}

export function formatPath(path: readonly PropertyKey[]) {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else out += out ? `.${String(part)}` : String(part);
  }
  return out || "(root)";
}

function valueAt(data: unknown, path: readonly PropertyKey[]) {
  let cur: unknown = data;
  for (const part of path) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[part as string];
  }
  return cur;
}

const TYPE_LABEL: Record<string, string> = {
  number: "harus angka",
  int: "harus bilangan bulat",
  string: "harus teks",
  boolean: "harus true atau false",
  array: "harus daftar [ ... ]",
  object: "harus objek { ... }",
  record: "harus objek { ... }",
};

function issueMessage(issue: z.core.$ZodIssue, data: unknown) {
  const value = valueAt(data, issue.path);
  switch (issue.code) {
    case "invalid_type":
      if (value === undefined) return "wajib diisi";
      if (value === null) return "gak boleh null";
      return TYPE_LABEL[issue.expected] ?? `tipe salah (harus ${issue.expected})`;
    case "too_small": {
      const min = Number(issue.minimum);
      if (issue.origin === "number") return min === 0 && !issue.inclusive ? "harus lebih dari 0" : `minimal ${min}`;
      if (issue.origin === "string") return min <= 1 ? "gak boleh kosong" : `minimal ${min} karakter`;
      if (issue.origin === "array") return `minimal ${min} item`;
      return `terlalu kecil (minimal ${min})`;
    }
    case "too_big": {
      const max = Number(issue.maximum);
      if (issue.origin === "string") return `maksimal ${max} karakter`;
      if (issue.origin === "array") return `maksimal ${max} item`;
      return `maksimal ${max}`;
    }
    case "invalid_value":
      if (issue.values.length === 1) return `harus ${JSON.stringify(issue.values[0])}`;
      return `harus salah satu dari: ${issue.values.map((v) => JSON.stringify(v)).join(", ")}`;
    default:
      return issue.message;
  }
}

function crossCheck(data: MenuImport) {
  const errors: ImportIssue[] = [];
  const groupNames = new Map<string, number>();
  (data.restaurant.feeGroups ?? []).forEach((g, i) => {
    const key = normalizeName(g.name);
    const path = `restaurant.feeGroups[${i}]`;
    if (groupNames.has(key)) errors.push({ path: `${path}.name`, message: `dobel dengan feeGroups[${groupNames.get(key)}]` });
    else groupNames.set(key, i);
    if (g.tiers[0]?.minQty !== 1) errors.push({ path: `${path}.tiers[0].minQty`, message: "tingkatan pertama harus 1" });
    for (let j = 1; j < g.tiers.length; j++) {
      if (g.tiers[j].minQty <= g.tiers[j - 1].minQty) errors.push({ path: `${path}.tiers[${j}].minQty`, message: "harus unik dan lebih besar dari tingkatan sebelumnya" });
    }
  });
  if (data.restaurant.feeGroups) {
    data.products.forEach((p, i) => {
      if (p.feeGroup && !groupNames.has(normalizeName(p.feeGroup))) errors.push({ path: `products[${i}].feeGroup`, message: `grup "${p.feeGroup}" gak ada di restaurant.feeGroups` });
    });
  }

  const seen = new Map<string, number>();
  data.products.forEach((p, i) => {
    const key = normalizeName(p.name);
    if (!key) errors.push({ path: `products[${i}].name`, message: "harus ada huruf atau angka" });
    const prev = seen.get(key);
    if (prev !== undefined) errors.push({ path: `products[${i}].name`, message: `sama dengan products[${prev}] ("${data.products[prev].name}")` });
    else seen.set(key, i);
    const mods = p.modifiers ?? [];
    const names = new Map<string, number>();
    mods.forEach((m, j) => {
      const mPath = `products[${i}].modifiers[${j}]`;
      const mKey = normalizeName(m.name);
      if (names.has(mKey)) errors.push({ path: `${mPath}.name`, message: `dobel dengan modifiers[${names.get(mKey)}]` });
      else names.set(mKey, j);
      const opts = new Set<string>();
      m.options.forEach((o, k) => {
        const oKey = normalizeName(o.name);
        if (opts.has(oKey)) errors.push({ path: `${mPath}.options[${k}].name`, message: "dobel di modifier ini" });
        opts.add(oKey);
      });
    });
    mods.forEach((m, j) => {
      const entries = Object.entries(m.showIf ?? {});
      if (entries.length > 1) errors.push({ path: `products[${i}].modifiers[${j}].showIf`, message: "cuma boleh satu syarat" });
      for (const [groupName, optionName] of entries.slice(0, 1)) {
        const path = `products[${i}].modifiers[${j}].showIf`;
        const parent = mods.find((x) => normalizeName(x.name) === normalizeName(groupName));
        if (!parent) errors.push({ path, message: `modifier "${groupName}" gak ada di produk ini` });
        else if (parent === m) errors.push({ path, message: "gak boleh merujuk dirinya sendiri" });
        else if (!parent.options.some((o) => normalizeName(o.name) === normalizeName(optionName))) errors.push({ path, message: `opsi "${optionName}" gak ada di modifier "${parent.name}"` });
      }
    });
  });
  return errors;
}

export function issueText(issue: ImportIssue) {
  return `${issue.path} ${issue.message}`;
}

export function parseMenuImport(input: unknown): ParseResult {
  const warnings: ImportIssue[] = [];
  let raw: unknown = input;
  if (typeof input === "string") {
    const cleaned = stripCodeFence(input);
    if (!cleaned) return { ok: false, errors: [{ path: "(root)", message: "kosong. Tempel JSON dulu." }], warnings };
    if (cleaned !== input.trim()) warnings.push({ path: "(root)", message: "pembungkus ```json atau teks tambahan dibuang" });
    try {
      raw = JSON.parse(cleaned);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "";
      return { ok: false, errors: [{ path: "(root)", message: `bukan JSON yang valid${detail ? ` (${detail})` : ""}` }], warnings };
    }
  }
  if (!isObj(raw)) return { ok: false, errors: [{ path: "(root)", message: "harus objek { ... }" }], warnings };
  const prepared = prepare(raw, warnings);
  const result = menuImportSchema.safeParse(prepared);
  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({ path: formatPath(issue.path), message: issueMessage(issue, prepared) }));
    return { ok: false, errors, warnings };
  }
  const errors = crossCheck(result.data);
  if (errors.length) return { ok: false, errors, warnings };
  return { ok: true, data: result.data, warnings };
}
