import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const E2E = {
  projectId: "demo-snb",
  port: 3100,
  baseURL: "http://127.0.0.1:3100",
  authHost: "127.0.0.1:9099",
  firestoreHost: "127.0.0.1:8080",
  ownerEmail: "owner@e2e.test",
  batchId: "b-e2e",
  tjiLakiPlaceId: "qp-tji-laki-9",
  voucher: "HEMAT2K",
  taxResto: { id: "r-roti-merak", slug: "toko-roti-merak", name: "Toko Roti Merak", drink: "Es Kopi Susu Merak" },
  cupGroup: { id: "fg-cup", name: "Cup", unit: "cup" as const, tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] },
  storageDir: path.resolve(__dirname, "..", ".e2e-storage"),
  distDir: ".next-e2e",
};

function localEnvKeys(root: string) {
  const keys = new Set<string>();
  for (const name of [".env.local", ".env.production.local", ".env.development.local", ".env.production", ".env.development", ".env"]) {
    const file = path.join(root, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
      if (m) keys.add(m[1]);
    }
  }
  return keys;
}

export function serverEnv(root = path.resolve(__dirname, "..")): Record<string, string> {
  const blanked = Object.fromEntries([...localEnvKeys(root)].map((k) => [k, ""]));
  const inherited = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === "string"));
  return {
    ...inherited,
    ...blanked,
    NEXT_DIST_DIR: E2E.distDir,
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${E2E.projectId}.firebaseapp.com`,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: E2E.projectId,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "0",
    NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
    NEXT_PUBLIC_FIREBASE_EMULATOR: "1",
    NEXT_PUBLIC_AUTH_EMULATOR_HOST: E2E.authHost,
    NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST: E2E.firestoreHost,
    NEXT_PUBLIC_SITE_URL: E2E.baseURL,
    SITE_URL: E2E.baseURL,
    ALLOW_LOCAL_SITE_URL: "1",
    FIREBASE_ADMIN_PROJECT_ID: E2E.projectId,
    FIRESTORE_EMULATOR_HOST: E2E.firestoreHost,
    FIREBASE_AUTH_EMULATOR_HOST: E2E.authHost,
    GCLOUD_PROJECT: E2E.projectId,
    OWNER_EMAILS: E2E.ownerEmail,
    LOCAL_STORAGE_DIR: E2E.storageDir,
    TELEGRAM_BOT_TOKEN: "",
    TELEGRAM_CHAT_IDS: "",
    GEMINI_API_KEY: "",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    METADATA_SERVER_DETECTION: "none",
  };
}
