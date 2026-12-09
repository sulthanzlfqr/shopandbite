import "server-only";

import { FieldValue, Timestamp, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { toLocalIso } from "@/lib/data/convert";
import { IMPORT_LOG_FIELDS, isFieldOp, type ApplyDeps, type ImportStore, type StoredLog, type WriteOp } from "@/lib/menu-import/apply";
import type { ImportSnapshot } from "@/lib/menu-import/plan";
import { AUDIT_COLLECTION } from "@/lib/test-orders";
import type { Batch, Product, Restaurant } from "@/lib/types";

const ID_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";
const ALREADY_EXISTS = 6;
const FAILED_PRECONDITION = 9;

function randomId(prefix: string) {
  let out = "";
  for (let i = 0; i < 4; i++) out += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return `${prefix}${Date.now().toString(36)}${out}`;
}

function toFirestore(data: DocumentData) {
  const out: DocumentData = {};
  for (const [key, value] of Object.entries(data)) {
    if (!isFieldOp(value)) out[key] = value;
    else if (value.__fieldOp === "delete") out[key] = FieldValue.delete();
    else if (value.__fieldOp === "serverTime") out[key] = FieldValue.serverTimestamp();
    else if (value.__fieldOp === "arrayUnion") out[key] = FieldValue.arrayUnion(value.value);
    else out[key] = FieldValue.arrayRemove(value.value);
  }
  return out;
}

function withId<T>(d: { id: string; data(): DocumentData | undefined }) {
  return { ...d.data(), id: d.id } as T;
}

export function importDeps(revalidate: () => void): ApplyDeps {
  return { now: new Date(), at: toLocalIso, newId: randomId, revalidate };
}

export function firestoreImportStore(db: Firestore): ImportStore {
  return {
    async restaurants() {
      const snap = await db.collection("restaurants").get();
      return snap.docs.map((d) => withId<Restaurant>(d));
    },
    async products(restaurantId) {
      const snap = await db.collection("products").where("restaurantId", "==", restaurantId).get();
      return snap.docs.map((d) => withId<Product>(d));
    },
    async minProductPosition() {
      const snap = await db.collection("products").orderBy("position", "asc").limit(1).select("position").get();
      const value = snap.docs[0]?.get("position");
      return typeof value === "number" ? value : 0;
    },
    async openBatches() {
      const snap = await db.collection("batches").where("status", "==", "open").get();
      return snap.docs.map((d) => withId<Batch>(d));
    },
    async exists(path) {
      const [snap] = await db.getAll(db.doc(path), { fieldMask: ["action"] });
      return snap.exists;
    },
    async existing(paths) {
      if (!paths.length) return new Set();
      const snaps = await db.getAll(...paths.map((p) => db.doc(p)), { fieldMask: ["id"] });
      return new Set(snaps.filter((s) => s.exists).map((s) => s.ref.path));
    },
    async importLogs(restaurantId) {
      const snap = await db.collection(AUDIT_COLLECTION).where("restaurantId", "==", restaurantId).select(...IMPORT_LOG_FIELDS).get();
      return snap.docs.map((d) => withId<DocumentData & { id: string }>(d));
    },
    async readLog(id) {
      const ref = db.collection(AUDIT_COLLECTION).doc(id);
      const snap = await ref.get();
      if (!snap.exists) return null;
      const data = snap.data()!;
      let snapshot = data.snapshot as ImportSnapshot | undefined;
      const parts = typeof data.snapshotParts === "number" ? data.snapshotParts : 0;
      if (snapshot && parts > 0) {
        const partSnaps = await db.getAll(...Array.from({ length: parts }, (_, i) => ref.collection("parts").doc(String(i))));
        snapshot = { ...snapshot, products: partSnaps.flatMap((p) => (p.data()?.products as ImportSnapshot["products"] | undefined) ?? []) };
      }
      return { ...data, snapshot, id: snap.id, version: `${snap.updateTime!.seconds}:${snap.updateTime!.nanoseconds}` } as StoredLog;
    },
    async commit(ops: WriteOp[]) {
      const batch = db.batch();
      for (const op of ops) {
        const ref = db.doc(op.path);
        const data = toFirestore(op.data);
        if (op.type === "create") batch.create(ref, data);
        else if (op.type === "set") batch.set(ref, data);
        else if (op.ifVersion) {
          const [seconds, nanos] = op.ifVersion.split(":").map(Number);
          batch.update(ref, data, { lastUpdateTime: new Timestamp(seconds, nanos) });
        } else batch.update(ref, data);
      }
      await batch.commit();
    },
    isConflict(err) {
      const code = (err as { code?: unknown })?.code;
      return code === ALREADY_EXISTS || code === FAILED_PRECONDITION;
    },
  };
}
