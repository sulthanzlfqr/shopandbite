import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { customerCompleteOrder } from "@/lib/order-complete";
import { jsonError, verifyRequest } from "@/lib/server/auth";
import { notifyAdmin } from "@/lib/server/notify";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/complete">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const now = toLocalIso(new Date());
  let customerName = "";
  try {
    await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      const result = customerCompleteOrder(order, token.uid, now);
      if ("error" in result) throw new HttpError(result.status, result.error);
      customerName = order?.customerName ?? "";
      tx.update(ref, { ...result.patch, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyelesaikan pesanan. Coba lagi ya.");
  }
  after(() => notifyAdmin({ type: "complete", orderId: id, completedAt: now, customerName }));
  return Response.json({ ok: true, completedAt: now });
}

export const POST = withQuota(postHandler);
