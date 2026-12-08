import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { formatInviteSummary, summarizeInvites } from "../src/lib/migrations/invite-inspect";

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
  const [invites, claims, reviews] = await Promise.all([
    db.collection("reviewInvites").get(),
    db.collection("inviteClaims").get(),
    db.collection("reviews").select().get(),
  ]);
  const summary = summarizeInvites(
    invites.docs.map((d) => ({ id: d.id, data: d.data() })),
    claims.docs.map((d) => ({ id: d.id, data: d.data() })),
    reviews.docs.map((d) => d.id),
    Date.now(),
  );
  console.log(`[dry-run] Read-only, gak ada yang ditulis. Project: ${process.env.FIRESTORE_EMULATOR_HOST ? "emulator" : required("FIREBASE_ADMIN_PROJECT_ID")}`);
  console.log(formatInviteSummary(summary));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
