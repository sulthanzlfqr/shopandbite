import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, type WriteBatch } from "firebase-admin/firestore";
import { resolveFee } from "../src/lib/fees";
import { PRODUCTS, RESTAURANTS } from "../src/lib/menu-data";
import type { Batch, Product, Restaurant } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");

type Spec = {
  seedId: string;
  aliases: string[];
  extra?: Partial<Restaurant>;
  bundles?: string[];
  drinksJoinBatch?: boolean;
  drinksExcluded?: boolean;
  addMissingMenu?: boolean;
};

const SPECS: Spec[] = [
  {
    seedId: "r-roti-macan",
    aliases: ["roti macan"],
    bundles: ["all in cake", "all in cage", "lady's fave", "lab's fave", "cranberry boom", "cranberry roar", "choco quake", "flaky trio", "salt bread hunter (4)", "salt bread hunter (6)"],
  },
  { seedId: "r-roti-merak", aliases: ["roti merak", "toko roti merak"], drinksExcluded: true },
  { seedId: "r-puln", aliases: ["puln"] },
  { seedId: "r-tji-laki-9", aliases: ["tji laki 9", "tjilaki 9"], drinksJoinBatch: true },
  { seedId: "r-sepotong-warisan", aliases: ["sepotong warisan", "bolu warisan"] },
  { seedId: "r-subur-jaya", aliases: ["donat subur jaya", "subur jaya"] },
  { seedId: "r-bolen-tjihapit", aliases: ["bolen tjihapit"] },
  { seedId: "r-brownies-tjihapit", aliases: ["brownies tjihapit"], drinksExcluded: true },
  { seedId: "r-batagor-kahuripan", aliases: ["batagor kahuripan"] },
  { seedId: "r-tahu-priangan", aliases: ["tahu priangan"], drinksExcluded: true },
  { seedId: "r-bolu-bakar-tunggal", aliases: ["bolu bakar tunggal"] },
  { seedId: "r-rochi", aliases: ["rochi"], extra: { address: "Jl. RE Martadinata No. 61, Bandung" }, addMissingMenu: true },
  { seedId: "r-salt", aliases: ["salt", "salt saltbread"], addMissingMenu: true },
];

const DRINK_CATEGORY = /minuman|kopi|teh susu|kombucha|susu kedele/i;

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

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

function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  const changes: string[] = [];
  for (const [k, v] of Object.entries(after)) {
    if (stable(before[k]) !== stable(v)) {
      data[k] = v;
      changes.push(`${k}: ${show(before[k])} -> ${show(v)}`);
    }
  }
  return { data, changes };
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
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

  const [rSnap, pSnap, bSnap] = await Promise.all([db.collection("restaurants").get(), db.collection("products").get(), db.collection("batches").get()]);
  const restaurants = rSnap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
  const products = pSnap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  const batches = bSnap.docs.map((d) => ({ ...(d.data() as Batch), id: d.id }));
  const openBatchIds = batches.filter((b) => b.status === "open").map((b) => b.id);
  const productIds = new Set(products.map((p) => p.id));
  let restaurantPos = Math.max(0, ...restaurants.map((r) => r.position ?? 0));
  let productPos = Math.max(0, ...products.map((p) => p.position ?? 0));

  const writes: Write[] = [];
  const warnings: string[] = [];
  const handled = new Set<string>();

  for (const spec of SPECS) {
    const seed = RESTAURANTS.find((r) => r.id === spec.seedId)!;
    const existing = restaurants.find((r) => r.id === spec.seedId) ?? restaurants.find((r) => spec.aliases.includes(norm(r.name)));
    const target: Restaurant = existing ?? { ...seed, position: ++restaurantPos };
    handled.add(target.id);

    const restaurantPatch: Partial<Restaurant> = {
      feeRule: seed.feeRule,
      feeOverrides: seed.feeOverrides ?? [],
      instagram: seed.instagram,
      ...spec.extra,
    };
    const nextRestaurant: Restaurant = { ...target, ...restaurantPatch };

    if (!existing) {
      writes.push({ kind: "set", collection: "restaurants", id: target.id, data: nextRestaurant as unknown as Record<string, unknown>, label: `RESTO BARU ${target.name}`, changes: [] });
    } else {
      const { data, changes } = diff(existing as unknown as Record<string, unknown>, restaurantPatch as Record<string, unknown>);
      if (changes.length) writes.push({ kind: "update", collection: "restaurants", id: target.id, data, label: `resto ${target.name}`, changes });
    }

    const own = existing ? products.filter((p) => p.restaurantId === target.id) : [];
    const seedMenu = PRODUCTS.filter((p) => p.restaurantId === spec.seedId);

    for (const p of own) {
      const seedMatch = seedMenu.find((s) => s.id === p.id) ?? seedMenu.find((s) => norm(s.name) === norm(p.name));
      const isBundle = spec.bundles ? spec.bundles.includes(norm(p.name)) || norm(p.category) === "paket" : (p.isBundle ?? false);
      const isDrink = typeof p.isDrink === "boolean" ? p.isDrink : (seedMatch?.isDrink ?? DRINK_CATEGORY.test(p.category));
      const feeOverride = p.feeOverride ?? null;
      const fee = resolveFee({ isBundle, isDrink, feeOverride, jastipFee: p.jastipFee, feeUnit: p.feeUnit }, nextRestaurant);
      const after: Record<string, unknown> = { isBundle, isDrink, feeOverride, jastipFee: fee.amount, feeUnit: fee.unit };
      if (isDrink && spec.drinksJoinBatch && (!Array.isArray(p.batchIds) || p.batchIds.length === 0)) {
        if (openBatchIds.length) after.batchIds = openBatchIds;
        else warnings.push(`${p.name}: belum ada batch open, minuman ${target.name} belum dimasukin ke batch.`);
      }
      if (isDrink && spec.drinksExcluded && Array.isArray(p.batchIds) && p.batchIds.length > 0) after.batchIds = [];
      const { data, changes } = diff(p as unknown as Record<string, unknown>, after);
      if (changes.length) writes.push({ kind: "update", collection: "products", id: p.id, data, label: `menu ${target.name} / ${p.name}`, changes });
    }

    const needAll = !existing;
    if (needAll || spec.addMissingMenu) {
      const names = new Set(own.map((p) => norm(p.name)));
      for (const s of seedMenu) {
        if (names.has(norm(s.name))) continue;
        const id = productIds.has(s.id) ? `${s.id}-${Date.now().toString(36)}` : s.id;
        productIds.add(id);
        const fee = resolveFee(s, nextRestaurant);
        const data = { ...s, id, restaurantId: target.id, jastipFee: fee.amount, feeUnit: fee.unit, position: ++productPos };
        writes.push({ kind: "set", collection: "products", id, data: data as unknown as Record<string, unknown>, label: `MENU BARU ${target.name} / ${s.name}`, changes: [`harga ${s.price}, fee ${fee.amount}/${fee.unit}`] });
      }
    }
  }

  for (const r of restaurants.filter((x) => !handled.has(x.id))) {
    warnings.push(`Resto "${r.name}" (${r.id}) gak ada di daftar fee, dibiarkan. Atur feeRule-nya lewat admin.`);
    for (const p of products.filter((x) => x.restaurantId === r.id && !x.feeUnit)) {
      writes.push({ kind: "update", collection: "products", id: p.id, data: { feeUnit: "pcs" }, label: `menu ${r.name} / ${p.name}`, changes: [`feeUnit: (kosong) -> "pcs"`] });
    }
  }

  console.log(DRY_RUN ? "== DRY RUN: gak ada yang ditulis ==" : "== MIGRASI: menulis ke Firestore ==");
  console.log(`Batch open: ${openBatchIds.join(", ") || "-"}`);
  for (const w of writes) {
    console.log(`\n[${w.kind}] ${w.collection}/${w.id}  ${w.label}`);
    for (const c of w.changes) console.log(`    ${c}`);
  }
  for (const w of warnings) console.log(`\n! ${w}`);
  const count = (c: string, k: Write["kind"]) => writes.filter((w) => w.collection === c && w.kind === k).length;
  console.log(
    `\nRingkasan: resto diubah ${count("restaurants", "update")}, resto baru ${count("restaurants", "set")}, menu diubah ${count("products", "update")}, menu baru ${count("products", "set")}. Order gak disentuh.`,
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
