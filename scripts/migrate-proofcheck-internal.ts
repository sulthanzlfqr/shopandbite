import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { planProofCheckMigration, INTERNAL_COLLECTION, PROOF_CHECK_DOC, type ProofState } from "../src/lib/proof/state";
import type { PaymentStatus, ProofCheck } from "../src/lib/types";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");
const BATCH_LIMIT = 400;

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

type OrderData = {
  paymentStatus?: PaymentStatus;
  proof?: { key?: string } | null;
  proofCheck?: ProofCheck | null;
  proofState?: unknown;
};

async function main() {
  const app = initializeApp({
    credential: cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\n/g, "\n"),
    }),
  });
  const db = getFirestore(app);
  const snap = await db.collection("orders").get();

  const counts = { scanned: snap.size, moveCheck: 0, clearNullCheck: 0, setState: 0, untouched: 0 };
  const states: Record<ProofState, number> = { submitted: 0, needs_reupload: 0, verified: 0, rejected: 0 };
  const samples: string[] = [];
  let batch = db.batch();
  let pending = 0;

  for (const docSnap of snap.docs) {
    const plan = planProofCheckMigration(docSnap.data() as OrderData);
    if (!plan) {
      counts.untouched++;
      continue;
    }
    if (plan.internal) counts.moveCheck++;
    else if (plan.deleteLegacy) counts.clearNullCheck++;
    if (plan.proofState) {
      counts.setState++;
      states[plan.proofState]++;
    }
    if (samples.length < 5) samples.push(`${docSnap.id.replace(/-[A-Z0-9]{4}$/, "-****")}: ${plan.internal ? "pindah proofCheck" : plan.deleteLegacy ? "hapus proofCheck null" : "-"}${plan.proofState ? `, proofState=${plan.proofState}` : ""}`);
    if (DRY_RUN) continue;

    if (plan.internal) batch.set(docSnap.ref.collection(INTERNAL_COLLECTION).doc(PROOF_CHECK_DOC), plan.internal, { merge: true });
    const patch: Record<string, unknown> = {};
    if (plan.proofState) patch.proofState = plan.proofState;
    if (plan.deleteLegacy) patch.proofCheck = FieldValue.delete();
    batch.update(docSnap.ref, patch);
    pending += plan.internal ? 2 : 1;
    if (pending >= BATCH_LIMIT) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (!DRY_RUN && pending > 0) await batch.commit();

  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis ke Firestore." : "Migrasi selesai.");
  console.log(`Order dicek: ${counts.scanned}`);
  console.log(`proofCheck dipindah ke orders/{id}/internal/proofCheck: ${counts.moveCheck}`);
  console.log(`proofCheck null yang dihapus: ${counts.clearNullCheck}`);
  console.log(`proofState diisi: ${counts.setState} (submitted ${states.submitted}, needs_reupload ${states.needs_reupload}, verified ${states.verified}, rejected ${states.rejected})`);
  console.log(`Order tanpa perubahan: ${counts.untouched}`);
  if (samples.length) console.log(`Contoh:\n  ${samples.join("\n  ")}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
