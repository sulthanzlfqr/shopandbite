import "server-only";

import { FieldValue, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { toLocalIso } from "@/lib/data/convert";
import { buildImportWrites, buildUndo, IMPORT_ACTION, latestImport, matchRestaurant, snapshotOf, UNDO_ACTION, type ImportDecisions, type ImportSnapshot, type ImportSummary } from "@/lib/menu-import/plan";
import { parseMenuImport, issueText } from "@/lib/menu-import/schema";
import { loadSnapshot } from "@/lib/server/catalog-snapshot";
import { HttpError } from "@/lib/server/orders";
import { AUDIT_COLLECTION } from "@/lib/test-orders";
import type { Batch, Product, Restaurant } from "@/lib/types";

const MAX_WRITES = 480;
const ID_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";

function randomId(prefix: string) {
  let out = "";
  for (let i = 0; i < 4; i++) out += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return `${prefix}${Date.now().toString(36)}${out}`;
}

function withDeletes(set: DocumentData, unset: string[]) {
  const out: DocumentData = { ...set };
  for (const f of unset) out[f] = FieldValue.delete();
  return out;
}

export type ApplyInput = { data: unknown; targetRestaurantId: string | null; decisions: ImportDecisions };
export type ImportChanges = { restaurants: string[]; products: string[]; batches: string[] };
export type ApplyResult = { restaurantId: string; restaurantName: string; summary: ImportSummary; logId: string; changes: ImportChanges };

export async function applyMenuImport(db: Firestore, input: ApplyInput, by: string): Promise<ApplyResult> {
  const parsed = parseMenuImport(input.data);
  if (!parsed.ok) throw new HttpError(400, `JSON gak valid: ${parsed.errors.slice(0, 3).map(issueText).join("; ")}`);
  const data = parsed.data;
  const logRef = db.collection(AUDIT_COLLECTION).doc();
  const now = new Date();
  const listed = (await loadSnapshot(db, "public", { route: "/api/admin/menu-import" })).restaurants;
  return db.runTransaction(async (tx) => {
    const [bs, top] = await Promise.all([tx.get(db.collection("batches").where("status", "==", "open")), tx.get(db.collection("products").orderBy("position", "desc").limit(1))]);
    const batches = bs.docs.map((d) => ({ ...d.data(), id: d.id }) as Batch);
    let restaurants = listed;
    let match = matchRestaurant(data, { restaurants, products: [], batches, targetRestaurantId: input.targetRestaurantId });
    const fetched = new Set<string>();
    while (match.restaurant && !fetched.has(match.restaurant.id) && fetched.size < 3) {
      const id = match.restaurant.id;
      fetched.add(id);
      const fresh = await tx.get(db.collection("restaurants").doc(id));
      restaurants = fresh.exists ? restaurants.map((r) => (r.id === id ? ({ ...fresh.data(), id } as Restaurant) : r)) : restaurants.filter((r) => r.id !== id);
      match = matchRestaurant(data, { restaurants, products: [], batches, targetRestaurantId: input.targetRestaurantId });
    }
    if (match.restaurant && !fetched.has(match.restaurant.id)) throw new HttpError(409, "Data resto berubah saat import. Coba lagi ya.");
    const owned = match.restaurant ? await tx.get(db.collection("products").where("restaurantId", "==", match.restaurant.id)) : null;
    const byId = new Map<string, Product>();
    for (const d of [...top.docs, ...(owned?.docs ?? [])]) byId.set(d.id, { ...d.data(), id: d.id } as Product);
    const products = [...byId.values()];
    const built = buildImportWrites(data, { restaurants, products, batches, targetRestaurantId: input.targetRestaurantId }, input.decisions, { newId: randomId, today: toLocalIso(now).slice(0, 10) });
    if ("error" in built) throw new HttpError(400, built.error);
    const { writes } = built;
    const total = writes.products.length + writes.batchIds.length + 2;
    if (total > MAX_WRITES) throw new HttpError(400, `Terlalu banyak perubahan sekaligus (${total}). Pecah JSON jadi beberapa bagian.`);

    if (writes.restaurant) {
      const ref = db.collection("restaurants").doc(writes.restaurant.id);
      if (writes.restaurant.isNew) tx.set(ref, writes.restaurant.data);
      else tx.update(ref, writes.restaurant.data);
    }
    for (const p of writes.products) {
      const ref = db.collection("products").doc(p.id);
      if (p.isNew) tx.set(ref, p.data);
      else tx.update(ref, p.data);
    }
    for (const id of writes.batchIds) tx.update(db.collection("batches").doc(id), { restaurantIds: FieldValue.arrayUnion(writes.restaurantId), updatedAt: FieldValue.serverTimestamp() });
    tx.set(logRef, {
      action: IMPORT_ACTION,
      restaurantId: writes.restaurantId,
      restaurantName: writes.restaurantName,
      mode: data.mode,
      by,
      at: toLocalIso(now),
      atMs: now.getTime(),
      createdAt: FieldValue.serverTimestamp(),
      summary: writes.summary,
      snapshot: snapshotOf(writes),
      undone: false,
    });
    const changes = { restaurants: writes.restaurant ? [writes.restaurantId] : [], products: writes.products.map((p) => p.id), batches: writes.batchIds };
    return { restaurantId: writes.restaurantId, restaurantName: writes.restaurantName, summary: writes.summary, logId: logRef.id, changes };
  });
}

export type LastImport = { id: string; restaurantId: string; restaurantName: string; at: string; by: string; mode: string; summary: ImportSummary; undone: boolean };

async function importLogs(db: Firestore, restaurantId: string) {
  const snap = await db.collection(AUDIT_COLLECTION).where("restaurantId", "==", restaurantId).where("action", "==", IMPORT_ACTION).orderBy("atMs", "desc").limit(1).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as DocumentData & { id: string });
}

export async function lastMenuImport(db: Firestore, restaurantId: string): Promise<LastImport | null> {
  const last = latestImport(await importLogs(db, restaurantId), restaurantId);
  if (!last) return null;
  return {
    id: last.id,
    restaurantId,
    restaurantName: String(last.restaurantName ?? ""),
    at: String(last.at ?? ""),
    by: String(last.by ?? ""),
    mode: String(last.mode ?? "merge"),
    summary: last.summary as ImportSummary,
    undone: last.undone === true,
  };
}

export async function undoLastMenuImport(db: Firestore, restaurantId: string, by: string) {
  const last = latestImport(await importLogs(db, restaurantId), restaurantId);
  if (!last) throw new HttpError(404, "Belum ada import untuk resto ini.");
  const logRef = db.collection(AUDIT_COLLECTION).doc(last.id);
  const now = new Date();
  return db.runTransaction(async (tx) => {
    const logSnap = await tx.get(logRef);
    const log = logSnap.data();
    if (!log || log.undone === true) throw new HttpError(409, "Import terakhir sudah dibatalkan.");
    const undo = buildUndo(log.snapshot as ImportSnapshot);
    const productRefs = undo.products.map((p) => db.collection("products").doc(p.id));
    const restaurantRef = db.collection("restaurants").doc(undo.restaurantId);
    const batchRefs = undo.batchIds.map((id) => db.collection("batches").doc(id));
    const snaps = await tx.getAll(restaurantRef, ...productRefs, ...batchRefs);
    const restaurantSnap = snaps[0];
    const productSnaps = snaps.slice(1, 1 + productRefs.length);
    const batchSnaps = snaps.slice(1 + productRefs.length);
    if (undo.restaurant && restaurantSnap.exists) tx.update(restaurantRef, withDeletes(undo.restaurant.set, undo.restaurant.unset));
    let restored = 0;
    undo.products.forEach((p, i) => {
      if (!productSnaps[i]?.exists) return;
      tx.update(productRefs[i], withDeletes(p.set, p.unset));
      restored++;
    });
    batchRefs.forEach((ref, i) => {
      if (batchSnaps[i]?.exists) tx.update(ref, { restaurantIds: FieldValue.arrayRemove(undo.restaurantId), updatedAt: FieldValue.serverTimestamp() });
    });
    tx.update(logRef, { undone: true, undoneBy: by, undoneAt: toLocalIso(now) });
    tx.set(db.collection(AUDIT_COLLECTION).doc(), { action: UNDO_ACTION, restaurantId: undo.restaurantId, importId: last.id, by, at: toLocalIso(now), atMs: now.getTime(), createdAt: FieldValue.serverTimestamp(), restored });
    const changes = { restaurants: undo.restaurant && restaurantSnap.exists ? [undo.restaurantId] : [], products: undo.products.filter((_, i) => productSnaps[i]?.exists).map((p) => p.id), batches: undo.batchIds.filter((_, i) => batchSnaps[i]?.exists) };
    return { restored, restaurantId: undo.restaurantId, changes };
  });
}
