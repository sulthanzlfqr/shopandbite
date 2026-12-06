import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type WriteBatch } from "firebase-admin/firestore";
import { DEFAULT_BANK_ACCOUNTS } from "../src/lib/config";
import { resolveFee } from "../src/lib/fees";
import { PRODUCTS, RESTAURANTS } from "../src/lib/menu-data";
import type { Batch, FeeRule, Product, Restaurant } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");

type MenuSpec = { name: string; price: number; aliases?: string[] };

type Spec = {
  seedId: string;
  aliases: string[];
  feeRule: FeeRule;
  bundleFee?: number;
  instagram: string;
  address?: string;
  bundles?: string[];
  menu?: { prefix: string; items: MenuSpec[] };
};

const SPECS: Spec[] = [
  {
    seedId: "r-roti-macan",
    aliases: ["roti macan"],
    feeRule: { amount: 10000, unit: "pcs" },
    bundleFee: 35000,
    instagram: "rotimacan",
    bundles: ["all in cake", "all in cage", "lady's fave", "lab's fave", "cranberry boom", "cranberry roar", "choco quake", "flaky trio", "salt bread hunter (4)", "salt bread hunter (6)"],
  },
  { seedId: "r-roti-merak", aliases: ["roti merak", "toko roti merak"], feeRule: { amount: 15000, unit: "pcs", minQty: 3 }, instagram: "rotimerak" },
  { seedId: "r-puln", aliases: ["puln"], feeRule: { amount: 35000, unit: "box" }, instagram: "puln__" },
  { seedId: "r-tji-laki-9", aliases: ["tji laki 9", "tjilaki 9"], feeRule: { amount: 20000, unit: "box" }, instagram: "tjilaki9" },
  { seedId: "r-sepotong-warisan", aliases: ["sepotong warisan", "bolu warisan"], feeRule: { amount: 20000, unit: "box" }, instagram: "sepotongwarisan" },
  { seedId: "r-subur-jaya", aliases: ["donat subur jaya", "subur jaya"], feeRule: { amount: 10000, unit: "pcs", boxMultiple: 6 }, instagram: "donatsuburjaya" },
  { seedId: "r-bolen-tjihapit", aliases: ["bolen tjihapit"], feeRule: { amount: 20000, unit: "box" }, instagram: "bolentjihapit" },
  { seedId: "r-brownies-tjihapit", aliases: ["brownies tjihapit"], feeRule: { amount: 20000, unit: "box" }, instagram: "brownies.tjihapitt" },
  { seedId: "r-batagor-kahuripan", aliases: ["batagor kahuripan"], feeRule: { amount: 20000, unit: "porsi" }, instagram: "batagorkahuripan" },
  { seedId: "r-tahu-priangan", aliases: ["tahu priangan"], feeRule: { amount: 10000, unit: "pcs" }, instagram: "tahupriangan" },
  { seedId: "r-bolu-bakar-tunggal", aliases: ["bolu bakar tunggal"], feeRule: { amount: 20000, unit: "box" }, instagram: "bolubakartunggal_" },
  {
    seedId: "r-rochi",
    aliases: ["rochi"],
    feeRule: { amount: 10000, unit: "roti" },
    instagram: "rochibandung",
    address: "Jl. RE Martadinata No. 61, Bandung",
    menu: {
      prefix: "Rochi",
      items: [
        { name: "Peanut", price: 15000 },
        { name: "Red Bean", price: 15000 },
        { name: "Spicy Mayo Nugget Kanzler", price: 23000 },
        { name: "Callebaut Chocolate", price: 23000 },
        { name: "Cranberry Creamcheese", price: 22000 },
        { name: "Savory Beef", price: 21000 },
      ],
    },
  },
  {
    seedId: "r-salt",
    aliases: ["salt", "salt saltbread"],
    feeRule: { amount: 10000, unit: "pcs" },
    instagram: "salt.saltbread",
    menu: {
      prefix: "Saltbread",
      items: [
        { name: "Plain", price: 12000 },
        { name: "Cinnamon", price: 16000 },
        { name: "Chocolate", price: 16000 },
        { name: "Cheese", price: 16000 },
        { name: "Strawberry Butter", price: 16000 },
        { name: "Coffee Butter", price: 16000 },
        { name: "Red Bean Butter", price: 18000 },
        { name: "Ham & Cheese", price: 18000 },
        { name: "Garlic Cream Cheese", price: 19000 },
        { name: "Floss Mayo", price: 19000 },
        { name: "Egg Potato Truffle", price: 21000, aliases: ["egg mayo truffle"] },
        { name: "Truffle Butter", price: 21000 },
        { name: "Strawberry Cream Cheese", price: 21000 },
        { name: "Cheesecake", price: 29000 },
        { name: "Pistachio Choco", price: 30000 },
      ],
    },
  },
];

const DRINK_CATEGORY = /minuman|kopi|teh|kombucha|susu kedele|drink|beverage/i;

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/&/g, "dan")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

function stable(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${k}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

const show = (v: unknown) => (v === undefined ? "(kosong)" : stable(v));

type Write = { kind: "set" | "update"; collection: string; id: string; data: Record<string, unknown>; label: string; changes: string[] };

function diff(before: Record<string, unknown>, after: Record<string, unknown>, remove: string[] = []) {
  const data: Record<string, unknown> = {};
  const changes: string[] = [];
  for (const [k, v] of Object.entries(after)) {
    if (stable(before[k]) !== stable(v)) {
      data[k] = v;
      changes.push(`${k}: ${show(before[k])} -> ${show(v)}`);
    }
  }
  for (const k of remove) {
    if (before[k] !== undefined) {
      data[k] = FieldValue.delete();
      changes.push(`${k}: ${show(before[k])} -> (dihapus)`);
    }
  }
  return { data, changes };
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function menuMatch(p: Product, prefix: string, item: MenuSpec) {
  const names = [item.name, ...(item.aliases ?? [])].map(norm);
  const own = norm(p.name);
  const stripped = own.startsWith(`${norm(prefix)} `) ? own.slice(prefix.length + 1) : own;
  return names.includes(stripped);
}

async function main() {
  const app = initializeApp({
    credential: cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
  const db = getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });

  const [rSnap, pSnap, bSnap, settingsSnap] = await Promise.all([
    db.collection("restaurants").get(),
    db.collection("products").get(),
    db.collection("batches").get(),
    db.collection("settings").doc("public").get(),
  ]);
  const restaurants = rSnap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
  const products = pSnap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  const batches = bSnap.docs.map((d) => ({ ...(d.data() as Batch), id: d.id }));
  const activeBatchIds = batches.filter((b) => b.status === "open" || b.status === "closed").map((b) => b.id);
  const productIds = new Set(products.map((p) => p.id));
  let restaurantPos = Math.max(0, ...restaurants.map((r) => r.position ?? 0));
  let productPos = Math.max(0, ...products.map((p) => p.position ?? 0));

  const writes: Write[] = [];
  const warnings: string[] = [];
  const nextRestaurants = new Map<string, Restaurant>();
  const productPatches = new Map<string, Record<string, unknown>>();
  const newProducts: Product[] = [];

  for (const spec of SPECS) {
    const seed = RESTAURANTS.find((r) => r.id === spec.seedId)!;
    const existing = restaurants.find((r) => r.id === spec.seedId) ?? restaurants.find((r) => spec.aliases.includes(norm(r.name)));
    const patch: Partial<Restaurant> = { feeRule: spec.feeRule, bundleFee: spec.bundleFee ?? null, instagram: spec.instagram, ...(spec.address ? { address: spec.address } : {}) };

    if (!existing) {
      const created: Restaurant = { ...seed, ...patch, position: ++restaurantPos };
      nextRestaurants.set(created.id, created);
      writes.push({ kind: "set", collection: "restaurants", id: created.id, data: created as unknown as Record<string, unknown>, label: `RESTO BARU ${created.name} (/${created.slug}, ${created.category}, tone ${created.tone})`, changes: [] });
      for (const s of PRODUCTS.filter((p) => p.restaurantId === seed.id)) newProducts.push({ ...s, restaurantId: created.id });
      continue;
    }

    const next = { ...existing, ...patch } as Restaurant;
    delete (next as { feeOverrides?: unknown }).feeOverrides;
    nextRestaurants.set(existing.id, next);
    const { data, changes } = diff(existing as unknown as Record<string, unknown>, patch as Record<string, unknown>, ["feeOverrides"]);
    if (changes.length) writes.push({ kind: "update", collection: "restaurants", id: existing.id, data, label: `resto ${existing.name}`, changes });

    const own = products.filter((p) => p.restaurantId === existing.id);
    if (spec.bundles) {
      for (const p of own) productPatches.set(p.id, { ...productPatches.get(p.id), isBundle: spec.bundles.includes(norm(p.name)) || norm(p.category) === "paket" });
    }
    if (spec.menu) {
      const seedMenu = PRODUCTS.filter((p) => p.restaurantId === seed.id);
      for (const item of spec.menu.items) {
        const fullName = `${spec.menu.prefix} ${item.name}`;
        const found = own.find((p) => menuMatch(p, spec.menu!.prefix, item));
        if (found) {
          if (norm(found.name) !== norm(fullName)) productPatches.set(found.id, { ...productPatches.get(found.id), name: fullName, slug: slug(fullName) });
          continue;
        }
        const template = seedMenu.find((s) => menuMatch(s, spec.menu!.prefix, item));
        newProducts.push({
          ...(template ?? seedMenu[0]),
          id: template?.id ?? `${seed.id.slice(2)}-${slug(item.name)}`,
          restaurantId: existing.id,
          name: fullName,
          slug: slug(fullName),
          price: item.price,
          description: template?.description ?? `${fullName} dari menu toko.`,
          popular: template?.popular,
          isBundle: false,
          isDrink: false,
          feeOverride: null,
          stock: "in-stock",
          isAvailable: true,
        });
      }
    }
  }

  for (const r of restaurants.filter((x) => !nextRestaurants.has(x.id))) {
    nextRestaurants.set(r.id, r);
    warnings.push(`Resto "${r.name}" (${r.id}) gak ada di daftar spesifikasi, feeRule-nya dibiarkan. Minumannya tetap diproses.`);
    if ((r as { feeOverrides?: unknown }).feeOverrides !== undefined) {
      writes.push({ kind: "update", collection: "restaurants", id: r.id, data: { feeOverrides: FieldValue.delete() }, label: `resto ${r.name}`, changes: ["feeOverrides: -> (dihapus)"] });
    }
  }

  for (const p of products) {
    const restaurant = nextRestaurants.get(p.restaurantId);
    const pending = productPatches.get(p.id) ?? {};
    const seedMatch = PRODUCTS.find((s) => s.id === p.id && s.restaurantId === p.restaurantId);
    const isDrink = p.isDrink === true || DRINK_CATEGORY.test(p.category ?? "") || !!seedMatch?.isDrink;
    const isBundle = typeof pending.isBundle === "boolean" ? pending.isBundle : !!p.isBundle;
    const feeOverride = p.feeOverride ?? null;
    const fee = resolveFee({ isBundle, isDrink, feeOverride, jastipFee: p.jastipFee, feeUnit: p.feeUnit }, restaurant);
    const after: Record<string, unknown> = { ...pending, isBundle, isDrink, feeOverride, jastipFee: fee.amount, feeUnit: fee.unit };
    if (isDrink && (!Array.isArray(p.batchIds) || p.batchIds.length === 0)) {
      if (activeBatchIds.length) after.batchIds = activeBatchIds;
      else warnings.push(`${p.name}: belum ada batch aktif, minuman ini belum bisa dimasukin batch.`);
    }
    const { data, changes } = diff(p as unknown as Record<string, unknown>, after);
    if (changes.length) writes.push({ kind: "update", collection: "products", id: p.id, data, label: `menu ${restaurant?.name ?? p.restaurantId} / ${p.name}`, changes });
  }

  for (const s of newProducts) {
    const restaurant = nextRestaurants.get(s.restaurantId);
    const id = productIds.has(s.id) ? `${s.id}-${Date.now().toString(36)}` : s.id;
    productIds.add(id);
    const fee = resolveFee(s, restaurant);
    const batchIds = activeBatchIds;
    const data = { ...s, id, jastipFee: fee.amount, feeUnit: fee.unit, batchIds, position: ++productPos };
    writes.push({ kind: "set", collection: "products", id, data: data as unknown as Record<string, unknown>, label: `MENU BARU ${restaurant?.name ?? s.restaurantId} / ${s.name}`, changes: [`harga ${s.price}, fee ${fee.amount}/${fee.unit}, batch ${batchIds.join(",") || "-"}`] });
  }

  const settings = (settingsSnap.data() ?? {}) as Record<string, unknown>;
  const settingsData: Record<string, unknown> = {};
  const settingsChanges: string[] = [];
  if (!Array.isArray(settings.bankAccounts)) {
    settingsData.bankAccounts = DEFAULT_BANK_ACCOUNTS;
    settingsChanges.push(`bankAccounts: (kosong) -> ${DEFAULT_BANK_ACCOUNTS.map((b) => `${b.name} ${b.accountNumber} a.n. ${b.accountName}`).join("; ")}`);
  } else {
    warnings.push("settings/public.bankAccounts udah ada, gak ditimpa. Edit lewat /admin/payments kalau perlu.");
  }
  if (settings.courierFee !== undefined) {
    settingsData.courierFee = FieldValue.delete();
    settingsChanges.push(`courierFee: ${show(settings.courierFee)} -> (dihapus)`);
  }
  if (settingsChanges.length) writes.push({ kind: "set", collection: "settings", id: "public", data: settingsData, label: "settings pembayaran", changes: settingsChanges });

  console.log(DRY_RUN ? "== DRY RUN: gak ada yang ditulis ==" : "== MIGRASI v1.3: menulis ke Firestore ==");
  console.log(`Batch aktif (open/closed): ${activeBatchIds.join(", ") || "-"}`);
  for (const w of writes) {
    console.log(`\n[${w.kind}] ${w.collection}/${w.id}  ${w.label}`);
    for (const c of w.changes) console.log(`    ${c}`);
  }
  for (const w of warnings) console.log(`\n! ${w}`);
  const count = (c: string, k: Write["kind"]) => writes.filter((w) => w.collection === c && w.kind === k).length;
  console.log(
    `\nRingkasan: resto diubah ${count("restaurants", "update")}, resto baru ${count("restaurants", "set")}, menu diubah ${count("products", "update")}, menu baru ${count("products", "set")}, settings ${count("settings", "set")}. Order gak disentuh.`,
  );

  if (DRY_RUN || writes.length === 0) return;

  let batch: WriteBatch = db.batch();
  let n = 0;
  for (const w of writes) {
    const ref = db.collection(w.collection).doc(w.id);
    if (w.kind === "set") batch.set(ref, w.data, { merge: true });
    else batch.update(ref, w.data);
    if (++n === 400) {
      await batch.commit();
      batch = db.batch();
      n = 0;
    }
  }
  if (n > 0) await batch.commit();
  console.log("Selesai.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
