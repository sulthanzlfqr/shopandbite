import "server-only";

import type { Firestore } from "firebase-admin/firestore";
import { normalizeInstagram } from "@/lib/requests";
import { loadSnapshot } from "@/lib/server/catalog-snapshot";

export async function restaurantByInstagram(db: Firestore, instagram: string) {
  const { restaurants } = await loadSnapshot(db, "public", { route: "/api/requests" });
  const hit = restaurants.find((r) => normalizeInstagram(r.instagram) === instagram);
  return hit ? { id: hit.id, slug: String(hit.slug ?? ""), name: String(hit.name ?? "") } : null;
}

export const REQUEST_ID_PATTERN = /^ig_[a-z0-9_]{1,140}$/;
