import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { planReviewDates } from "../src/lib/migrations/review-dates";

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
  const snap = await db.collection("reviews").get();
  const plan = planReviewDates(snap.docs.map((d) => ({ id: d.id, data: d.data() })));

  console.log("[dry-run] Gak ada yang ditulis ke Firestore.");
  console.log(`Ulasan dicek: ${plan.checked}, punya balasan: ${plan.replies}`);
  console.log(`\nTanggal balasan yang perlu diubah ke format Asia/Jakarta: ${plan.patches.length}`);
  for (const p of plan.patches) console.log(`  [${p.id}] ${p.from} → ${p.replyAt}`);
  console.log(`\nCatatan yang perlu dicek manual: ${plan.reports.length}`);
  for (const line of plan.reports) console.log(`  ${line}`);
  if (plan.patches.length || plan.reports.length) console.log("\nPerbaiki dengan menyimpan ulang balasan di admin Ulasan, tanggalnya tersimpan dalam Asia/Jakarta.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
