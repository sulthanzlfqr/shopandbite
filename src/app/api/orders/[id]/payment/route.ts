import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { customerEditGuard } from "@/lib/order-rules";
import { paymentMethodAllowed, paymentMethodShape } from "@/lib/payment-settings";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { EDITABLE_PAYMENT, HttpError, loadPaymentSettings, normalizeOrderId } from "@/lib/server/orders";
import { toLocalIso } from "@/lib/data/convert";
import { DADAKAN_EXPIRED_MESSAGE, dadakanPaymentBlock } from "@/lib/dadakan";
import { finalizeExpiredDadakan } from "@/lib/server/dadakan";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function patchHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/payment">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ paymentMethod?: unknown }>(request)) ?? {};
  const method = paymentMethodShape(body.paymentMethod);
  if (!method) return jsonError(400, "Metode pembayaran gak valid. Pilih transfer bank atau QRIS.");

  const db = adminDb();
  const settings = await loadPaymentSettings(db);
  if (!paymentMethodAllowed(method, settings)) return jsonError(400, "Metode pembayaran ini lagi gak tersedia.");
  const ref = db.collection("orders").doc(id);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const order = snap.data() as Order | undefined;
      if (!order || order.customerId !== token.uid) throw new HttpError(404, "Pesanan gak ketemu.");
      const block = dadakanPaymentBlock(order, toLocalIso(new Date()));
      if (block) throw new HttpError(block.status, block.error);
      const guard = customerEditGuard(order);
      if (guard && "error" in guard) throw new HttpError(guard.status, guard.error);
      if (!EDITABLE_PAYMENT.includes(order.paymentStatus)) throw new HttpError(409, "Pembayaran pesanan ini udah diproses, gak bisa diubah lagi.");
      tx.update(ref, { paymentMethod: method, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.message === DADAKAN_EXPIRED_MESSAGE) await finalizeExpiredDadakan(db, id).catch(() => false);
      return jsonError(err.status, err.message);
    }
    return jsonError(500, "Gagal memperbarui pembayaran. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const PATCH = withQuota(patchHandler);
