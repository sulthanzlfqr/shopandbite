import { connectFirestoreEmulator, getFirestore, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager, type Firestore } from "firebase/firestore";
import { EMULATOR, firebaseApp } from "./app";

export { firebaseApp, firebaseAuth } from "./app";

const FIRESTORE_EMULATOR = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";

let db: Firestore | undefined;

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
