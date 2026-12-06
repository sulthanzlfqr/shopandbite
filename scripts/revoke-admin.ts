import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { withoutAdminClaim } from "../src/lib/admin-check";

loadEnvConfig(path.resolve(__dirname, ".."), true, { info() {}, error: console.error });

const DRY_RUN = process.argv.includes("--dry-run");

function argValue(name: string) {
  const i = process.argv.indexOf(name);
  if (i !== -1) return process.argv[i + 1];
  const inline = process.argv.find((a) => a.startsWith(`${name}=`));
  return inline ? inline.slice(name.length + 1) : undefined;
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main() {
  const email = argValue("--email")?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error("Pakai: npx tsx scripts/revoke-admin.ts --email <email> [--dry-run]");
    process.exit(1);
  }
  const app = initializeApp({
    credential: cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
      privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\n/g, "\n"),
    }),
  });
  const auth = getAuth(app);
  const user = await auth.getUserByEmail(email).catch(() => null);
  if (!user) {
    console.log(`Akun ${email} gak ditemukan di Firebase Auth. Gak ada yang diubah.`);
    return;
  }
  const hadAdmin = user.customClaims?.admin === true;
  console.log(`Akun ditemukan: uid ${user.uid}, klaim admin ${hadAdmin ? "aktif" : "gak ada"}.`);
  if (DRY_RUN) {
    console.log("[dry-run] Bakal menghapus klaim admin dan mencabut semua refresh token akun ini. Gak ada yang diubah.");
    return;
  }
  await auth.setCustomUserClaims(user.uid, withoutAdminClaim(user.customClaims));
  await auth.revokeRefreshTokens(user.uid);
  console.log("Klaim admin dihapus dan semua sesi akun ini dicabut.");
  console.log("Jangan lupa hapus email ini dari OWNER_EMAILS di .env.local dan Vercel, lalu redeploy.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
