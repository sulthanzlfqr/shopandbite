import { ORDER_TYPE_LABEL, orderTypeOf } from "@/lib/dadakan";
import { orderStatusLabel } from "@/lib/order-status";
import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { PAYMENT_STATUS_ID } from "@/lib/format";
import { requestCancel } from "@/lib/order-rules";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { notifyAdmin } from "@/lib/server/notify";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import type { CancelRequest, Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/cancel">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ reason?: unknown }>(request)) ?? {};

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  let saved: { request: CancelRequest; paymentStatus: Order["paymentStatus"]; orderType: string; statusLabel: string };
  try {
    saved = await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order || order.customerId !== token.uid) throw new HttpError(404, "Pesanan gak ketemu.");
      const result = requestCancel(order, body.reason, toLocalIso(new Date()));
      if ("error" in result) throw new HttpError(result.status, result.error);
      tx.update(ref, { ...result.patch, updatedAt: FieldValue.serverTimestamp() });
      return { request: result.patch.cancelRequest as CancelRequest, paymentStatus: order.paymentStatus, orderType: ORDER_TYPE_LABEL[orderTypeOf(order)], statusLabel: orderStatusLabel(order) };
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal mengirim pengajuan. Coba lagi ya.");
  }
  after(() =>
    notifyAdmin({
      type: "cancel",
      orderId: id,
      requestedAt: saved.request.requestedAt,
      reason: saved.request.reason,
      paymentStatus: PAYMENT_STATUS_ID[saved.paymentStatus] ?? saved.paymentStatus,
      orderType: saved.orderType,
      statusLabel: saved.statusLabel,
    }),
  );
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
