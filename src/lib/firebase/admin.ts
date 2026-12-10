import "server-only";

import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { installFailFast } from "@/lib/firestore-quota";
import { markQuotaExhausted } from "@/lib/server/quota";

const APP_NAME = "shopandbite-admin";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function usingEmulator() {
  return !!process.env.FIRESTORE_EMULATOR_HOST;
}

function adminApp(): App {
  if (getApps().some((a) => a.name === APP_NAME)) return getApp(APP_NAME);
  if (usingEmulator()) return initializeApp({ projectId: process.env.FIREBASE_ADMIN_PROJECT_ID || "demo-snb" }, APP_NAME);
  return initializeApp(
    {
      credential: cert({
        projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
        clientEmail: required("FIREBASE_ADMIN_CLIENT_EMAIL"),
        privateKey: required("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
      }),
    },
    APP_NAME,
  );
}

export function adminAuth() {
  return getAuth(adminApp());
}

let settingsApplied = false;

export function adminDb() {
  const db = getFirestore(adminApp());
  if (!settingsApplied) {
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {}
    installFailFast(db, { onQuota: markQuotaExhausted });
    settingsApplied = true;
  }
  return db;
}
