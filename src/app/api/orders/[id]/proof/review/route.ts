import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { releaseReferenceTx } from "@/lib/server/proof";
import type { Order } from "@/lib/types";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/proof/review">) {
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
  try {
    await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order) throw new HttpError(404, "Pesanan gak ketemu.");
      if (order.status === "cancelled") throw new HttpError(409, "Pesanan ini udah dibatalkan.");
      if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") throw new HttpError(409, "Pembayaran pesanan ini udah diproses.");
      const base = { verifiedBy, verifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
      if (body.action === "approve") {
        tx.update(ref, {
          ...base,
          paymentStatus: "paid",
          proofRejection: null,
          status: order.status === "awaiting-payment" || order.status === "pending-confirmation" ? "processing" : order.status,
        });
        return;
      }
      const claimed = order.proofCheck?.reference;
      const release = claimed ? await releaseReferenceTx(db, tx, claimed, id) : null;
      release?.();
      tx.update(ref, {
        ...base,
        paymentStatus: "rejected",
        proofRejection: { reason, at: FieldValue.serverTimestamp() },
        ...(order.proofCheck ? { "proofCheck.reference": null } : {}),
      });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan verifikasi. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}
