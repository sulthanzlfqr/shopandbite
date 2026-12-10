import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { requestRejoin } from "@/lib/antri";
import { jsonError, verifyRequest } from "@/lib/server/auth";
import { notifyAdmin } from "@/lib/server/notify";
import { HttpError, loadPaymentSettings, normalizeOrderId } from "@/lib/server/orders";
import type { Order, QueueRejoinRequest } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/rejoin">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");

  const db = adminDb();
  const minutes = (await loadPaymentSettings(db)).antri.rejoinMinutes;
  const ref = db.collection("orders").doc(id);
  const nowMs = Date.now();
  const now = toLocalIso(new Date(nowMs));
  let saved: { request: QueueRejoinRequest; placeName: string; queueName: string };
  try {
    saved = await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      const result = requestRejoin(order, token.uid, minutes, now, nowMs);
      if ("error" in result) throw new HttpError(result.status, result.error);
      tx.update(ref, { ...result.patch, updatedAt: FieldValue.serverTimestamp() });
      return { request: result.request, placeName: order?.queue?.placeName ?? "", queueName: order?.queue?.queueName ?? "" };
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal mengirim permintaan. Coba lagi ya.");
  }
  after(() => notifyAdmin({ type: "rejoin", orderId: id, requestedAt: saved.request.requestedAt, placeName: saved.placeName, queueName: saved.queueName }));
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
