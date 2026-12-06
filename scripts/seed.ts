import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type WriteBatch } from "firebase-admin/firestore";
import { BATCHES, PRODUCTS, RESTAURANTS } from "../src/lib/mock-data";
import { CONTACT, DEFAULT_BANK_ACCOUNTS } from "../src/lib/config";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const app = initializeApp({
  credential: cert({
    projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
    clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
    privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore(app);
db.settings({ ignoreUndefinedProperties: true });

type Write = { collection: string; id: string; data: Record<string, unknown> };

async function commitAll(writes: Write[]) {
  let batch: WriteBatch = db.batch();
  let count = 0;
  for (const w of writes) {
    batch.set(db.collection(w.collection).doc(w.id), w.data, { merge: true });
    count++;
    if (count === 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

async function main() {
  const writes: Write[] = [
    ...RESTAURANTS.map((r, position) => ({ collection: "restaurants", id: r.id, data: { ...r, position } })),
    ...PRODUCTS.map((p, position) => ({ collection: "products", id: p.id, data: { ...p, position } })),
    ...BATCHES.map((b, position) => ({ collection: "batches", id: b.id, data: { ...b, position } })),
    {
      collection: "settings",
      id: "public",
      data: { contact: { ...CONTACT }, bankAccounts: DEFAULT_BANK_ACCOUNTS, courierFee: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() },
    },
  ];
  await commitAll(writes);

  for (const name of ["restaurants", "products", "batches", "settings"]) {
    const snap = await db.collection(name).count().get();
    console.log(`${name.padEnd(12)} ${snap.data().count}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
