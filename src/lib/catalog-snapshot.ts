import { plainDoc, type CatalogData } from "./catalog-data";
import { parsePaymentSettings } from "./payment-settings";
import { byPosition } from "./positions";
import { queuePlaceFromDoc } from "./queue-place-doc";
import { publicRequest, requestFromDoc, type RequestRow } from "./request-doc";
import { PUBLIC_REQUEST_STATUSES } from "./requests";
import { reviewFromDoc, statsFromDoc } from "./review-doc";
import type { Batch, Product, QueuePlace, Restaurant, Review, ReviewStats } from "./types";

export const SNAPSHOT_COLLECTION = "catalog";
export const SNAPSHOT_SCHEMA = 1;
export const SNAPSHOT_CHUNK_CHARS = 250_000;
export const SNAPSHOT_PATCH_LIMIT = 150;
export const MAX_PUBLIC_REVIEWS = 1000;
export const INTERNAL_FIELDS = ["updatedAt", "updatedBy", "createdBy", "importId", "notifiedAt"] as const;

export type SnapshotKey = "public" | "reviews" | "requests";
export const SNAPSHOT_KEYS: SnapshotKey[] = ["public", "reviews", "requests"];

export type PublicCatalog = CatalogData & { queuePlaces: QueuePlace[] };
export type PublicReviews = { reviews: Review[]; stats: ReviewStats };
export type PublicRequests = { requests: RequestRow[] };
export type SnapshotPayload = { public: PublicCatalog; reviews: PublicReviews; requests: PublicRequests };

export type SnapshotDoc = { schema: number; version: number; index: number; data: string; parts?: number; builtAt?: string };
export type SnapshotMeta = { version: number; builtAt: string; parts: number };

export type RawDoc = { id: string; data: Record<string, unknown> | undefined };

export function partId(key: SnapshotKey, index: number) {
  return index === 0 ? key : `${key}~${index}`;
}

export function splitChunks(json: string, size = SNAPSHOT_CHUNK_CHARS) {
  const out: string[] = [];
  let start = 0;
  while (start < json.length) {
    let end = Math.min(start + size, json.length);
    const last = json.charCodeAt(end - 1);
    if (end < json.length && end - start > 1 && last >= 0xd800 && last <= 0xdbff) end--;
    out.push(json.slice(start, end));
    start = end;
  }
  return out.length ? out : [""];
}

export function partCount(json: string) {
  return splitChunks(json).length;
}

export function encodeSnapshot(payload: unknown, version: number, builtAt: string): SnapshotDoc[] {
  const chunks = splitChunks(JSON.stringify(payload));
  const parts = chunks.length;
  return chunks.map((data, index) => (index === 0 ? { schema: SNAPSHOT_SCHEMA, version, index, data, parts, builtAt } : { schema: SNAPSHOT_SCHEMA, version, index, data }));
}

const SECONDS_CUTOFF = 1e11;
const FUTURE_SLACK_MS = 60 * 60 * 1000;

export function timeMs(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? (value < SECONDS_CUTOFF ? value * 1000 : value) : 0;
  if (typeof value === "string") {
    if (/^\d+(\.\d+)?$/.test(value.trim())) return timeMs(Number(value));
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : 0;
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : 0;
  if (value && typeof value === "object") {
    const v = value as { toMillis?: unknown; seconds?: unknown; _seconds?: unknown; nanoseconds?: unknown; _nanoseconds?: unknown };
    if (typeof v.toMillis === "function") return timeMs((v.toMillis as () => number).call(value));
    const seconds = typeof v.seconds === "number" ? v.seconds : typeof v._seconds === "number" ? v._seconds : null;
    const nanos = typeof v.nanoseconds === "number" ? v.nanoseconds : typeof v._nanoseconds === "number" ? v._nanoseconds : 0;
    if (seconds !== null) return timeMs(seconds * 1000 + Math.floor(nanos / 1e6));
  }
  return 0;
}

export function snapshotFullAt(main: Record<string, unknown> | undefined): number {
  return timeMs(main?.fullAt) || timeMs(main?.builtAt);
}

export function isSnapshotStale(fullAt: number, maxAgeMs: number, now = Date.now()) {
  if (!fullAt) return true;
  if (fullAt > now + FUTURE_SLACK_MS) return true;
  return now - fullAt >= maxAgeMs;
}

function isSnapshotDoc(value: unknown): value is SnapshotDoc {
  if (!value || typeof value !== "object") return false;
  const d = value as Record<string, unknown>;
  return typeof d.schema === "number" && typeof d.version === "number" && typeof d.index === "number" && typeof d.data === "string";
}

export function snapshotMeta(main: unknown): SnapshotMeta | null {
  if (!isSnapshotDoc(main) || main.schema !== SNAPSHOT_SCHEMA || main.index !== 0) return null;
  const parts = typeof main.parts === "number" && Number.isInteger(main.parts) && main.parts > 0 ? main.parts : null;
  if (!parts) return null;
  return { version: main.version, builtAt: typeof main.builtAt === "string" ? main.builtAt : "", parts };
}

export function decodeSnapshot<T>(main: unknown, rest: unknown[] = []): { payload: T; meta: SnapshotMeta } | null {
  const meta = snapshotMeta(main);
  if (!meta) return null;
  const docs = [main, ...rest];
  if (docs.length < meta.parts) return null;
  let json = "";
  for (let i = 0; i < meta.parts; i++) {
    const d = docs[i];
    if (!isSnapshotDoc(d) || d.version !== meta.version || d.index !== i || d.schema !== SNAPSHOT_SCHEMA) return null;
    json += d.data;
  }
  try {
    return { payload: JSON.parse(json) as T, meta };
  } catch {
    return null;
  }
}

export function publicDoc<T>(id: string, data: Record<string, unknown> | undefined): T {
  const out = { ...(data ?? {}) };
  for (const key of INTERNAL_FIELDS) delete out[key];
  return plainDoc<T>(id, out);
}

const byName = (a: QueuePlace, b: QueuePlace) => a.name.localeCompare(b.name);

function activePlaces(docs: RawDoc[]) {
  return docs.filter((d) => d.data?.active === true).map((d) => queuePlaceFromDoc(d.id, d.data ?? {})).sort(byName);
}

export type CatalogSource = { restaurants: RawDoc[]; products: RawDoc[]; batches: RawDoc[]; settings: Record<string, unknown> | undefined; queuePlaces: RawDoc[] };

export function buildPublicCatalog(src: CatalogSource): PublicCatalog {
  return {
    restaurants: src.restaurants.map((d) => publicDoc<Restaurant>(d.id, d.data)).sort(byPosition),
    products: src.products.map((d) => publicDoc<Product>(d.id, d.data)).sort(byPosition),
    batches: src.batches.map((d) => publicDoc<Batch>(d.id, d.data)).sort(byPosition),
    paymentSettings: parsePaymentSettings(src.settings),
    queuePlaces: activePlaces(src.queuePlaces),
  };
}

export const EMPTY_CATALOG: PublicCatalog = { restaurants: [], products: [], batches: [], paymentSettings: parsePaymentSettings(undefined), queuePlaces: [] };

export type CatalogChanges = { restaurants?: string[]; products?: string[]; batches?: string[]; settings?: boolean; queuePlaces?: boolean };
export type CatalogCollection = "restaurants" | "products" | "batches";
export const CATALOG_COLLECTIONS: CatalogCollection[] = ["restaurants", "products", "batches"];

const DOC_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function normalizeChanges(raw: unknown): CatalogChanges | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: CatalogChanges = {};
  for (const name of CATALOG_COLLECTIONS) {
    const v = r[name];
    if (v === undefined) continue;
    if (!Array.isArray(v) || !v.every((id) => typeof id === "string" && DOC_ID.test(id))) return null;
    if (v.length) out[name] = Array.from(new Set(v as string[]));
  }
  if (r.settings !== undefined) {
    if (typeof r.settings !== "boolean") return null;
    if (r.settings) out.settings = true;
  }
  if (r.queuePlaces !== undefined) {
    if (typeof r.queuePlaces !== "boolean") return null;
    if (r.queuePlaces) out.queuePlaces = true;
  }
  return out;
}

export function mergeChanges(...list: CatalogChanges[]): CatalogChanges {
  const out: CatalogChanges = {};
  for (const c of list) {
    for (const name of CATALOG_COLLECTIONS) {
      const ids = c[name];
      if (ids?.length) out[name] = Array.from(new Set([...(out[name] ?? []), ...ids]));
    }
    if (c.settings) out.settings = true;
    if (c.queuePlaces) out.queuePlaces = true;
  }
  return out;
}

export function changedDocCount(c: CatalogChanges) {
  return CATALOG_COLLECTIONS.reduce((n, name) => n + (c[name]?.length ?? 0), 0);
}

export function isEmptyChange(c: CatalogChanges) {
  return changedDocCount(c) === 0 && !c.settings && !c.queuePlaces;
}

export type CatalogPatch = { restaurants?: RawDoc[]; products?: RawDoc[]; batches?: RawDoc[]; settings?: Record<string, unknown> | undefined; queuePlaces?: RawDoc[] };

function upsert<T extends { id: string }>(list: T[], docs: RawDoc[] | undefined, make: (d: RawDoc) => T) {
  if (!docs?.length) return list;
  const drop = new Set(docs.map((d) => d.id));
  const kept = list.filter((x) => !drop.has(x.id));
  return [...kept, ...docs.filter((d) => d.data !== undefined).map(make)].sort(byPosition);
}

export function patchPublicCatalog(base: PublicCatalog, patch: CatalogPatch): PublicCatalog {
  return {
    restaurants: upsert(base.restaurants, patch.restaurants, (d) => publicDoc<Restaurant>(d.id, d.data)),
    products: upsert(base.products, patch.products, (d) => publicDoc<Product>(d.id, d.data)),
    batches: upsert(base.batches, patch.batches, (d) => publicDoc<Batch>(d.id, d.data)),
    paymentSettings: "settings" in patch ? parsePaymentSettings(patch.settings) : base.paymentSettings,
    queuePlaces: patch.queuePlaces ? activePlaces(patch.queuePlaces) : base.queuePlaces ?? [],
  };
}

const byPublishedDesc = (a: Review, b: Review) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");

export function buildPublicReviews(docs: RawDoc[], stats: Record<string, unknown> | undefined): PublicReviews {
  const reviews = docs.filter((d) => d.data?.status === "published").map((d) => reviewFromDoc(d.id, d.data ?? {}));
  return { reviews: reviews.sort(byPublishedDesc).slice(0, MAX_PUBLIC_REVIEWS), stats: statsFromDoc(stats) };
}

export function patchPublicReviews(base: PublicReviews, docs: RawDoc[], stats: Record<string, unknown> | undefined): PublicReviews {
  const drop = new Set(docs.map((d) => d.id));
  const kept = base.reviews.filter((r) => !drop.has(r.id));
  const added = docs.filter((d) => d.data?.status === "published").map((d) => reviewFromDoc(d.id, d.data ?? {}));
  return { reviews: [...kept, ...added].sort(byPublishedDesc).slice(0, MAX_PUBLIC_REVIEWS), stats: statsFromDoc(stats) };
}

function isPublicRequest(d: RawDoc) {
  return typeof d.data?.status === "string" && (PUBLIC_REQUEST_STATUSES as string[]).includes(d.data.status);
}

export function buildPublicRequests(docs: RawDoc[]): PublicRequests {
  return { requests: docs.filter(isPublicRequest).map((d) => publicRequest(requestFromDoc(d.id, d.data ?? {}))) };
}

export function patchPublicRequests(base: PublicRequests, docs: RawDoc[]): PublicRequests {
  const drop = new Set(docs.map((d) => d.id));
  const kept = base.requests.filter((r) => !drop.has(r.id));
  return { requests: [...kept, ...buildPublicRequests(docs).requests] };
}
