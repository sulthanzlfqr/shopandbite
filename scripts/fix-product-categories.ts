import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { categoryStats } from "../src/lib/food-categories";
import { planProductCategories } from "../src/lib/migrations/product-categories";
import type { Product, Restaurant } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");
const APPLY = process.argv.includes("--apply");

if (DRY_RUN === APPLY) {
  console.error("Pakai --dry-run buat lihat rencana, atau --apply buat nulis ke Firestore.");
  process.exit(1);
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main() {
  const app = process.env.FIRESTORE_EMULATOR_HOST
    ? initializeApp({ projectId: process.env.GCLOUD_PROJECT || "demo-snb" })
    : initializeApp({
        credential: cert({
          projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
          clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
          privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
        }),
      });
  const db = getFirestore(app);
  const [rs, ps] = await Promise.all([db.collection("restaurants").get(), db.collection("products").get()]);
  const restaurants = rs.docs.map((d) => ({ id: d.id, data: d.data() }));
  const products = ps.docs.map((d) => ({ id: d.id, data: d.data() }));
  const plan = planProductCategories(restaurants, products);

  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis ke Firestore." : "Menulis perbaikan kategori ke Firestore.");
  console.log(`Resto: ${restaurants.length}, menu: ${products.length}`);

  const stats = categoryStats(
    restaurants.map((r) => ({ ...(r.data as Restaurant), id: r.id })),
    products.map((p) => ({ ...(p.data as Product), id: p.id })),
  );
  console.log("\nHitungan kategori beranda sekarang (resto aktif dengan menu aktif):");
  for (const [name, s] of Object.entries(stats)) console.log(`  ${name}: ${s.restaurants} resto · ${s.menus} menu`);

  console.log(`\nMenu yang perlu diperbaiki: ${plan.productPatches.length}`);
  for (const p of plan.productPatches) console.log(`  [${p.id}] ${p.name}: ${p.reason}`);
  console.log(`\nKategori menu yang dipakai produk tapi belum ada di daftar kategori resto: ${plan.restaurantPatches.length} resto`);
  for (const r of plan.restaurantPatches) console.log(`  ${r.name}: tambah ${r.addMenuCategories.map((c) => `"${c}"`).join(", ")}`);
  console.log(`\nCatatan yang perlu dicek manual: ${plan.reports.length}`);
  for (const line of plan.reports) console.log(`  ${line}`);

  if (APPLY) {
    const writes = [
      ...plan.productPatches.map((p) => ({ ref: db.collection("products").doc(p.id), data: { ...p.patch, updatedAt: FieldValue.serverTimestamp() } })),
      ...plan.restaurantPatches.map((r) => ({ ref: db.collection("restaurants").doc(r.id), data: { menuCategories: FieldValue.arrayUnion(...r.addMenuCategories), updatedAt: FieldValue.serverTimestamp() } })),
    ];
    for (let i = 0; i < writes.length; i += 400) {
      const batch = db.batch();
      for (const w of writes.slice(i, i + 400)) batch.update(w.ref, w.data);
      await batch.commit();
    }
    console.log(`\nSelesai: ${writes.length} dokumen diperbarui. Simpan satu menu di admin atau panggil revalidate "catalog" supaya beranda ikut berubah.`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
