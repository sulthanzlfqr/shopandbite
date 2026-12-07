import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { bankAccountLines } from "../src/lib/format";
import { planBankAccounts } from "../src/lib/migrations/bank-accounts";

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
  const publicRef = db.collection("settings").doc("public");
  const paymentRef = db.collection("settings").doc("payment");
  const [pub, pay] = await Promise.all([publicRef.get(), paymentRef.get()]);
  const data = pub.data() ?? {};
  const plan = planBankAccounts({ bankAccounts: data.bankAccounts, waTemplates: data.waTemplates, recipientNames: pay.data()?.paymentRecipientNames });

  if (!DRY_RUN) {
    const publicPatch: Record<string, unknown> = {};
    if (plan.bankAccounts) publicPatch.bankAccounts = plan.bankAccounts;
    if (plan.waTemplates) publicPatch.waTemplates = plan.waTemplates;
    if (Object.keys(publicPatch).length) await publicRef.set({ ...publicPatch, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    if (plan.recipientNames) await paymentRef.set({ paymentRecipientNames: plan.recipientNames, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis ke Firestore." : "Perbaikan rekening selesai.");
  console.log("\nRekening di Firestore sekarang:");
  console.log(Array.isArray(data.bankAccounts) ? bankAccountLines(data.bankAccounts) : "  (field bankAccounts belum ada, website pakai default)");
  console.log(`\nPerubahan rekening: ${plan.changes.length}`);
  for (const c of plan.changes) console.log(`  ${c}`);
  for (const k of plan.kept) console.log(`  ${k}`);
  if (plan.bankAccounts) console.log(`\nHasil {rekening}:\n${bankAccountLines(plan.bankAccounts)}`);
  console.log(`\nTemplate WA custom yang nulis rekening manual: ${plan.templateChanges.length}`);
  for (const t of plan.templateChanges) console.log(`\n  [${t.id}]\n  sebelum:\n    ${t.before.split("\n").join("\n    ")}\n  sesudah:\n    ${t.after.split("\n").join("\n    ")}`);
  console.log(`\nNama penerima buat pra-cek bukti: ${plan.recipientNames ? `ditambah ${plan.recipientNames.join(", ")}` : "udah ada"}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
