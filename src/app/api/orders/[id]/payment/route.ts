import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { EDITABLE_PAYMENT, normalizeOrderId, parsePaymentMethod } from "@/lib/server/orders";
import type { Order } from "@/lib/types";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/orders/[id]/payment">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ paymentMethod?: unknown; proofSent?: unknown }>(request)) ?? {};
  const method = body.paymentMethod === undefined ? undefined : parsePaymentMethod(body.paymentMethod);
  if (method === null) return jsonError(400, "Metode pembayaran gak valid.");
  if (!method && body.proofSent !== true) return jsonError(400, "Gak ada perubahan yang dikirim.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const order = snap.data() as Order | undefined;
      if (!order || order.customerId !== token.uid) throw new HttpError(404, "Pesanan gak ketemu.");
      if (order.status === "cancelled") throw new HttpError(409, "Pesanan ini udah dibatalkan.");
      if (!EDITABLE_PAYMENT.includes(order.paymentStatus)) throw new HttpError(409, "Pembayaran pesanan ini udah diproses, gak bisa diubah lagi.");
      const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
      if (method) patch.paymentMethod = method;
      if (body.proofSent === true) {
        patch.paymentStatus = "proof-submitted";
        patch.proofUploaded = true;
      }
      tx.update(ref, patch);
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal memperbarui pembayaran. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}
