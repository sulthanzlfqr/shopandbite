import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { planOpeningHours } from "../src/lib/migrations/opening-hours";
import { summarizeHours } from "../src/lib/opening-hours";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");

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
  const snap = await db.collection("restaurants").get();
  const restaurants = snap.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? d.id), openingHours: d.data().openingHours }));

  console.log(DRY_RUN ? "== DRY RUN: gak ada yang ditulis ke Firestore ==" : "== MIGRASI JAM BUKA ==");
  console.log(`Resto: ${restaurants.length}`);
  const plan = planOpeningHours(restaurants);
  for (const u of plan.updates) console.log(`[isi]   restaurants/${u.id}  ${u.name}: ${summarizeHours(u.hours)}`);
  for (const s of plan.skipped) console.log(`[lewat] restaurants/${s.id}  ${s.name}: ${s.reason}`);
  for (const m of plan.missing) console.log(`! Resto "${m}" gak ketemu di Firestore.`);
  const untouched = restaurants.length - plan.updates.length - plan.skipped.length;
  console.log(`\nRingkasan: diisi ${plan.updates.length}, dilewati ${plan.skipped.length}, gak ketemu ${plan.missing.length}, resto lain dibiarkan kosong ${untouched}.`);
  if (DRY_RUN || !plan.updates.length) return;

  const batch = db.batch();
  for (const u of plan.updates) batch.update(db.collection("restaurants").doc(u.id), { openingHours: u.hours, updatedAt: FieldValue.serverTimestamp() });
  await batch.commit();
  console.log("Selesai. Simpan salah satu resto di admin atau tunggu cache katalog kedaluwarsa supaya website ikut berubah.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
