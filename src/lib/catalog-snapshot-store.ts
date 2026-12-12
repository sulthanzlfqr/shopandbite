import type { DocumentReference, Firestore, Query, Transaction } from "firebase-admin/firestore";
import {
  buildPublicCatalog,
  buildPublicRequests,
  buildPublicReviews,
  changedDocCount,
  decodeSnapshot,
  encodeSnapshot,
  isSnapshotStale,
  MAX_PUBLIC_REVIEWS,
  patchPublicCatalog,
  patchPublicRequests,
  patchPublicReviews,
  partId,
  SNAPSHOT_COLLECTION,
  SNAPSHOT_PATCH_LIMIT,
  snapshotFullAt,
  snapshotMeta,
  timeMs,
  type CatalogChanges,
  type CatalogPatch,
  type RawDoc,
  type SnapshotKey,
  type SnapshotMeta,
  type SnapshotPayload,
} from "@/lib/catalog-snapshot";
import { PUBLIC_REQUEST_STATUSES } from "@/lib/requests";
import { withDeadline } from "@/lib/deadline";

export const FULL_REBUILD_MS = 24 * 60 * 60 * 1000;
export const FALLBACK_WINDOW_MS = 10 * 60 * 1000;
export const REBUILD_LOCK_MS = 10 * 60 * 1000;
export const CLAIM_RETRY_MS = 60 * 1000;
export const SNAPSHOT_TIMEOUT_MS = 8 * 1000;
export const FALLBACK_READ_TIMEOUT_MS = 30 * 1000;

export type FullReadReason = "fallback" | "invalid" | "rebuild" | "admin" | "admin-bulk" | "script";
export type LoadOptions = { route?: string; now?: number; timeoutMs?: number };
export type SnapshotSource = "snapshot" | "rebuild" | "memory" | "fallback";

type FullReadEvent = { at: number; reason: FullReadReason; route: string };
type WriteFailure = { at: number; key: SnapshotKey; reason: string; error: string };

type State = {
  startedAt: number;
  fullReads: number;
  byReason: Partial<Record<FullReadReason, number>>;
  lastFullRead: FullReadEvent | null;
  writeFailures: number;
  lastWriteFailure: WriteFailure | null;
  fallback: Map<SnapshotKey, { payload: unknown; at: number }>;
  fallbackAttemptAt: Map<SnapshotKey, number>;
  fallbackPending: Map<SnapshotKey, Promise<unknown>>;
  claimAt: Map<SnapshotKey, number>;
  inflight: Map<SnapshotKey, Promise<unknown>>;
};

const STATE_KEY = Symbol.for("snb.catalog-snapshot.state");

function freshState(): State {
  return {
    startedAt: Date.now(),
    fullReads: 0,
    byReason: {},
    lastFullRead: null,
    writeFailures: 0,
    lastWriteFailure: null,
    fallback: new Map(),
    fallbackAttemptAt: new Map(),
    fallbackPending: new Map(),
    claimAt: new Map(),
    inflight: new Map(),
  };
}

function state(): State {
  const g = globalThis as { [STATE_KEY]?: State };
  return (g[STATE_KEY] ??= freshState());
}

export function resetSnapshotState() {
  (globalThis as { [STATE_KEY]?: State })[STATE_KEY] = freshState();
}

export type CatalogHealth = {
  startedAt: number;
  fullReads: number;
  byReason: Partial<Record<FullReadReason, number>>;
  lastFullRead: FullReadEvent | null;
  writeFailures: number;
  lastWriteFailure: WriteFailure | null;
  servingFromMemory: SnapshotKey[];
};

export function catalogHealth(): CatalogHealth {
  const s = state();
  return {
    startedAt: s.startedAt,
    fullReads: s.fullReads,
    byReason: { ...s.byReason },
    lastFullRead: s.lastFullRead,
    writeFailures: s.writeFailures,
    lastWriteFailure: s.lastWriteFailure,
    servingFromMemory: [...s.fallback.keys()],
  };
}

export function routeLabel(route?: string) {
  const clean = (route ?? "").replace(/[^A-Za-z0-9_\-/.:[\]]/g, "_").slice(0, 80);
  return clean || "unknown";
}

function noteFullRead(reason: FullReadReason, route?: string) {
  const s = state();
  const label = routeLabel(route);
  s.fullReads++;
  s.byReason[reason] = (s.byReason[reason] ?? 0) + 1;
  s.lastFullRead = { at: Date.now(), reason, route: label };
  console.info(`[catalog-full-read] reason=${reason} route=${label}`);
}

function errorText(err: unknown) {
  return (err instanceof Error ? err.message : String(err)).replace(/\s+/g, " ").slice(0, 300);
}

function noteWriteFailure(key: SnapshotKey, reason: string, err: unknown) {
  const s = state();
  const error = errorText(err);
  s.writeFailures++;
  s.lastWriteFailure = { at: Date.now(), key, reason, error };
  console.error(`[catalog-snapshot-write-failed] key=${key} reason=${reason} error=${JSON.stringify(error)}`);
}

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

export type MainMeta = SnapshotMeta & { fullAt: number; rebuildingAt: number };

export function mainMeta(data: Record<string, unknown> | undefined): MainMeta | null {
  const meta = snapshotMeta(data);
  if (!meta) return null;
  return { ...meta, fullAt: snapshotFullAt(data), rebuildingAt: timeMs(data?.rebuildingAt) };
}

export type StoredSnapshot<K extends SnapshotKey> = { payload: SnapshotPayload[K]; meta: MainMeta };

type Inspection<K extends SnapshotKey> = { state: "missing"; version: null } | { state: "invalid"; version: number | null } | { state: "ok"; snap: StoredSnapshot<K> };

export const READ_ATTEMPTS = 3;

async function inspectOnce<K extends SnapshotKey>(db: Firestore, key: K, tx?: Transaction): Promise<Inspection<K> & { torn?: boolean }> {
  const r = reader(db, tx);
  const main = await r.doc(partRef(db, key, 0));
  if (!main.exists) return { state: "missing", version: null };
  const data = main.data();
  const meta = mainMeta(data);
  if (!meta) return { state: "invalid", version: null };
  const rest = meta.parts > 1 ? await r.docs(Array.from({ length: meta.parts - 1 }, (_, i) => partRef(db, key, i + 1))) : [];
  const decoded = decodeSnapshot<SnapshotPayload[K]>(data, rest.map((s) => s.data()));
  if (decoded) return { state: "ok", snap: { payload: decoded.payload, meta } };
  const torn = rest.some((s) => !s.exists || s.data()?.version !== meta.version);
  return { state: "invalid", version: meta.version, torn };
}

async function inspectSnapshot<K extends SnapshotKey>(db: Firestore, key: K, tx?: Transaction): Promise<Inspection<K>> {
  let found = await inspectOnce(db, key, tx);
  for (let i = 1; !tx && i < READ_ATTEMPTS && found.state === "invalid" && found.torn; i++) found = await inspectOnce(db, key);
  if (found.state === "invalid" && found.torn) console.error(`[catalog-snapshot-torn-read] key=${key} version=${found.version}`);
  return found.state === "invalid" ? { state: "invalid", version: found.version } : found;
}

export async function readSnapshot<K extends SnapshotKey>(db: Firestore, key: K, tx?: Transaction): Promise<StoredSnapshot<K> | null> {
  const found = await inspectSnapshot(db, key, tx);
  return found.state === "ok" ? found.snap : null;
}

export async function readSnapshotMeta(db: Firestore, key: SnapshotKey, tx?: Transaction): Promise<MainMeta | null> {
  const main = await reader(db, tx).doc(partRef(db, key, 0));
  return main.exists ? mainMeta(main.data()) : null;
}

function writeSnapshot<K extends SnapshotKey>(db: Firestore, tx: Transaction, key: K, payload: SnapshotPayload[K], prev: MainMeta | null, full: boolean) {
  const version = (prev?.version ?? 0) + 1;
  const now = Date.now();
  const docs = encodeSnapshot(payload, version, new Date(now).toISOString());
  const head = full ? { fullAt: now } : { fullAt: prev?.fullAt || now, ...(prev?.rebuildingAt ? { rebuildingAt: prev.rebuildingAt } : {}) };
  docs.forEach((d, i) => tx.set(partRef(db, key, i), i === 0 ? { ...d, ...head } : d));
  for (let i = docs.length; i < (prev?.parts ?? 0); i++) tx.delete(partRef(db, key, i));
  return { version, parts: docs.length };
}

const raw = (s: { id: string; data(): Record<string, unknown> | undefined; exists?: boolean }): RawDoc => ({ id: s.id, data: s.exists === false ? undefined : s.data() });

type LoadContext = { reason: FullReadReason; route?: string };

async function loadCatalog(db: Firestore, r: Reader, ctx: LoadContext) {
  noteFullRead(ctx.reason, ctx.route);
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

const LOADERS: { [K in SnapshotKey]: (db: Firestore, r: Reader, ctx: LoadContext) => Promise<SnapshotPayload[K]> } = { public: loadCatalog, reviews: loadReviews, requests: loadRequests };

export async function previewSnapshot<K extends SnapshotKey>(db: Firestore, key: K, route = "script") {
  const payload = await LOADERS[key](db, reader(db), { reason: "script", route });
  const docs = encodeSnapshot(payload, 0, new Date().toISOString());
  const bytes = docs.reduce((n, d) => n + Buffer.byteLength(JSON.stringify(d), "utf8"), 0);
  return { key, payload, parts: docs.length, bytes };
}

async function commitFull<K extends SnapshotKey>(db: Firestore, key: K, payload: SnapshotPayload[K], expected: number | null) {
  return db.runTransaction(async (tx) => {
    const cur = await readSnapshotMeta(db, key, tx);
    if ((cur?.version ?? null) !== expected) return null;
    return writeSnapshot(db, tx, key, payload, cur, true);
  });
}

export type SnapshotResult = { key: SnapshotKey; version: number; mode: "rebuild" | "patch" };

const strip = ({ key, version, mode }: SnapshotResult): SnapshotResult => ({ key, version, mode });

export type RebuildOptions = { reason?: FullReadReason; route?: string; attempts?: number };

export async function rebuildSnapshot<K extends SnapshotKey>(db: Firestore, key: K, opts: RebuildOptions = {}): Promise<SnapshotResult & { payload: SnapshotPayload[K] }> {
  const reason = opts.reason ?? "admin";
  const attempts = Math.max(1, opts.attempts ?? 2);
  for (let i = 0; i < attempts; i++) {
    const start = await readSnapshotMeta(db, key);
    const payload = await LOADERS[key](db, reader(db), { reason, route: opts.route });
    let out: { version: number } | null;
    try {
      out = await commitFull(db, key, payload, start?.version ?? null);
    } catch (err) {
      noteWriteFailure(key, reason, err);
      if (!start) state().fallback.set(key, { payload, at: Date.now() });
      throw err;
    }
    if (out) {
      state().fallback.delete(key);
      return { key, version: out.version, mode: "rebuild", payload };
    }
  }
  throw new Error(`Snapshot ${key} berubah selama dibangun ulang, coba lagi`);
}

export async function claimScheduledRebuild(db: Firestore, key: SnapshotKey, now = Date.now()): Promise<boolean> {
  const ref = partRef(db, key, 0);
  try {
    return await db.runTransaction(
      async (tx) => {
        const meta = await readSnapshotMeta(db, key, tx);
        if (!meta || !isSnapshotStale(meta.fullAt, FULL_REBUILD_MS, now)) return false;
        if (meta.rebuildingAt && Math.abs(now - meta.rebuildingAt) < REBUILD_LOCK_MS) return false;
        tx.update(ref, { rebuildingAt: now });
        return true;
      },
      { maxAttempts: 3 },
    );
  } catch {
    return false;
  }
}

type Resolved<K extends SnapshotKey> = { payload: SnapshotPayload[K]; version: number; source: SnapshotSource };

async function scheduledRebuild<K extends SnapshotKey>(db: Firestore, key: K, stored: StoredSnapshot<K>, opts: LoadOptions, now: number): Promise<Resolved<K>> {
  const keep: Resolved<K> = { payload: stored.payload, version: stored.meta.version, source: "snapshot" };
  const s = state();
  const last = s.claimAt.get(key);
  if (last !== undefined && Math.abs(now - last) < CLAIM_RETRY_MS) return keep;
  s.claimAt.set(key, now);
  if (stored.meta.rebuildingAt && Math.abs(now - stored.meta.rebuildingAt) < REBUILD_LOCK_MS) return keep;
  if (!(await claimScheduledRebuild(db, key, now))) return keep;
  try {
    const res = await rebuildSnapshot(db, key, { reason: "rebuild", route: opts.route, attempts: 1 });
    return { payload: res.payload, version: res.version, source: "rebuild" };
  } catch (err) {
    console.error(`[catalog-snapshot-rebuild-skipped] key=${key} error=${JSON.stringify(errorText(err))}`);
    return keep;
  }
}

export async function resolveSnapshot<K extends SnapshotKey>(db: Firestore, key: K, opts: LoadOptions = {}): Promise<Resolved<K>> {
  const now = opts.now ?? Date.now();
  const s = state();
  const found = await inspectSnapshot(db, key);
  if (found.state === "ok") {
    s.fallback.delete(key);
    const { snap } = found;
    if (!isSnapshotStale(snap.meta.fullAt, FULL_REBUILD_MS, now)) return { payload: snap.payload, version: snap.meta.version, source: "snapshot" };
    return scheduledRebuild(db, key, snap, opts, now);
  }
  const pending = s.fallbackPending.get(key) as Promise<Resolved<K>> | undefined;
  if (pending) return pending;
  const mem = s.fallback.get(key) as { payload: SnapshotPayload[K]; at: number } | undefined;
  if (mem && now - mem.at < FALLBACK_WINDOW_MS) return { payload: mem.payload, version: 0, source: "memory" };
  const tried = s.fallbackAttemptAt.get(key);
  if (tried !== undefined && now - tried < FALLBACK_WINDOW_MS) {
    if (mem) return { payload: mem.payload, version: 0, source: "memory" };
    throw new Error(`Snapshot ${key} belum ada dan baca penuh terakhir gagal, dicoba lagi setelah ${Math.ceil((FALLBACK_WINDOW_MS - (now - tried)) / 1000)} detik`);
  }
  s.fallbackAttemptAt.set(key, now);
  const reason: FullReadReason = found.state === "missing" ? "fallback" : "invalid";
  const run = withDeadline(fallbackRead(db, key, reason, found.version, opts.route, now), FALLBACK_READ_TIMEOUT_MS, `baca penuh ${key}`);
  s.fallbackPending.set(key, run);
  run.then(
    () => s.fallbackPending.delete(key),
    () => s.fallbackPending.delete(key),
  );
  return run;
}

async function fallbackRead<K extends SnapshotKey>(db: Firestore, key: K, reason: FullReadReason, expected: number | null, route: string | undefined, now: number): Promise<Resolved<K>> {
  const s = state();
  const payload = await LOADERS[key](db, reader(db), { reason, route });
  s.fallback.set(key, { payload, at: now });
  try {
    const out = await commitFull(db, key, payload, expected);
    if (out) {
      s.fallback.delete(key);
      return { payload, version: out.version, source: "fallback" };
    }
  } catch (err) {
    noteWriteFailure(key, reason, err);
  }
  return { payload, version: 0, source: "fallback" };
}

export function loadSnapshot<K extends SnapshotKey>(db: Firestore, key: K, opts: LoadOptions = {}): Promise<SnapshotPayload[K]> {
  const s = state();
  const pending = s.inflight.get(key) as Promise<SnapshotPayload[K]> | undefined;
  if (pending) return pending;
  const run = withDeadline(resolveSnapshot(db, key, opts), opts.timeoutMs ?? SNAPSHOT_TIMEOUT_MS, `snapshot ${key}`).then((r) => r.payload);
  s.inflight.set(key, run);
  run.then(
    () => s.inflight.delete(key),
    () => s.inflight.delete(key),
  );
  return run;
}

async function patchWith<K extends SnapshotKey>(db: Firestore, key: K, opts: LoadOptions, compute: (base: SnapshotPayload[K], r: Reader) => Promise<SnapshotPayload[K]>): Promise<SnapshotResult> {
  const attempt = () =>
    db.runTransaction(async (tx) => {
      const prev = await readSnapshot(db, key, tx);
      if (!prev) return null;
      const payload = await compute(prev.payload, reader(db, tx));
      const { version } = writeSnapshot(db, tx, key, payload, prev.meta, false);
      return { key, version, mode: "patch" as const };
    });
  const first = await attempt();
  if (first) return first;
  const resolved = await resolveSnapshot(db, key, opts);
  if (resolved.source === "fallback" && resolved.version > 0) return { key, version: resolved.version, mode: "rebuild" };
  const second = await attempt();
  if (second) return second;
  const mem = state().fallback.get(key) as { payload: SnapshotPayload[K]; at: number } | undefined;
  if (mem) mem.payload = await compute(mem.payload, reader(db));
  return { key, version: 0, mode: "patch" };
}

export async function patchCatalogSnapshot(db: Firestore, changes: CatalogChanges, opts: LoadOptions = {}): Promise<SnapshotResult> {
  if (changedDocCount(changes) > SNAPSHOT_PATCH_LIMIT) return strip(await rebuildSnapshot(db, "public", { reason: "admin-bulk", route: opts.route }));
  return patchWith(db, "public", opts, async (base, r) => {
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
    return patchPublicCatalog(base, patch);
  });
}

export async function patchListSnapshot(db: Firestore, key: "reviews" | "requests", ids: string[], opts: LoadOptions = {}): Promise<SnapshotResult> {
  if (!ids.length || ids.length > SNAPSHOT_PATCH_LIMIT) return strip(await rebuildSnapshot(db, key, { reason: "admin", route: opts.route }));
  const collection = key === "reviews" ? "reviews" : "restaurantRequests";
  if (key === "reviews") {
    return patchWith(db, "reviews", opts, async (base, r) => {
      const docs = (await r.docs(ids.map((id) => db.collection(collection).doc(id)))).map(raw);
      const stats = await r.doc(db.collection("stats").doc("reviews"));
      return patchPublicReviews(base, docs, stats.data());
    });
  }
  return patchWith(db, "requests", opts, async (base, r) => {
    const docs = (await r.docs(ids.map((id) => db.collection(collection).doc(id)))).map(raw);
    return patchPublicRequests(base, docs);
  });
}
