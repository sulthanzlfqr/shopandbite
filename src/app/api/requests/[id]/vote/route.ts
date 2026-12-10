import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toggleVote, VOTABLE_STATUSES } from "@/lib/requests";
import { jsonError, verifyRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { requestsChanged } from "@/lib/server/catalog-changes";
import { REQUEST_ID_PATTERN } from "@/lib/server/requests";
import type { RequestStatus } from "@/lib/types";
import { takeRateSlot } from "@/lib/rate/slot";
import { retryAfterSeconds, VOTE_RATE, VOTE_RATE_MESSAGE } from "@/lib/rate/rules";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request, ctx: RouteContext<"/api/requests/[id]/vote">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Masuk dulu buat kasih vote ya.");
  const id = (await ctx.params).id;
  if (!REQUEST_ID_PATTERN.test(id)) return jsonError(404, "Request gak ketemu.");

  const db = adminDb();
  const slot = await takeRateSlot(db, `vote_${token.uid}`, VOTE_RATE.limit, VOTE_RATE.windowMs);
  if (!slot.allowed) return Response.json({ error: VOTE_RATE_MESSAGE }, { status: 429, headers: { "Retry-After": retryAfterSeconds(slot.retryAfterMs) } });
  const ref = db.collection("restaurantRequests").doc(id);
  const voteRef = ref.collection("votes").doc(token.uid);
  try {
    const result = await db.runTransaction(async (tx) => {
      const [snap, voteSnap] = await Promise.all([tx.get(ref), tx.get(voteRef)]);
      if (!snap.exists) throw new HttpError(404, "Request gak ketemu.");
      const status = snap.data()?.status as RequestStatus;
      if (!VOTABLE_STATUSES.includes(status)) throw new HttpError(409, "Request ini udah gak bisa di-vote.");
      const next = toggleVote({ voted: voteSnap.exists, voteCount: Number(snap.data()?.voteCount ?? 0) });
      if (next.voted) tx.create(voteRef, { uid: token.uid, createdAt: FieldValue.serverTimestamp() });
      else tx.delete(voteRef);
      tx.update(ref, { voteCount: FieldValue.increment(next.voted ? 1 : -1), updatedAt: FieldValue.serverTimestamp() });
      return next;
    });
    await requestsChanged([id], { background: true });
    return Response.json(result);
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal nyimpen vote. Coba lagi ya.");
  }
}

export const POST = withQuota(postHandler);
