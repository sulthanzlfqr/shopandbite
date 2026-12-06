import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { planTjiLakiAntri } from "../src/lib/migrations/tji-laki-antri";
import { modifierLabel } from "../src/lib/modifiers";
import type { ModifierGroup } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function describe(groups: ModifierGroup[]) {
  return groups.map((g) => `${g.name}${g.required ? "*" : ""} [${modifierLabel(g.options.map((o) => ({ optionName: o.price ? `${o.name} +${o.price}` : o.name })))}]${g.showWhen ? ` kalau ${g.showWhen.optionId}` : ""}`).join(" + ");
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
  const [restaurants, products, places] = await Promise.all([db.collection("restaurants").get(), db.collection("products").get(), db.collection("queuePlaces").get()]);
  const plan = planTjiLakiAntri(
    restaurants.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? d.id) })),
    products.docs.map((d) => ({ id: d.id, restaurantId: String(d.data().restaurantId ?? ""), name: String(d.data().name ?? d.id), price: Number(d.data().price ?? 0), position: Number(d.data().position ?? 0), modifiers: d.data().modifiers })),
    places.docs.map((d) => ({ id: d.id, restaurantId: (d.data().restaurantId as string | null) ?? null })),
  );

  console.log(DRY_RUN ? "== DRY RUN: gak ada yang ditulis ke Firestore ==" : "== SEED JASA ANTRI TJI LAKI 9 ==");
  if (!plan.restaurant) {
    console.log('! Resto "Tji Laki 9" gak ketemu di Firestore. Gak ada yang diubah.');
    return;
  }
  console.log(`Resto: restaurants/${plan.restaurant.id}  ${plan.restaurant.name}`);
  const own = products.docs.filter((d) => d.data().restaurantId === plan.restaurant!.id);
  console.log(`Menu resto (${own.length}): ${own.map((d) => `${d.data().name} (${d.data().price})`).join(", ") || "-"}`);
  console.log(`Bolu Potong: ${plan.bolu.fromProducts.length ? `digabung dari ${plan.bolu.fromProducts.join(", ")}` : "gak ada di menu resto, dibikin custom"} -> ${plan.bolu.item.name} Rp${plan.bolu.item.price} dengan ${describe(plan.bolu.item.modifiers ?? [])}`);
  for (const u of plan.productUpdates) console.log(`[varian] products/${u.id}  ${u.name}: ${describe(u.modifiers)}`);
  for (const s of plan.skipped) console.log(`[lewat]  products/${s.id}  ${s.name}: ${s.reason}`);
  console.log(`Menu pre-order (${plan.menu.length}):`);
  for (const m of plan.menu) console.log(`  - ${m.name} Rp${m.price}${m.modifiers?.length ? `  [${describe(m.modifiers)}]` : ""}`);
  console.log(plan.place?.action === "update" ? `[ubah]   queuePlaces/${plan.place.id}: menu pre-order diganti` : `[baru]   queuePlaces: ${plan.place?.data.name}, maks 20 orang, pre-order opsional, menu custom ${plan.menu.length} item`);
  console.log(`\nRingkasan: produk minuman dapat varian ${plan.productUpdates.length}, dilewati ${plan.skipped.length}, tempat antri ${plan.place?.action === "update" ? "diubah" : "dibuat"}.`);
  if (DRY_RUN) return;

  const batch = db.batch();
  for (const u of plan.productUpdates) batch.update(db.collection("products").doc(u.id), { modifiers: u.modifiers });
  if (plan.place?.action === "create") batch.set(db.collection("queuePlaces").doc(), { ...plan.place.data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  if (plan.place?.action === "update" && plan.place.id) batch.set(db.collection("queuePlaces").doc(plan.place.id), { ...plan.place.data, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await batch.commit();
  console.log("Selesai. Simpan salah satu menu di admin atau tunggu cache katalog kedaluwarsa supaya varian ikut muncul.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
