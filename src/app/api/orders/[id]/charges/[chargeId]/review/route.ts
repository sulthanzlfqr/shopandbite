import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { chargeClaimId, reviewCharge } from "@/lib/extra-charges";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { chargeCheckRef, chargeParams } from "@/lib/server/charges";
import { HttpError } from "@/lib/server/orders";
import { releaseReferenceTx } from "@/lib/server/proof";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/charges/[chargeId]/review">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const params = await chargeParams(ctx);
  if (!params) return jsonError(404, "Tagihan tambahan gak ketemu.");
  const { id, chargeId } = params;
  const body = (await readJson<{ action?: unknown; reason?: unknown }>(request)) ?? {};
  if (body.action !== "approve" && body.action !== "reject") return jsonError(400, "Aksi gak valid.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = chargeCheckRef(db, id, chargeId);
  const by = token.email ?? token.uid;
  try {
    await db.runTransaction(async (tx) => {
      const [snap, internalSnap] = await Promise.all([tx.get(ref), tx.get(internalRef)]);
      const result = reviewCharge(snap.data() as Order | undefined, chargeId, { approve: body.action === "approve", reason: body.reason, by, now: toLocalIso(new Date()) });
      if ("error" in result) throw new HttpError(result.status, result.error);
      const reference = body.action === "reject" ? ((internalSnap.data()?.reference as string | null | undefined) ?? null) : null;
      const release = reference ? await releaseReferenceTx(db, tx, reference, chargeClaimId(id, chargeId)) : null;
      release?.();
      if (reference) tx.set(internalRef, { reference: null }, { merge: true });
      tx.update(ref, { extraCharges: result.extraCharges, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan verifikasi. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
