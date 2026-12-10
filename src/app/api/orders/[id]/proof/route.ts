import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { headObject, IMAGE_TYPES, presignPut, privateBucket } from "@/lib/r2";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { proofStageOpen, UPLOAD_LIMIT_MESSAGE, uploadLimitReached, MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { fieldOps, proofCheckRef, releaseReferenceTx } from "@/lib/server/proof";
import { previousReference, uploadPatch } from "@/lib/proof/internal";
import { toLocalIso } from "@/lib/data/convert";
import { DADAKAN_EXPIRED_MESSAGE, dadakanPaymentBlock } from "@/lib/dadakan";
import { finalizeExpiredDadakan } from "@/lib/server/dadakan";
import type { Order } from "@/lib/types";
import { PRESIGN_LIMIT_MESSAGE, presignAllowed } from "@/lib/rate/rules";
import { withQuota } from "@/lib/server/quota";

const MAX_SIZE = MAX_PROOF_SIZE;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function checkOrder(order: Order | undefined, uid: string) {
  if (!order || order.customerId !== uid) throw new HttpError(404, "Pesanan gak ketemu.");
  if (order.status === "cancelled") throw new HttpError(409, "Pesanan ini udah dibatalkan.");
  const block = dadakanPaymentBlock(order, toLocalIso(new Date()));
  if (block) throw new HttpError(block.status, block.error);
  if (!proofStageOpen(order)) throw new HttpError(409, "Bukti bayar pesanan ini lagi dicek admin, belum bisa diganti.");
  if (uploadLimitReached(order)) throw new HttpError(429, UPLOAD_LIMIT_MESSAGE);
}

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/proof">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ contentType?: unknown; size?: unknown }>(request)) ?? {};
  const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Format file harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
  if (body.size > MAX_SIZE) return jsonError(400, "Ukuran file maksimal 5 MB.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const order = snap.data() as (Order & { proofPresigns?: number }) | undefined;
      checkOrder(order, token.uid);
      if (!presignAllowed(order ?? {})) throw new HttpError(429, PRESIGN_LIMIT_MESSAGE);
      tx.update(ref, { proofPresigns: FieldValue.increment(1) });
    });
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.message === DADAKAN_EXPIRED_MESSAGE) await finalizeExpiredDadakan(db, id).catch(() => false);
      return jsonError(err.status, err.message);
    }
    return jsonError(500, "Gagal menyiapkan upload. Coba lagi ya.");
  }

  const key = `proofs/${id}/${Date.now()}.${ext}`;
  const uploadUrl = await presignPut(privateBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, key });
}

async function putHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/proof">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ key?: unknown }>(request)) ?? {};
  const key = typeof body.key === "string" ? body.key : "";
  if (!new RegExp(`^proofs/${id}/\\d{13}\\.(jpg|png|webp)$`).test(key)) return jsonError(400, "File bukti gak valid.");

  const head = await headObject(privateBucket(), key);
  if (!head) return jsonError(400, "File bukti belum keupload. Coba upload ulang ya.");
  const contentType = head.ContentType ?? "";
  if (!IMAGE_TYPES[contentType] || (head.ContentLength ?? 0) > MAX_SIZE) return jsonError(400, "File bukti gak valid.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = proofCheckRef(db, id);
  try {
    await db.runTransaction(async (tx) => {
      const [snap, internalSnap] = await Promise.all([tx.get(ref), tx.get(internalRef)]);
      const order = snap.data() as Order | undefined;
      checkOrder(order, token.uid);
      const oldRef = previousReference(order, internalSnap.data() as { reference?: string | null } | undefined);
      const release = oldRef ? await releaseReferenceTx(db, tx, oldRef, id) : null;
      release?.();
      if (internalSnap.exists) tx.delete(internalRef);
      tx.update(ref, uploadPatch({ key, contentType, uploadedBy: "customer", countUpload: true }, fieldOps));
    });
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.message === DADAKAN_EXPIRED_MESSAGE) await finalizeExpiredDadakan(db, id).catch(() => false);
      return jsonError(err.status, err.message);
    }
    return jsonError(500, "Gagal menyimpan bukti bayar. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
export const PUT = withQuota(putHandler);
