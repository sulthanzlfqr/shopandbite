import "server-only";

import type { Firestore } from "firebase-admin/firestore";
import { normalizeInstagram } from "@/lib/requests";

export async function restaurantByInstagram(db: Firestore, instagram: string) {
  const snap = await db.collection("restaurants").select("instagram", "slug", "name").get();
  const hit = snap.docs.find((d) => normalizeInstagram(d.data().instagram) === instagram);
  return hit ? { id: hit.id, slug: String(hit.data().slug ?? ""), name: String(hit.data().name ?? "") } : null;
}

export const REQUEST_ID_PATTERN = /^ig_[a-z0-9_]{1,140}$/;
