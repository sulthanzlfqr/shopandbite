import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { EMPTY_CATALOG, type PublicCatalog, type SnapshotKey, type SnapshotPayload } from "@/lib/catalog-snapshot";
import { parsePaymentSettings } from "@/lib/payment-settings";
import type { RequestRow } from "@/lib/request-doc";
import type { QueuePlace, Review, ReviewStats } from "@/lib/types";
import { buildMemo, isBuildPhase } from "@/lib/server/build-memo";
import { loadSnapshot } from "@/lib/server/catalog-snapshot";
import { reportFirestoreFailure } from "@/lib/server/quota";
import { readOrFallback } from "@/lib/snapshot-fallback";

export const CATALOG_TAG = "catalog";
export const REVIEWS_TAG = "reviews";
export const REQUESTS_TAG = "requests";

const NORMAL_LIFE = { stale: 300, revalidate: 3600, expire: 86400 };
const REVIEWS_LIFE = { stale: 300, revalidate: 21600, expire: 86400 };
const FALLBACK_LIFE = { stale: 60, revalidate: 60, expire: 3600 };

const FALLBACK: { [K in SnapshotKey]: SnapshotPayload[K] } = {
  public: EMPTY_CATALOG,
  reviews: { reviews: [], stats: { count: 0, sum: 0, byRating: {} } },
  requests: { requests: [] },
};

async function snapshot<K extends SnapshotKey>(key: K, life: typeof NORMAL_LIFE): Promise<SnapshotPayload[K]> {
  const result = await readOrFallback(key, () => buildMemo(`snapshot-${key}`, async () => loadSnapshot(adminDb(), key, { route: `public-data:${key}` })), {
    fallback: FALLBACK[key],
    allowFallback: isBuildPhase(),
    onError: reportFirestoreFailure,
  });
  cacheLife(result.fallback ? FALLBACK_LIFE : life);
  return result.value;
}

export async function getCatalog(): Promise<PublicCatalog> {
  "use cache";
  cacheTag(CATALOG_TAG);
  const catalog = await snapshot("public", NORMAL_LIFE);
  return { ...catalog, paymentSettings: parsePaymentSettings(catalog.paymentSettings), queuePlaces: catalog.queuePlaces ?? [] };
}

export async function getShopShell() {
  const { batches, paymentSettings } = await getCatalog();
  return { batches, paymentSettings };
}

export async function getQueuePlaces(): Promise<QueuePlace[]> {
  return (await getCatalog()).queuePlaces;
}

export async function getPublishedReviews(): Promise<{ reviews: Review[]; stats: ReviewStats }> {
  "use cache";
  cacheTag(REVIEWS_TAG);
  return snapshot("reviews", REVIEWS_LIFE);
}

export async function getPublicRequests(): Promise<RequestRow[]> {
  "use cache";
  cacheTag(REQUESTS_TAG);
  return (await snapshot("requests", NORMAL_LIFE)).requests;
}
