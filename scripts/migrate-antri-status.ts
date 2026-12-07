import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { planAntriStatusFix } from "../src/lib/migrations/antri-status";
import type { Order } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");
const BATCH_LIMIT = 400;

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function mask(id: string) {
  return id.replace(/-[A-Z0-9]{4}$/, "-****");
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
  const snap = await db.collection("orders").where("orderType", "==", "antri").get();

  const updates: string[] = [];
  const reviews: string[] = [];
  let batch = db.batch();
  let pending = 0;
  for (const docSnap of snap.docs) {
    const data = docSnap.data() as Order;
    const plan = planAntriStatusFix({ ...data, proof: data.proof ?? null });
    if (!plan) continue;
    if (plan.action === "review") {
      reviews.push(`${mask(docSnap.id)}: status ${plan.from}, tampil "${plan.label}" → ${plan.reason}`);
      continue;
    }
    updates.push(`${mask(docSnap.id)}: ${plan.from} → ${plan.to} (tampil "${plan.label}")`);
    if (DRY_RUN) continue;
    batch.update(docSnap.ref, { status: plan.to, statusMigratedFrom: plan.from, updatedAt: FieldValue.serverTimestamp() });
    if (++pending >= BATCH_LIMIT) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (!DRY_RUN && pending > 0) await batch.commit();

  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis ke Firestore." : "Migrasi selesai.");
  console.log(`Order jasa antri dicek: ${snap.size}`);
  console.log(`Perlu diperbaiki: ${updates.length}`);
  for (const line of updates) console.log(`  ${line}`);
  console.log(`Perlu dicek manual (gak diubah script): ${reviews.length}`);
  for (const line of reviews) console.log(`  ${line}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
