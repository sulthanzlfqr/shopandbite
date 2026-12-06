import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { requestCancel } from "@/lib/order-rules";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import type { Order } from "@/lib/types";

export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/cancel">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ reason?: unknown }>(request)) ?? {};

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  try {
    await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order || order.customerId !== token.uid) throw new HttpError(404, "Pesanan gak ketemu.");
      const result = requestCancel(order, body.reason, toLocalIso(new Date()));
      if ("error" in result) throw new HttpError(result.status, result.error);
      tx.update(ref, { ...result.patch, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal mengirim pengajuan. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}
