import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { chargeClaimId, chargeKeyPattern, chargeProofKey, chargeUploadBlock, chargeUploadUpdate, findCharge } from "@/lib/extra-charges";
import { MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { headObject, IMAGE_TYPES, presignPut, privateBucket } from "@/lib/r2";
import { privateFileResponse } from "@/lib/server/private-file";
import { isAdmin, jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { chargeCheckRef, chargeParams } from "@/lib/server/charges";
import { HttpError } from "@/lib/server/orders";
import { releaseReferenceTx } from "@/lib/server/proof";
import { toLocalIso } from "@/lib/data/convert";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

type Ctx = RouteContext<"/api/orders/[id]/charges/[chargeId]/proof">;

async function authorize(request: Request, ctx: Ctx) {
  const token = await verifyRequest(request, true);
  if (!token) return { denied: jsonError(401, "Kamu perlu masuk dulu.") };
  const params = await chargeParams(ctx);
  if (!params) return { denied: jsonError(404, "Tagihan tambahan gak ketemu.") };
  return { token, admin: isAdmin(token), ...params };
}

function owned(order: Order | undefined, uid: string, admin: boolean) {
  return !!order && (admin || order.customerId === uid);
}

async function getHandler(request: Request, ctx: Ctx) {
  const auth = await authorize(request, ctx);
  if ("denied" in auth) return auth.denied;
  if (!auth.admin) return jsonError(403, "Khusus owner.");
  const snap = await adminDb().collection("orders").doc(auth.id).get();
  const charge = findCharge(snap.data() as Order | undefined, auth.chargeId);
  if (!charge?.proof?.key) return jsonError(404, "Belum ada bukti bayar buat tagihan ini.");
  return privateFileResponse(request, charge.proof.key);
}

async function postHandler(request: Request, ctx: Ctx) {
  const auth = await authorize(request, ctx);
  if ("denied" in auth) return auth.denied;
  const body = (await readJson<{ contentType?: unknown; size?: unknown }>(request)) ?? {};
  const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Format file harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
  if (body.size > MAX_PROOF_SIZE) return jsonError(400, "Ukuran file maksimal 5 MB.");
  const snap = await adminDb().collection("orders").doc(auth.id).get();
  const order = snap.data() as Order | undefined;
  if (!owned(order, auth.token.uid, auth.admin)) return jsonError(404, "Pesanan gak ketemu.");
  const blocked = chargeUploadBlock(order, auth.chargeId, auth.admin);
  if (blocked) return jsonError(blocked.status, blocked.error);
  const key = chargeProofKey(auth.id, auth.chargeId, ext);
  const uploadUrl = await presignPut(privateBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, key });
}

async function putHandler(request: Request, ctx: Ctx) {
  const auth = await authorize(request, ctx);
  if ("denied" in auth) return auth.denied;
  const { id, chargeId, token, admin } = auth;
  const body = (await readJson<{ key?: unknown }>(request)) ?? {};
  const key = typeof body.key === "string" ? body.key : "";
  if (!chargeKeyPattern(id, chargeId).test(key)) return jsonError(400, "File bukti gak valid.");
  const head = await headObject(privateBucket(), key);
  if (!head) return jsonError(400, "File bukti belum keupload. Coba upload ulang ya.");
  const contentType = head.ContentType ?? "";
  if (!IMAGE_TYPES[contentType] || (head.ContentLength ?? 0) > MAX_PROOF_SIZE) return jsonError(400, "File bukti gak valid.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = chargeCheckRef(db, id, chargeId);
  try {
    await db.runTransaction(async (tx) => {
      const [snap, internalSnap] = await Promise.all([tx.get(ref), tx.get(internalRef)]);
      const order = snap.data() as Order | undefined;
      if (!owned(order, token.uid, admin)) throw new HttpError(404, "Pesanan gak ketemu.");
      const update = chargeUploadUpdate(order!, chargeId, { key, contentType, uploadedAt: toLocalIso(new Date()), uploadedBy: admin && order!.customerId !== token.uid ? "admin" : "customer" });
      if ("error" in update) throw new HttpError(update.status, update.error);
      const oldRef = (internalSnap.data()?.reference as string | null | undefined) ?? null;
      const release = oldRef ? await releaseReferenceTx(db, tx, oldRef, chargeClaimId(id, chargeId)) : null;
      release?.();
      if (internalSnap.exists) tx.delete(internalRef);
      tx.update(ref, { extraCharges: update.extraCharges, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan bukti bayar. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const GET = withQuota(getHandler);
export const POST = withQuota(postHandler);
export const PUT = withQuota(putHandler);
