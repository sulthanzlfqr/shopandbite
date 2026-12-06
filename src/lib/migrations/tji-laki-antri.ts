import type { ModifierGroup, ModifierOption, QueueMenuItem } from "../types";

export const TJI_LAKI_NAME = /tji\s*laki\s*9/i;
export const BOLU_POTONG_PRICE = 25000;
const BOLU = /^bolu\s*potong/i;
const PD = /\s*\(\s*(p\s*\/\s*d|hot\s*\/\s*ice|panas\s*\/\s*dingin)\s*\)\s*/i;

export const DEFAULT_BUTTER_OPTIONS: ModifierOption[] = [
  { id: "cinnamon", name: "Cinnamon", price: 0 },
  { id: "vanilla", name: "Vanilla", price: 0 },
  { id: "strawberry", name: "Strawberry", price: 0 },
];

export const DRINK_GROUPS: ModifierGroup[] = [
  { id: "suhu", name: "Suhu", required: true, multi: false, options: [{ id: "panas", name: "Panas", price: 0 }, { id: "dingin", name: "Dingin", price: 0 }], showWhen: null },
  { id: "es", name: "Es", required: true, multi: false, options: [{ id: "normal", name: "Normal", price: 0 }, { id: "less-ice", name: "Less ice", price: 0 }], showWhen: { groupId: "suhu", optionId: "dingin" } },
];

type R = { id: string; name: string };
type P = { id: string; restaurantId: string; name: string; price: number; position?: number; modifiers?: unknown };
type Place = { id: string; restaurantId?: string | null };

export type TjiLakiPlan = {
  restaurant: R | null;
  productUpdates: { id: string; name: string; modifiers: ModifierGroup[] }[];
  skipped: { id: string; name: string; reason: string }[];
  bolu: { fromProducts: string[]; item: QueueMenuItem };
  menu: QueueMenuItem[];
  place: { action: "create" | "update"; id?: string; data: Record<string, unknown> } | null;
};

const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40);

export function isHotIce(name: string) {
  return PD.test(name);
}

export function boluItem(variants: P[]): QueueMenuItem {
  if (!variants.length) return { id: "bolu-potong", name: "Bolu Potong", price: BOLU_POTONG_PRICE, modifiers: [{ id: "varian-butter", name: "Varian butter", required: true, multi: false, options: DEFAULT_BUTTER_OPTIONS, showWhen: null }] };
  const base = Math.min(...variants.map((v) => v.price));
  const options = variants.map((v) => {
    const label = v.name.replace(BOLU, "").replace(/^\s*butter\s*/i, "").trim() || v.name;
    return { id: slug(label) || v.id, name: label, price: v.price - base };
  });
  return { id: "bolu-potong", name: "Bolu Potong", price: base, modifiers: [{ id: "varian-butter", name: "Varian butter", required: true, multi: false, options, showWhen: null }] };
}

export function planTjiLakiAntri(restaurants: R[], products: P[], places: Place[]): TjiLakiPlan {
  const restaurant = restaurants.find((r) => TJI_LAKI_NAME.test(r.name)) ?? null;
  const empty = { productUpdates: [], skipped: [], bolu: { fromProducts: [], item: boluItem([]) }, menu: [], place: null };
  if (!restaurant) return { restaurant: null, ...empty };
  const own = products.filter((p) => p.restaurantId === restaurant.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name));
  const variants = own.filter((p) => BOLU.test(p.name));
  const bolu = boluItem(variants);
  const productUpdates: TjiLakiPlan["productUpdates"] = [];
  const skipped: TjiLakiPlan["skipped"] = [];
  const menu: QueueMenuItem[] = [];
  let boluPlaced = false;
  for (const p of own) {
    if (BOLU.test(p.name)) {
      if (!boluPlaced) menu.push(bolu);
      boluPlaced = true;
      continue;
    }
    if (isHotIce(p.name)) {
      const has = Array.isArray(p.modifiers) && p.modifiers.length > 0;
      if (has) skipped.push({ id: p.id, name: p.name, reason: "udah punya varian, gak ditimpa" });
      else productUpdates.push({ id: p.id, name: p.name, modifiers: DRINK_GROUPS });
      menu.push({ id: p.id, name: p.name.replace(PD, " ").trim(), price: p.price, modifiers: DRINK_GROUPS });
      continue;
    }
    menu.push({ id: p.id, name: p.name, price: p.price });
  }
  if (!boluPlaced) menu.unshift(bolu);
  const data = {
    name: restaurant.name,
    restaurantId: restaurant.id,
    active: true,
    maxPeople: 20,
    customerNote: "Jasa antri dine in Tji Laki 9. Datang sesuai jam yang kamu pilih ya, antrian bisa hangus kalau kamu belum ada saat dipanggil.",
    preOrder: { enabled: true, required: false },
    useRestaurantMenu: false,
    menu,
  };
  const existing = places.find((pl) => pl.restaurantId === restaurant.id);
  return { restaurant, productUpdates, skipped, bolu: { fromProducts: variants.map((v) => v.id), item: bolu }, menu, place: existing ? { action: "update", id: existing.id, data: { preOrder: data.preOrder, useRestaurantMenu: false, menu } } : { action: "create", data } };
}
