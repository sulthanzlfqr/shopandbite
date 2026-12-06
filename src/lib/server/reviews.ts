import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { deleteObject, getObjectBuffer, privateBucket, publicBucket, publicUrlFor, putObject } from "@/lib/r2";
import { applyStats, PHOTO_MAX, PHOTO_TYPES, type InviteDoc } from "@/lib/reviews";
import type { ReviewStats } from "@/lib/types";

export function inviteDocFrom(d: Record<string, unknown> | undefined): InviteDoc | null {
  if (!d) return null;
  const status = d.status === "used" || d.status === "revoked" ? d.status : "active";
  const exp = d.expiresAt as { toMillis?: () => number } | undefined;
  return { status, expiresAtMs: typeof exp?.toMillis === "function" ? exp.toMillis() : 0 };
}

export async function publishPhoto(reviewId: string, photoKey: string, photoType: string) {
  const ext = PHOTO_TYPES[photoType];
  if (!ext) return null;
  const buffer = await getObjectBuffer(privateBucket(), photoKey, PHOTO_MAX).catch(() => null);
  if (!buffer) return null;
  const key = `reviews/${reviewId}.${ext}`;
  await putObject(publicBucket(), key, buffer, photoType);
  return { url: publicUrlFor(key), key };
}

export function unpublishPhoto(key: string) {
  return deleteObject(publicBucket(), key);
}

export function statsRef(db: Firestore) {
  return db.collection("stats").doc("reviews");
}

export function nextStats(current: Record<string, unknown> | undefined, rating: number, delta: -1 | 0 | 1) {
  const stats = applyStats(current as Partial<ReviewStats> | undefined, rating, delta);
  return { ...stats, updatedAt: FieldValue.serverTimestamp() };
}
