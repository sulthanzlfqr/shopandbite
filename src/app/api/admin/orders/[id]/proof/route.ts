import { adminDb } from "@/lib/firebase/admin";
import { adminProofBlock, adminUploadInput, proofKeyPattern } from "@/lib/proof/admin-upload";
import { previousReference, uploadPatch } from "@/lib/proof/internal";
import { MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { headObject, IMAGE_TYPES, presignPut, privateBucket } from "@/lib/r2";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import { fieldOps, proofCheckRef, releaseReferenceTx } from "@/lib/server/proof";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function authorize(request: Request, ctx: RouteContext<"/api/admin/orders/[id]/proof">) {
  const token = await verifyAdminRequest(request);
  if (!token) return { denied: jsonError(401, "Kamu perlu masuk dulu.") };
  if (!isAdmin(token)) return { denied: jsonError(403, "Khusus owner.") };
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return { denied: jsonError(404, "Pesanan gak ketemu.") };
  return { token, id };
}

async function postHandler(request: Request, ctx: RouteContext<"/api/admin/orders/[id]/proof">) {
  const auth = await authorize(request, ctx);
  if ("denied" in auth) return auth.denied;
  const body = (await readJson<{ contentType?: unknown; size?: unknown }>(request)) ?? {};
  const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Format file harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
  if (body.size > MAX_PROOF_SIZE) return jsonError(400, "Ukuran file maksimal 5 MB.");

  const snap = await adminDb().collection("orders").doc(auth.id).get();
  const blocked = adminProofBlock(snap.data() as Order | undefined);
  if (blocked) return jsonError(blocked.status, blocked.error);

  const key = `proofs/${auth.id}/${Date.now()}.${ext}`;
  const uploadUrl = await presignPut(privateBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, key });
}

async function putHandler(request: Request, ctx: RouteContext<"/api/admin/orders/[id]/proof">) {
  const auth = await authorize(request, ctx);
  if ("denied" in auth) return auth.denied;
  const { token, id } = auth;
  const body = (await readJson<{ key?: unknown }>(request)) ?? {};
  const key = typeof body.key === "string" ? body.key : "";
  if (!proofKeyPattern(id).test(key)) return jsonError(400, "File bukti gak valid.");

  const head = await headObject(privateBucket(), key);
  if (!head) return jsonError(400, "File bukti belum keupload. Coba upload ulang ya.");
  const contentType = head.ContentType ?? "";
  if (!IMAGE_TYPES[contentType] || (head.ContentLength ?? 0) > MAX_PROOF_SIZE) return jsonError(400, "File bukti gak valid.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = proofCheckRef(db, id);
  try {
    await db.runTransaction(async (tx) => {
      const [snap, internalSnap] = await Promise.all([tx.get(ref), tx.get(internalRef)]);
      const order = snap.data() as Order | undefined;
      const blocked = adminProofBlock(order);
      if (blocked) throw new HttpError(blocked.status, blocked.error);
      const oldRef = previousReference(order, internalSnap.data() as { reference?: string | null } | undefined);
      const release = oldRef ? await releaseReferenceTx(db, tx, oldRef, id) : null;
      release?.();
      if (internalSnap.exists) tx.delete(internalRef);
      tx.update(ref, uploadPatch(adminUploadInput(key, contentType, token.email ?? token.uid), fieldOps));
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan bukti bayar. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
export const PUT = withQuota(putHandler);
