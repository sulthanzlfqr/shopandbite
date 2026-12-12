import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { findShadowedOverrides, overrideReportLines } from "../src/lib/migrations/fee-overrides";
import type { Product, Restaurant } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

if (!process.argv.includes("--dry-run")) {
  console.error("Script ini read-only dan wajib dijalankan dengan --dry-run.");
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
  const [rSnap, pSnap] = await Promise.all([db.collection("restaurants").get(), db.collection("products").get()]);
  const restaurants = rSnap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
  const products = pSnap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  const report = findShadowedOverrides(restaurants, products);
  console.log("[dry-run] Gak ada yang ditulis ke Firestore.");
  for (const line of overrideReportLines(report)) console.log(line);
  if (report.shadowed.length) console.log('\nPerbaiki dari admin Menu: tombol "Pakai tarif grup" per menu, atau pilih beberapa menu lalu "Pakai tarif grup untuk menu terpilih".');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
