import { AUDIT_COLLECTION as AUDIT } from "../test-orders";
import type { Batch, Product, Restaurant } from "../types";
import { buildImportWrites, buildUndo, IMPORT_ACTION, latestImport, matchRestaurant, snapshotOf, UNDO_ACTION, type ImportDecisions, type ImportSnapshot, type ImportSummary } from "./plan";
import { issueText, parseMenuImport } from "./schema";

export const CHUNK_OPS = 450;
export const SNAPSHOT_PART_BYTES = 700_000;
export const MAX_IMPORT_OPS = 2000;
export const IMPORT_LOG_FIELDS = ["action", "restaurantId", "restaurantName", "mode", "by", "at", "atMs", "summary", "undone", "status", "appliedProducts", "totalProducts"] as const;

type Doc = Record<string, unknown>;

export type FieldOp = { __fieldOp: "delete" } | { __fieldOp: "serverTime" } | { __fieldOp: "arrayUnion" | "arrayRemove"; value: string };

export const DELETE_FIELD: FieldOp = { __fieldOp: "delete" };
export const SERVER_TIME: FieldOp = { __fieldOp: "serverTime" };
export const arrayUnion = (value: string): FieldOp => ({ __fieldOp: "arrayUnion", value });
export const arrayRemove = (value: string): FieldOp => ({ __fieldOp: "arrayRemove", value });

export function isFieldOp(value: unknown): value is FieldOp {
  return !!value && typeof value === "object" && "__fieldOp" in value;
}

export type WriteOp = { type: "create" | "set" | "update"; path: string; data: Doc; ifVersion?: string };

export type StoredLog = Doc & { id: string; version: string; snapshot?: ImportSnapshot };

export type ImportStore = {
  restaurants(): Promise<Restaurant[]>;
  products(restaurantId: string): Promise<Product[]>;
  minProductPosition(): Promise<number>;
  openBatches(): Promise<Batch[]>;
  exists(path: string): Promise<boolean>;
  existing(paths: string[]): Promise<Set<string>>;
  importLogs(restaurantId: string): Promise<(Doc & { id: string })[]>;
  readLog(id: string): Promise<StoredLog | null>;
  commit(ops: WriteOp[]): Promise<void>;
  isConflict(err: unknown): boolean;
};

export type LastImport = { id: string; restaurantId: string; restaurantName: string; at: string; by: string; mode: string; summary: ImportSummary; undone: boolean; partial: boolean };

export type ApplyInput = { data: unknown; targetRestaurantId: string | null; decisions: ImportDecisions; importId: string };
export type ApplyResult = { restaurantId: string; restaurantName: string; summary: ImportSummary; logId: string; last: LastImport };
export type ApplyDeps = { now: Date; at: (d: Date) => string; newId: (prefix: string) => string; revalidate: () => void };

export class ImportError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const IMPORT_ID = /^[A-Za-z0-9_-]{8,80}$/;

export function isImportId(value: unknown): value is string {
  return typeof value === "string" && IMPORT_ID.test(value);
}

export function importLogId(importId: string) {
  return `menu-import-${importId}`;
}

export function chunkProducts(productCount: number, firstCapacity: number, capacity: number) {
  const ends: number[] = [];
  let done = Math.min(productCount, Math.max(0, firstCapacity));
  ends.push(done);
  while (done < productCount) {
    done = Math.min(productCount, done + capacity);
    ends.push(done);
  }
  return ends;
}

export function splitSnapshot<T>(items: T[], maxBytes = SNAPSHOT_PART_BYTES): T[][] {
  const parts: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const item of items) {
    const bytes = JSON.stringify(item).length + 1;
    if (current.length && size + bytes > maxBytes) {
      parts.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += bytes;
  }
  if (current.length) parts.push(current);
  return parts;
}

function withUnset(data: Doc, unset: string[]) {
  const out: Doc = { ...data };
  for (const f of unset) out[f] = DELETE_FIELD;
  return out;
}

export function toLastImport(log: Doc & { id: string }, restaurantId: string): LastImport {
  return {
    id: log.id,
    restaurantId,
    restaurantName: String(log.restaurantName ?? ""),
    at: String(log.at ?? ""),
    by: String(log.by ?? ""),
    mode: String(log.mode ?? "merge"),
    summary: log.summary as ImportSummary,
    undone: log.undone === true,
    partial: log.status === "applying",
  };
}

export type ImportPlanOps = { chunks: WriteOp[][]; logId: string; restaurantId: string; restaurantName: string; summary: ImportSummary; log: Doc; productWrites: number };

export async function planMenuImport(store: ImportStore, input: ApplyInput, by: string, deps: Omit<ApplyDeps, "revalidate">): Promise<ImportPlanOps> {
  const parsed = parseMenuImport(input.data);
  if (!parsed.ok) throw new ImportError(400, `JSON gak valid: ${parsed.errors.slice(0, 3).map(issueText).join("; ")}`);
  const data = parsed.data;
  const logId = importLogId(input.importId);
  const logPath = `${AUDIT}/${logId}`;
  const [restaurants, duplicate, minPosition] = await Promise.all([store.restaurants(), store.exists(logPath), store.minProductPosition()]);
  if (duplicate) throw new ImportError(409, "Import ini sudah diterapkan sebelumnya, gak diproses ulang.");
  const match = matchRestaurant(data, { restaurants, products: [], batches: [], targetRestaurantId: input.targetRestaurantId });
  if (match.error) throw new ImportError(400, match.error);
  const existing = match.restaurant;
  const [products, batches] = await Promise.all([
    existing ? store.products(existing.id) : Promise.resolve([] as Product[]),
    !existing && input.decisions.addToBatches ? store.openBatches() : Promise.resolve([] as Batch[]),
  ]);
  const built = buildImportWrites(data, { restaurants, products, batches, targetRestaurantId: input.targetRestaurantId, productPosition: Math.min(0, minPosition) - 1 }, input.decisions, { newId: deps.newId, today: deps.at(deps.now).slice(0, 10) });
  if ("error" in built) throw new ImportError(400, built.error);
  const { writes } = built;

  const head: WriteOp[] = [];
  if (writes.restaurant) {
    const path = `restaurants/${writes.restaurant.id}`;
    if (writes.restaurant.isNew) head.push({ type: "create", path, data: writes.restaurant.data });
    else head.push({ type: "update", path, data: withUnset(writes.restaurant.data, []) });
  }
  for (const id of writes.batchIds) head.push({ type: "update", path: `batches/${id}`, data: { restaurantIds: arrayUnion(writes.restaurantId), updatedAt: SERVER_TIME } });
  const productOps: WriteOp[] = writes.products.map((p) => (p.isNew ? { type: "create", path: `products/${p.id}`, data: p.data } : { type: "update", path: `products/${p.id}`, data: p.data }));
  const total = head.length + productOps.length;
  if (total > MAX_IMPORT_OPS) throw new ImportError(400, `Terlalu banyak perubahan sekaligus (${total}). Pecah JSON jadi beberapa bagian.`);

  const snapshot = snapshotOf(writes);
  const parts = JSON.stringify(snapshot).length > SNAPSHOT_PART_BYTES ? splitSnapshot(snapshot.products) : null;
  const partOps: WriteOp[] = (parts ?? []).map((products, i) => ({ type: "set", path: `${logPath}/parts/${i}`, data: { products } }));
  const ends = chunkProducts(productOps.length, CHUNK_OPS - 1 - partOps.length - head.length, CHUNK_OPS - 1);
  if (CHUNK_OPS - 1 - partOps.length - head.length < 0) throw new ImportError(400, "Terlalu banyak perubahan resto sekaligus. Pecah JSON jadi beberapa bagian.");
  const log: Doc = {
    action: IMPORT_ACTION,
    restaurantId: writes.restaurantId,
    restaurantName: writes.restaurantName,
    mode: data.mode,
    by,
    at: deps.at(deps.now),
    atMs: deps.now.getTime(),
    createdAt: SERVER_TIME,
    summary: writes.summary,
    snapshot: parts ? { ...snapshot, products: [] } : snapshot,
    ...(parts ? { snapshotParts: parts.length } : {}),
    totalProducts: productOps.length,
    undone: false,
  };
  const chunks: WriteOp[][] = [];
  let start = 0;
  ends.forEach((end, i) => {
    const last = i === ends.length - 1;
    const progress = { appliedProducts: end, status: last ? "done" : "applying" };
    const slice = productOps.slice(start, end);
    if (i === 0) chunks.push([{ type: "create", path: logPath, data: { ...log, ...progress } }, ...partOps, ...head, ...slice]);
    else chunks.push([...slice, { type: "update", path: logPath, data: progress }]);
    start = end;
  });
  return { chunks, logId, restaurantId: writes.restaurantId, restaurantName: writes.restaurantName, summary: writes.summary, log, productWrites: productOps.length };
}

export async function applyMenuImport(store: ImportStore, input: ApplyInput, by: string, deps: ApplyDeps): Promise<ApplyResult> {
  const plan = await planMenuImport(store, input, by, deps);
  let committed = 0;
  let applied = 0;
  try {
    for (const ops of plan.chunks) {
      await store.commit(ops);
      committed++;
      applied = Number(ops.find((o) => o.path === `${AUDIT}/${plan.logId}`)?.data.appliedProducts ?? applied);
    }
  } catch (err) {
    if (committed > 0) {
      deps.revalidate();
      throw new ImportError(500, `Import berhenti di tengah: ${applied} dari ${plan.productWrites} menu sudah tersimpan dan tercatat. Klik "Batalkan import terakhir" untuk mengembalikannya, lalu coba lagi.`);
    }
    if (store.isConflict(err)) throw new ImportError(409, "Import ini sudah diterapkan sebelumnya, gak diproses ulang.");
    throw new ImportError(500, "Gagal menerapkan import. Gak ada yang berubah, coba lagi ya.");
  }
  deps.revalidate();
  const last = toLastImport({ ...plan.log, id: plan.logId, status: "done" }, plan.restaurantId);
  return { restaurantId: plan.restaurantId, restaurantName: plan.restaurantName, summary: plan.summary, logId: plan.logId, last };
}

export async function lastMenuImport(store: ImportStore, restaurantId: string): Promise<LastImport | null> {
  const last = latestImport(await store.importLogs(restaurantId), restaurantId);
  return last ? toLastImport(last, restaurantId) : null;
}

export async function undoLastMenuImport(store: ImportStore, restaurantId: string, by: string, deps: ApplyDeps) {
  const latest = latestImport(await store.importLogs(restaurantId), restaurantId);
  if (!latest) throw new ImportError(404, "Belum ada import untuk resto ini.");
  const log = await store.readLog(latest.id);
  if (!log || !log.snapshot) throw new ImportError(404, "Catatan import gak ketemu.");
  if (log.undone === true) throw new ImportError(409, "Import terakhir sudah dibatalkan.");
  const applied = typeof log.appliedProducts === "number" ? log.appliedProducts : log.snapshot.products.length;
  const undo = buildUndo({ ...log.snapshot, products: log.snapshot.products.slice(0, applied) });
  const restaurantPath = `restaurants/${undo.restaurantId}`;
  const productPaths = undo.products.map((p) => `products/${p.id}`);
  const batchPaths = undo.batchIds.map((id) => `batches/${id}`);
  const found = await store.existing([restaurantPath, ...productPaths, ...batchPaths]);
  const ops: WriteOp[] = [];
  if (undo.restaurant && found.has(restaurantPath)) ops.push({ type: "update", path: restaurantPath, data: withUnset(undo.restaurant.set, undo.restaurant.unset) });
  let restored = 0;
  undo.products.forEach((p, i) => {
    if (!found.has(productPaths[i])) return;
    ops.push({ type: "update", path: productPaths[i], data: withUnset(p.set, p.unset) });
    restored++;
  });
  batchPaths.forEach((path) => {
    if (found.has(path)) ops.push({ type: "update", path, data: { restaurantIds: arrayRemove(undo.restaurantId), updatedAt: SERVER_TIME } });
  });
  const at = deps.at(deps.now);
  const closing: WriteOp[] = [
    { type: "update", path: `${AUDIT}/${log.id}`, data: { undone: true, undoneBy: by, undoneAt: at }, ifVersion: log.version },
    { type: "set", path: `${AUDIT}/${deps.newId("undo-")}`, data: { action: UNDO_ACTION, restaurantId: undo.restaurantId, importId: log.id, by, at, atMs: deps.now.getTime(), createdAt: SERVER_TIME, restored } },
  ];
  const chunks: WriteOp[][] = [];
  for (let i = 0; i < ops.length; i += CHUNK_OPS) chunks.push(ops.slice(i, i + CHUNK_OPS));
  if (!chunks.length || chunks[chunks.length - 1].length + closing.length > CHUNK_OPS) chunks.push([]);
  chunks[chunks.length - 1].push(...closing);
  let committed = 0;
  try {
    for (const c of chunks) {
      await store.commit(c);
      committed++;
    }
  } catch (err) {
    if (committed > 0) deps.revalidate();
    if (store.isConflict(err)) throw new ImportError(409, "Import terakhir sudah dibatalkan.");
    throw new ImportError(500, committed > 0 ? "Pembatalan berhenti di tengah. Coba klik batalkan lagi, perubahan yang sudah dikembalikan aman diulang." : "Gagal membatalkan import. Coba lagi ya.");
  }
  deps.revalidate();
  return { restored, restaurantId: undo.restaurantId };
}
