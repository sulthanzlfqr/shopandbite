import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { plainDoc, type CatalogData } from "@/lib/catalog-data";
import { parsePaymentSettings } from "@/lib/payment-settings";
import { byPosition } from "@/lib/positions";
import { queuePlaceFromDoc } from "@/lib/queue-place-doc";
import { publicRequest, requestFromDoc, type RequestRow } from "@/lib/request-doc";
import { PUBLIC_REQUEST_STATUSES } from "@/lib/requests";
import { reviewFromDoc, statsFromDoc } from "@/lib/review-doc";
import type { Batch, Product, QueuePlace, Restaurant, Review, ReviewStats } from "@/lib/types";

export const CATALOG_TAG = "catalog";
export const REVIEWS_TAG = "reviews";
export const REQUESTS_TAG = "requests";

const MAX_PUBLIC_REVIEWS = 1000;

export async function getCatalog(): Promise<CatalogData> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  const db = adminDb();
  const [restaurants, products, batches, settings] = await Promise.all([
    db.collection("restaurants").get(),
    db.collection("products").get(),
    db.collection("batches").get(),
    db.collection("settings").doc("public").get(),
  ]);
  return {
    restaurants: restaurants.docs.map((d) => plainDoc<Restaurant>(d.id, d.data())).sort(byPosition),
    products: products.docs.map((d) => plainDoc<Product>(d.id, d.data())).sort(byPosition),
    batches: batches.docs.map((d) => plainDoc<Batch>(d.id, d.data())).sort(byPosition),
    paymentSettings: parsePaymentSettings(settings.data()),
  };
}

export async function getShopShell() {
  const { batches, paymentSettings } = await getCatalog();
  return { batches, paymentSettings };
}

export async function getQueuePlaces(): Promise<QueuePlace[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  const snap = await adminDb().collection("queuePlaces").where("active", "==", true).get();
  return snap.docs.map((d) => queuePlaceFromDoc(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getPublishedReviews(): Promise<{ reviews: Review[]; stats: ReviewStats }> {
  "use cache";
  cacheTag(REVIEWS_TAG);
  cacheLife({ stale: 300, revalidate: 21600, expire: 86400 });
  const db = adminDb();
  const [snap, stats] = await Promise.all([
    db.collection("reviews").where("status", "==", "published").orderBy("publishedAt", "desc").limit(MAX_PUBLIC_REVIEWS).get(),
    db.collection("stats").doc("reviews").get(),
  ]);
  return { reviews: snap.docs.map((d) => reviewFromDoc(d.id, d.data())), stats: statsFromDoc(stats.data()) };
}

export async function getPublicRequests(): Promise<RequestRow[]> {
  "use cache";
  cacheTag(REQUESTS_TAG);
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  const snap = await adminDb().collection("restaurantRequests").where("status", "in", PUBLIC_REQUEST_STATUSES).get();
  return snap.docs.map((d) => publicRequest(requestFromDoc(d.id, d.data())));
}
