import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { SNAPSHOT_KEYS, type SnapshotKey } from "../src/lib/catalog-snapshot";
import { previewSnapshot, readSnapshot, rebuildSnapshot } from "../src/lib/catalog-snapshot-store";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const args = process.argv.slice(2);
const CONFIRMED = args.includes("--confirm-production");
const DRY_RUN = args.includes("--dry-run") || !CONFIRMED;
const EMULATOR = !!process.env.FIRESTORE_EMULATOR_HOST;
const only = args.find((a) => a.startsWith("--only="))?.slice(7);

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function app() {
  if (EMULATOR) return initializeApp({ projectId: process.env.FIREBASE_ADMIN_PROJECT_ID || "demo-snb" });
  return initializeApp({
    credential: cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;

function counts(key: SnapshotKey, payload: unknown) {
  const p = payload as Record<string, unknown[]>;
  if (key === "public") return `resto ${p.restaurants.length}, menu ${p.products.length}, batch ${p.batches.length}, tempat antri ${p.queuePlaces.length}`;
  if (key === "reviews") return `ulasan published ${p.reviews.length}`;
  return `request publik ${p.requests.length}`;
}

async function main() {
  if (only && !SNAPSHOT_KEYS.includes(only as SnapshotKey)) throw new Error(`--only harus salah satu dari ${SNAPSHOT_KEYS.join(", ")}`);
  const keys = only ? [only as SnapshotKey] : SNAPSHOT_KEYS;
  const db = getFirestore(app());
  console.log(`Target: ${EMULATOR ? `emulator ${process.env.FIRESTORE_EMULATOR_HOST}` : `project ${process.env.FIREBASE_ADMIN_PROJECT_ID}`}`);
  console.log(DRY_RUN ? "[dry-run] Gak ada yang ditulis. Tambah --confirm-production buat menulis snapshot." : "Mode tulis: snapshot dibangun ulang.");
  for (const key of keys) {
    const stored = await readSnapshot(db, key);
    const preview = await previewSnapshot(db, key);
    console.log(`\n${key}: ${counts(key, preview.payload)}`);
    console.log(`  ukuran ${kb(preview.bytes)} dalam ${preview.parts} dokumen`);
    console.log(`  snapshot sekarang: ${stored ? `versi ${stored.meta.version}, ${stored.meta.parts} dokumen, dibangun ${stored.meta.builtAt}` : "belum ada"}`);
    if (DRY_RUN) continue;
    const result = await rebuildSnapshot(db, key);
    console.log(`  ditulis: versi ${result.version}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
