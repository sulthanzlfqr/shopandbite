import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { fieldOps, proofCheckRef, releaseReferenceTx } from "@/lib/server/proof";
import { reviewWrites } from "@/lib/proof/internal";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/proof/review">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ action?: unknown; reason?: unknown }>(request)) ?? {};
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (body.action !== "approve" && body.action !== "reject") return jsonError(400, "Aksi gak valid.");
  if (body.action === "reject" && (reason.length < 3 || reason.length > 200)) return jsonError(400, "Alasan penolakan 3–200 karakter.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const verifiedBy = token.email ?? token.uid;
  const internalRef = proofCheckRef(db, id);
  try {
    await db.runTransaction(async (tx) => {
      const [orderSnap, internalSnap] = await Promise.all([tx.get(ref), tx.get(internalRef)]);
      const order = orderSnap.data() as Order | undefined;
      if (!order) throw new HttpError(404, "Pesanan gak ketemu.");
      if (order.status === "cancelled") throw new HttpError(409, "Pesanan ini udah dibatalkan.");
      if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") throw new HttpError(409, "Pembayaran pesanan ini udah diproses.");
      const writes = reviewWrites(body.action as "approve" | "reject", order, internalSnap.data() as Order["proofCheck"] | undefined ?? undefined, { reason, verifiedBy }, fieldOps);
      const release = writes.releaseReference ? await releaseReferenceTx(db, tx, writes.releaseReference, id) : null;
      release?.();
      if (writes.internalWrite) tx.set(internalRef, writes.internalWrite, { merge: true });
      tx.update(ref, writes.orderPatch);
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan verifikasi. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
