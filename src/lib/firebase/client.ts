import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager, type Firestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1";
const AUTH_EMULATOR = process.env.NEXT_PUBLIC_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const FIRESTORE_EMULATOR = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";

let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let db: Firestore | undefined;

export function firebaseApp() {
  if (!app) app = getApps().length ? getApp() : initializeApp(config);
  return app;
}

export function firebaseAuth() {
  if (!auth) {
    auth = getAuth(firebaseApp());
    if (EMULATOR) connectAuthEmulator(auth, `http://${AUTH_EMULATOR}`, { disableWarnings: true });
  }
  return auth;
}

function emulatorFirestore() {
  const instance = initializeFirestore(firebaseApp(), { ignoreUndefinedProperties: true, localCache: memoryLocalCache() });
  const [host, port] = FIRESTORE_EMULATOR.split(":");
  connectFirestoreEmulator(instance, host, Number(port));
  return instance;
}

export function firestore() {
  if (!db) {
    try {
      const persistent = typeof window !== "undefined";
      db = EMULATOR
        ? emulatorFirestore()
        : initializeFirestore(
            firebaseApp(),
            persistent ? { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) } : { ignoreUndefinedProperties: true },
          );
    } catch {
      db = getFirestore(firebaseApp());
    }
  }
  return db;
}
