import type { DocumentReference, Firestore, Query, Transaction } from "firebase-admin/firestore";
import {
  buildPublicCatalog,
  buildPublicRequests,
  buildPublicReviews,
  changedDocCount,
  decodeSnapshot,
  encodeSnapshot,
  MAX_PUBLIC_REVIEWS,
  patchPublicCatalog,
  patchPublicRequests,
  patchPublicReviews,
  partId,
  SNAPSHOT_COLLECTION,
  SNAPSHOT_PATCH_LIMIT,
  snapshotMeta,
  type CatalogChanges,
  type CatalogPatch,
  type RawDoc,
  type SnapshotKey,
  type SnapshotMeta,
  type SnapshotPayload,
} from "@/lib/catalog-snapshot";
import { PUBLIC_REQUEST_STATUSES } from "@/lib/requests";

export const FULL_REBUILD_MS = 24 * 60 * 60 * 1000;

type Reader = {
  doc(ref: DocumentReference): Promise<{ exists: boolean; id: string; data(): Record<string, unknown> | undefined }>;
  docs(refs: DocumentReference[]): Promise<{ exists: boolean; id: string; data(): Record<string, unknown> | undefined }[]>;
  query(q: Query): Promise<{ docs: { id: string; data(): Record<string, unknown> }[] }>;
};

function reader(db: Firestore, tx?: Transaction): Reader {
  if (tx) return { doc: (ref) => tx.get(ref), docs: (refs) => (refs.length ? tx.getAll(...refs) : Promise.resolve([])), query: (q) => tx.get(q) };
  return { doc: (ref) => ref.get(), docs: (refs) => (refs.length ? db.getAll(...refs) : Promise.resolve([])), query: (q) => q.get() };
}

const partRef = (db: Firestore, key: SnapshotKey, index: number) => db.collection(SNAPSHOT_COLLECTION).doc(partId(key, index));

export type StoredSnapshot<K extends SnapshotKey> = { payload: SnapshotPayload[K]; meta: SnapshotMeta & { fullAt: number } };

export async function readSnapshot<K extends SnapshotKey>(db: Firestore, key: K, tx?: Transaction): Promise<StoredSnapshot<K> | null> {
  const r = reader(db, tx);
  const main = await r.doc(partRef(db, key, 0));
  if (!main.exists) return null;
  const meta = snapshotMeta(main.data());
  if (!meta) return null;
  const rest = meta.parts > 1 ? await r.docs(Array.from({ length: meta.parts - 1 }, (_, i) => partRef(db, key, i + 1))) : [];
  const decoded = decodeSnapshot<SnapshotPayload[K]>(main.data(), rest.map((s) => s.data()));
  if (!decoded) return null;
  const fullAt = Number(main.data()?.fullAt ?? 0);
  return { payload: decoded.payload, meta: { ...decoded.meta, fullAt: Number.isFinite(fullAt) ? fullAt : 0 } };
}

function writeSnapshot<K extends SnapshotKey>(db: Firestore, tx: Transaction, key: K, payload: SnapshotPayload[K], prev: StoredSnapshot<K> | null, full: boolean) {
  const version = (prev?.meta.version ?? 0) + 1;
  const now = Date.now();
  const docs = encodeSnapshot(payload, version, new Date(now).toISOString());
  docs.forEach((d, i) => tx.set(partRef(db, key, i), i === 0 ? { ...d, fullAt: full ? now : prev?.meta.fullAt ?? now } : d));
  for (let i = docs.length; i < (prev?.meta.parts ?? 0); i++) tx.delete(partRef(db, key, i));
  return { version, parts: docs.length };
}

const raw = (s: { id: string; data(): Record<string, unknown> | undefined; exists?: boolean }): RawDoc => ({ id: s.id, data: s.exists === false ? undefined : s.data() });

async function loadCatalog(db: Firestore, r: Reader) {
  const [restaurants, products, batches, settings, places] = await Promise.all([
    r.query(db.collection("restaurants")),
    r.query(db.collection("products")),
    r.query(db.collection("batches")),
    r.doc(db.collection("settings").doc("public")),
    r.query(db.collection("queuePlaces").where("active", "==", true)),
  ]);
  return buildPublicCatalog({ restaurants: restaurants.docs.map(raw), products: products.docs.map(raw), batches: batches.docs.map(raw), settings: settings.data(), queuePlaces: places.docs.map(raw) });
}

async function loadReviews(db: Firestore, r: Reader) {
  const [snap, stats] = await Promise.all([
    r.query(db.collection("reviews").where("status", "==", "published").orderBy("publishedAt", "desc").limit(MAX_PUBLIC_REVIEWS)),
    r.doc(db.collection("stats").doc("reviews")),
  ]);
  return buildPublicReviews(snap.docs.map(raw), stats.data());
}

async function loadRequests(db: Firestore, r: Reader) {
  const snap = await r.query(db.collection("restaurantRequests").where("status", "in", PUBLIC_REQUEST_STATUSES));
  return buildPublicRequests(snap.docs.map(raw));
}

const LOADERS: { [K in SnapshotKey]: (db: Firestore, r: Reader) => Promise<SnapshotPayload[K]> } = { public: loadCatalog, reviews: loadReviews, requests: loadRequests };

export async function previewSnapshot<K extends SnapshotKey>(db: Firestore, key: K) {
  const payload = await LOADERS[key](db, reader(db));
  const docs = encodeSnapshot(payload, 0, new Date().toISOString());
  const bytes = docs.reduce((n, d) => n + Buffer.byteLength(JSON.stringify(d), "utf8"), 0);
  return { key, payload, parts: docs.length, bytes };
}

export type SnapshotResult = { key: SnapshotKey; version: number; mode: "rebuild" | "patch" };

const strip = ({ key, version, mode }: SnapshotResult): SnapshotResult => ({ key, version, mode });

export async function rebuildSnapshot<K extends SnapshotKey>(db: Firestore, key: K): Promise<SnapshotResult & { payload: SnapshotPayload[K] }> {
  return db.runTransaction(async (tx) => {
    const prev = await readSnapshot(db, key, tx);
    const payload = await LOADERS[key](db, reader(db, tx));
    const { version } = writeSnapshot(db, tx, key, payload, prev, true);
    return { key, version, mode: "rebuild" as const, payload };
  });
}

export async function patchCatalogSnapshot(db: Firestore, changes: CatalogChanges): Promise<SnapshotResult> {
  if (changedDocCount(changes) > SNAPSHOT_PATCH_LIMIT) return strip(await rebuildSnapshot(db, "public"));
  return db.runTransaction(async (tx) => {
    const prev = await readSnapshot(db, "public", tx);
    const r = reader(db, tx);
    if (!prev) {
      const payload = await loadCatalog(db, r);
      const { version } = writeSnapshot(db, tx, "public", payload, null, true);
      return { key: "public" as const, version, mode: "rebuild" as const };
    }
    const fetch = async (name: "restaurants" | "products" | "batches") => {
      const ids = changes[name] ?? [];
      return (await r.docs(ids.map((id) => db.collection(name).doc(id)))).map(raw);
    };
    const [restaurants, products, batches, settings, places] = await Promise.all([
      fetch("restaurants"),
      fetch("products"),
      fetch("batches"),
      changes.settings ? r.doc(db.collection("settings").doc("public")) : Promise.resolve(null),
      changes.queuePlaces ? r.query(db.collection("queuePlaces").where("active", "==", true)) : Promise.resolve(null),
    ]);
    const patch: CatalogPatch = { restaurants, products, batches };
    if (settings) patch.settings = settings.data();
    if (places) patch.queuePlaces = places.docs.map(raw);
    const { version } = writeSnapshot(db, tx, "public", patchPublicCatalog(prev.payload, patch), prev, false);
    return { key: "public" as const, version, mode: "patch" as const };
  });
}

export async function patchListSnapshot(db: Firestore, key: "reviews" | "requests", ids: string[]): Promise<SnapshotResult> {
  if (!ids.length || ids.length > SNAPSHOT_PATCH_LIMIT) return strip(await rebuildSnapshot(db, key));
  return db.runTransaction(async (tx) => {
    const prev = await readSnapshot(db, key, tx);
    const r = reader(db, tx);
    if (!prev) {
      const payload = await LOADERS[key](db, r);
      const { version } = writeSnapshot(db, tx, key, payload, null, true);
      return { key, version, mode: "rebuild" as const };
    }
    const collection = key === "reviews" ? "reviews" : "restaurantRequests";
    const docs = (await r.docs(ids.map((id) => db.collection(collection).doc(id)))).map(raw);
    if (key === "reviews") {
      const stats = await r.doc(db.collection("stats").doc("reviews"));
      const prevReviews = prev as StoredSnapshot<"reviews">;
      const { version } = writeSnapshot(db, tx, "reviews", patchPublicReviews(prevReviews.payload, docs, stats.data()), prevReviews, false);
      return { key, version, mode: "patch" as const };
    }
    const prevRequests = prev as StoredSnapshot<"requests">;
    const { version } = writeSnapshot(db, tx, "requests", patchPublicRequests(prevRequests.payload, docs), prevRequests, false);
    return { key, version, mode: "patch" as const };
  });
}

const inflight = new Map<SnapshotKey, Promise<unknown>>();

export function loadSnapshot<K extends SnapshotKey>(db: Firestore, key: K, now = Date.now()): Promise<SnapshotPayload[K]> {
  const pending = inflight.get(key) as Promise<SnapshotPayload[K]> | undefined;
  if (pending) return pending;
  const run = (async () => {
    const stored = await readSnapshot(db, key);
    if (stored && now - stored.meta.fullAt < FULL_REBUILD_MS) return stored.payload;
    try {
      return (await rebuildSnapshot(db, key)).payload;
    } catch (err) {
      if (stored) return stored.payload;
      throw err;
    }
  })();
  inflight.set(key, run);
  run.then(
    () => inflight.delete(key),
    () => inflight.delete(key),
  );
  return run;
}
