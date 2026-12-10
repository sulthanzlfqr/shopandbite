import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { privateFileResponse } from "@/lib/server/private-file";
import { moderateReview } from "@/lib/reviews";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { reviewsChanged } from "@/lib/server/catalog-changes";
import { nextStats, publishPhoto, statsRef, unpublishPhoto } from "@/lib/server/reviews";
import type { Review } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

const ID = /^(order_SNB-\d{1,6}-[A-HJ-NP-Z2-9]{4}|invite_[a-f0-9]{40})$/;

async function postHandler(request: Request, ctx: RouteContext<"/api/admin/reviews/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = (await ctx.params).id;
  if (!ID.test(id)) return jsonError(404, "Ulasan gak ketemu.");
  const body = (await readJson<{ action?: unknown; reason?: unknown; reply?: unknown }>(request)) ?? {};
  const db = adminDb();
  const ref = db.collection("reviews").doc(id);
  const metaRef = db.collection("reviewMeta").doc(id);
  const by = token.email ?? token.uid;
  const now = toLocalIso(new Date());

  const [snap, metaSnap] = await Promise.all([ref.get(), metaRef.get()]);
  if (!snap.exists) return jsonError(404, "Ulasan gak ketemu.");
  const meta = metaSnap.data() ?? {};
  const preview = moderateReview(snap.data() as Review, body, by, now);
  if ("error" in preview) return jsonError(400, preview.error);

  let photo: { url: string; key: string } | null = null;
  if (body.action === "publish" && typeof meta.photoKey === "string" && typeof meta.photoType === "string" && !meta.publicPhotoKey) {
    photo = await publishPhoto(id, meta.photoKey, meta.photoType).catch(() => null);
  }
  let removedKey: string | null = null;

  try {
    await db.runTransaction(async (tx) => {
      const [current, stats] = await Promise.all([tx.get(ref), tx.get(statsRef(db))]);
      if (!current.exists) throw new HttpError(404, "Ulasan gak ketemu.");
      const review = current.data() as Review;
      const result = moderateReview(review, body, by, now);
      if ("error" in result) throw new HttpError(400, result.error);
      const patch: Record<string, unknown> = { ...result.patch, moderatedAt: FieldValue.serverTimestamp() };
      if (body.action === "publish" && result.statsDelta === 1) patch.publishedAt = FieldValue.serverTimestamp();
      if (body.action === "publish" && review.status === "published") delete patch.publishedAt;
      if (photo) {
        patch.photoUrl = photo.url;
        tx.set(metaRef, { publicPhotoKey: photo.key }, { merge: true });
      }
      if (body.action === "hide" && typeof meta.publicPhotoKey === "string") {
        patch.photoUrl = null;
        removedKey = meta.publicPhotoKey;
        tx.set(metaRef, { publicPhotoKey: null }, { merge: true });
      }
      tx.update(ref, patch);
      if (result.statsDelta !== 0) tx.set(statsRef(db), nextStats(stats.data(), review.rating, result.statsDelta));
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan moderasi. Coba lagi ya.");
  }
  await reviewsChanged([id]);
  if (removedKey) await unpublishPhoto(removedKey);
  return Response.json({ ok: true });
}

async function getHandler(request: Request, ctx: RouteContext<"/api/admin/reviews/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = (await ctx.params).id;
  if (!ID.test(id)) return jsonError(404, "Ulasan gak ketemu.");
  const meta = (await adminDb().collection("reviewMeta").doc(id).get()).data();
  if (typeof meta?.photoKey !== "string") return jsonError(404, "Ulasan ini gak ada fotonya.");
  return privateFileResponse(request, meta.photoKey);
}

export const POST = withQuota(postHandler);
export const GET = withQuota(getHandler);
