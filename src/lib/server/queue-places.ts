import "server-only";

import type { Firestore } from "firebase-admin/firestore";
import { validateQueuePlace } from "@/lib/antri";
import type { Restaurant } from "@/lib/types";

export async function validatePlaceBody(db: Firestore, body: unknown) {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const restaurants: Pick<Restaurant, "id" | "name" | "address" | "instagram" | "openingHours">[] = [];
  if (typeof raw.restaurantId === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(raw.restaurantId)) {
    const snap = await db.collection("restaurants").doc(raw.restaurantId).get();
    if (snap.exists) {
      const d = snap.data() as Restaurant;
      restaurants.push({ id: snap.id, name: d.name, address: d.address, instagram: d.instagram ?? null, openingHours: d.openingHours ?? null });
    }
  }
  return validateQueuePlace(body, restaurants);
}
