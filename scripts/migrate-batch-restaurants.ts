import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { toLocalIso } from "../src/lib/data/convert";
import { planBatchRestaurants, planFeeFixes } from "../src/lib/migrations/batch-restaurants";
import type { Batch, Product, Restaurant } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");
const SKIP_FEES = process.argv.includes("--skip-fees");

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
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\n/g, "\n"),
    }),
  });
  const db = getFirestore(app);
  const [bSnap, rSnap, pSnap] = await Promise.all([db.collection("batches").get(), db.collection("restaurants").get(), db.collection("products").get()]);
  const batches = bSnap.docs.map((d) => ({ ...(d.data() as Batch), id: d.id, deadline: String(d.data().deadline ?? "") }));
  const restaurants = rSnap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
  const products = pSnap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  const today = toLocalIso(new Date()).slice(0, 10);

  console.log(DRY_RUN ? "== DRY RUN: gak ada yang ditulis ke Firestore ==" : "== MIGRASI ==");
  console.log(`Batch: ${batches.length}, resto: ${restaurants.length} (aktif ${restaurants.filter((r) => r.isAvailable).length}), menu: ${products.length}, hari ini ${today}`);

  const batchPlan = planBatchRestaurants(batches, restaurants, today);
  console.log("\n-- Batch.restaurantIds");
  for (const u of batchPlan.updates) console.log(`[update] batches/${u.id}  ${u.label}: restaurantIds -> ${u.restaurantIds.length} resto aktif (${u.restaurantIds.join(", ")})`);
  for (const s of batchPlan.skipped) console.log(`[lewat]  batches/${s.id}  ${s.label}: ${s.reason}`);
  if (!batchPlan.updates.length && !batchPlan.skipped.length) console.log("(gak ada batch)");

  const feePlan = planFeeFixes(restaurants, products);
  if (!SKIP_FEES) {
    console.log("\n-- Fee resto vs aturan v1.3");
    if (!feePlan.restaurants.length) console.log("Semua resto yang ada di aturan v1.3 udah sesuai.");
    for (const r of feePlan.restaurants) console.log(`[update] restaurants/${r.id}  ${r.name}: ${r.changes.join("; ")}`);
    console.log(`\n-- Fee tersimpan di menu (jastipFee/feeUnit) yang ikut disesuaikan: ${feePlan.products.length}`);
    for (const p of feePlan.products) console.log(`[update] products/${p.id}  ${p.restaurantName} / ${p.name}: ${p.change}`);
    for (const d of feePlan.drinkOverrides) console.log(`! Minuman ${d.restaurantName} / ${d.name} fee-nya ${d.fee} (ada override), gak diubah.`);
    for (const u of feePlan.unknownRestaurants) console.log(`! Resto "${u.name}" (${u.id}) gak ada di aturan v1.3, fee ${u.fee} dibiarkan.`);
  }

  console.log(`\nRingkasan: batch diisi ${batchPlan.updates.length}, batch dilewati ${batchPlan.skipped.length}${SKIP_FEES ? "" : `, resto fee dikoreksi ${feePlan.restaurants.length}, menu fee disesuaikan ${feePlan.products.length}, resto di luar aturan ${feePlan.unknownRestaurants.length}`}.`);
  if (DRY_RUN) return;

  const batch = db.batch();
  for (const u of batchPlan.updates) batch.update(db.collection("batches").doc(u.id), { restaurantIds: u.restaurantIds, updatedAt: FieldValue.serverTimestamp() });
  if (!SKIP_FEES) {
    for (const r of feePlan.restaurants) batch.update(db.collection("restaurants").doc(r.id), { ...r.patch, updatedAt: FieldValue.serverTimestamp() });
    for (const p of feePlan.products) batch.update(db.collection("products").doc(p.id), { ...p.patch, updatedAt: FieldValue.serverTimestamp() });
  }
  await batch.commit();
  console.log("Selesai. Buka /admin lalu simpan batch atau tunggu cache katalog kedaluwarsa (maks 1 jam) supaya website ikut berubah.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
