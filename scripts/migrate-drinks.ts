import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { planDrinks } from "../src/lib/migrations/drinks";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");
const BATCH_LIMIT = 400;

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

async function main() {
  const app = initializeApp({
    credential: cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
  const db = getFirestore(app);
  const [rSnap, pSnap, bSnap] = await Promise.all([db.collection("restaurants").get(), db.collection("products").get(), db.collection("batches").get()]);
  const restaurants = rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as { name: string; isAvailable?: boolean; menuCategories?: string[] }) }));
  const products = pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as { restaurantId: string; name: string; price: number }) }));
  const batches = bSnap.docs.map((d) => ({ id: d.id, ...(d.data() as { status: string; name?: string; number?: number; restaurantIds?: string[] }) }));
  const plan = planDrinks(restaurants, products, batches);

  if (!DRY_RUN) {
    const writes: ((b: FirebaseFirestore.WriteBatch) => void)[] = [];
    for (const c of plan.activate) writes.push((b) => b.update(db.collection("products").doc(c.id), { ...c.patch, ...(c.deleteBatchIds ? { batchIds: FieldValue.delete() } : {}), updatedAt: FieldValue.serverTimestamp() }));
    for (const c of plan.create) writes.push((b) => b.set(db.collection("products").doc(c.id), { ...c.data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
    for (const c of plan.categories) writes.push((b) => b.update(db.collection("restaurants").doc(c.id), { menuCategories: FieldValue.arrayUnion(...c.add), updatedAt: FieldValue.serverTimestamp() }));
    for (const c of plan.batches) writes.push((b) => b.update(db.collection("batches").doc(c.id), { restaurantIds: FieldValue.arrayUnion(...c.addRestaurantIds), updatedAt: FieldValue.serverTimestamp() }));
    for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
      const batch = db.batch();
      for (const w of writes.slice(i, i + BATCH_LIMIT)) w(batch);
      await batch.commit();
    }
  }

  const names = new Map(restaurants.map((r) => [r.id, r.name]));
  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis ke Firestore." : "Migrasi minuman selesai.");
  console.log(`Resto: ${restaurants.length}, produk: ${products.length}, batch: ${batches.length}`);
  console.log(`\nDiaktifkan / diperbarui: ${plan.activate.length}`);
  for (const c of plan.activate) console.log(`  [${c.restaurant}] ${c.name} (${c.id}): ${c.changes.join("; ")}`);
  console.log(`\nDibuat baru: ${plan.create.length}`);
  for (const c of plan.create) console.log(`  [${c.restaurant}] ${c.name} ${rupiah(Number(c.data.price))} · ${c.data.category} (${c.id})`);
  console.log(`\nDiberi modifier: ${plan.modifiers.length}`);
  for (const c of plan.modifiers) console.log(`  [${c.restaurant}] ${c.name}: ${c.groups}`);
  console.log(`\nKategori menu ditambah: ${plan.categories.length}`);
  for (const c of plan.categories) console.log(`  [${c.restaurant}] ${c.add.join(", ")}`);
  console.log(`\nResto ditambah ke batch aktif: ${plan.batches.length}`);
  for (const c of plan.batches) console.log(`  ${c.label}: ${c.addRestaurantIds.map((id) => names.get(id) ?? id).join(", ")}`);
  console.log("\nMinuman Tahu Priangan & Donat Subur Jaya (cuma diaktifkan, gak ada data baru):");
  for (const r of plan.reported) {
    console.log(`  ${r.restaurant}: ${r.drinks.length} minuman`);
    for (const x of r.drinks) console.log(`    ${x.name} (${x.id}): ${x.status}`);
  }
  console.log(`\nHarga beda dengan daftar (gak diubah): ${plan.priceDiffs.length}`);
  for (const c of plan.priceDiffs) console.log(`  [${c.restaurant}] ${c.name}: ${rupiah(c.current)} di data, ${rupiah(c.catalog)} di daftar`);
  console.log(`\nMirip minuman tapi gak ditandai (cek manual, gak diubah): ${plan.suspects.length}`);
  for (const c of plan.suspects) console.log(`  [${c.restaurant}] ${c.name} (${c.id})`);
  if (plan.missingRestaurants.length) console.log(`\nResto gak ketemu: ${plan.missingRestaurants.join(", ")}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
