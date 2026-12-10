import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { notifyAdmin } from "@/lib/server/notify";
import { takeSlot } from "@/lib/proof/rate-limit";
import { headObject, privateBucket } from "@/lib/r2";
import { inviteIdFromToken, reviewIdFor } from "@/lib/review-tokens";
import { canReviewOrder, claimInvite, displayNameFor, parseReviewInput, PHOTO_MAX, PHOTO_TYPES, photoKeyPattern, REVIEW_LIMIT, REVIEW_WINDOW_MS } from "@/lib/reviews";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import { inviteDocFrom } from "@/lib/server/reviews";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

type Body = { source?: unknown; orderId?: unknown; token?: unknown };

async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Masuk pakai Google dulu buat kasih ulasan ya.");
  if (token.firebase?.sign_in_provider !== "google.com") return jsonError(403, "Ulasan cuma bisa dikirim pakai akun Google.");
  const raw = (await readJson<Body & Record<string, unknown>>(request)) ?? {};
  const input = parseReviewInput(raw);
  if ("error" in input) return jsonError(400, input.error);
  const source = raw.source === "order" || raw.source === "invite" ? raw.source : null;
  if (!source) return jsonError(400, "Sumber ulasan gak valid.");

  const orderId = source === "order" ? normalizeOrderId(raw.orderId) : null;
  const inviteId = source === "invite" ? inviteIdFromToken(raw.token) : null;
  if (source === "order" && !orderId) return jsonError(404, "Pesanan gak ketemu.");
  if (source === "invite" && !inviteId) return jsonError(404, "Link ulasan ini gak valid.");

  const db = adminDb();
  let photoType: string | null = null;
  if (input.photoKey) {
    if (!photoKeyPattern(token.uid).test(input.photoKey)) return jsonError(400, "Foto gak valid. Upload ulang ya.");
    const head = await headObject(privateBucket(), input.photoKey);
    if (!head || !head.ContentType || !PHOTO_TYPES[head.ContentType] || (head.ContentLength ?? 0) > PHOTO_MAX) return jsonError(400, "Foto belum keupload. Coba upload ulang ya.");
    photoType = head.ContentType;
  }
  let favoriteRestaurantName: string | null = null;
  if (input.favoriteRestaurantId) {
    const snap = await db.collection("restaurants").doc(input.favoriteRestaurantId).get();
    if (!snap.exists) return jsonError(400, "Resto favorit gak ketemu.");
    favoriteRestaurantName = String(snap.data()?.name ?? "");
  }
  const customer = await db.collection("customers").doc(token.uid).get();
  const fullName = String(customer.data()?.name || token.name || "Pelanggan");

  const id = reviewIdFor(source, (orderId ?? inviteId) as string);
  const reviewRef = db.collection("reviews").doc(id);
  const metaRef = db.collection("reviewMeta").doc(id);
  const limitRef = db.collection("rateLimits").doc(`review_${token.uid}`);
  try {
    await db.runTransaction(async (tx) => {
      const orderRef = orderId ? db.collection("orders").doc(orderId) : null;
      const inviteRef = inviteId ? db.collection("reviewInvites").doc(inviteId) : null;
      const claimRef = db.collection("inviteClaims").doc(token.uid);
      const [reviewSnap, limitSnap, orderSnap, inviteSnap, claimSnap] = await Promise.all([
        tx.get(reviewRef),
        tx.get(limitRef),
        orderRef ? tx.get(orderRef) : Promise.resolve(null),
        inviteRef ? tx.get(inviteRef) : Promise.resolve(null),
        inviteRef ? tx.get(claimRef) : Promise.resolve(null),
      ]);
      if (orderRef) {
        const check = canReviewOrder(orderSnap?.data() as Order | undefined, token.uid);
        if (!check.ok) throw new HttpError(check.status, check.error);
        if (reviewSnap.exists) throw new HttpError(409, "Kamu udah kasih ulasan buat pesanan ini. Makasih ya!");
      }
      if (inviteRef) {
        const check = claimInvite(inviteDocFrom(inviteSnap?.data()), Date.now(), !!claimSnap?.exists);
        if (!check.ok) throw new HttpError(check.status, check.error);
        if (reviewSnap.exists) throw new HttpError(410, "Link ulasan ini udah dipakai.");
      }
      const slot = takeSlot(limitSnap.data()?.history, Date.now(), REVIEW_LIMIT, REVIEW_WINDOW_MS);
      if (!slot.allowed) throw new HttpError(429, "Kebanyakan kirim ulasan hari ini. Coba lagi besok ya.");
      tx.set(limitRef, { history: slot.history, updatedAt: FieldValue.serverTimestamp() });
      if (inviteRef) {
        tx.update(inviteRef, { status: "used", usedBy: token.uid, usedAt: FieldValue.serverTimestamp(), reviewId: id });
        tx.create(claimRef, { inviteId, reviewId: id, createdAt: FieldValue.serverTimestamp() });
      }
      tx.create(reviewRef, {
        source,
        displayName: displayNameFor(fullName, input.nameStyle),
        rating: input.rating,
        text: input.text,
        favoriteRestaurantId: input.favoriteRestaurantId,
        favoriteRestaurantName,
        hasPhoto: !!input.photoKey,
        photoUrl: null,
        status: "pending",
        hiddenReason: null,
        reply: null,
        createdAt: FieldValue.serverTimestamp(),
        publishedAt: null,
      });
      tx.create(metaRef, {
        uid: token.uid,
        orderId,
        inviteId,
        nameStyle: input.nameStyle,
        fullName,
        photoKey: input.photoKey,
        photoType,
        publicPhotoKey: null,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal kirim ulasan. Coba lagi ya.");
  }
  after(() => notifyAdmin({ type: "review", reviewId: id, rating: input.rating, text: input.text ?? "" }));
  return Response.json({ id }, { status: 201 });
}

export const POST = withQuota(postHandler);
