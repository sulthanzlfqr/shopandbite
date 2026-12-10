import { ORDER_TYPE_LABEL, orderTypeOf } from "@/lib/dadakan";
import { orderStatusLabel } from "@/lib/order-status";
import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { CHARGE_LABEL, chargeCheckUpdate, chargeClaimId, chargeCreatedMs, findCharge } from "@/lib/extra-charges";
import { paymentMethodLabel } from "@/lib/format";
import { runProofCheck } from "@/lib/proof/check";
import { preprocessProof } from "@/lib/proof/image";
import { MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { getObjectBuffer, privateBucket } from "@/lib/r2";
import { isAdmin, jsonError, verifyRequest } from "@/lib/server/auth";
import { chargeCheckRef, chargeParams } from "@/lib/server/charges";
import { notifyAdmin } from "@/lib/server/notify";
import { loadPaymentSettings } from "@/lib/server/orders";
import { firestoreClaimStore, geminiExtractor, geminiModel, recipientNames, takeCheckSlot } from "@/lib/server/proof";
import type { Order, ProofCheckStatus } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

export const maxDuration = 60;

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/charges/[chargeId]/check">) {
  const token = await verifyRequest(request, true);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const params = await chargeParams(ctx);
  if (!params) return jsonError(404, "Tagihan tambahan gak ketemu.");
  const { id, chargeId } = params;
  const uid = token.uid;
  const admin = isAdmin(token);

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = chargeCheckRef(db, id, chargeId);
  const [snap, internalSnap] = await Promise.all([ref.get(), internalRef.get()]);
  const order = snap.data() as Order | undefined;
  if (!order || (!admin && order.customerId !== uid)) return jsonError(404, "Pesanan gak ketemu.");
  const charge = findCharge(order, chargeId);
  if (!charge) return jsonError(404, "Tagihan tambahan gak ketemu.");
  if (charge.status !== "submitted" || !charge.proof?.key) return jsonError(409, "Belum ada bukti bayar baru buat tagihan ini.");
  const key = charge.proof.key;
  const claimId = chargeClaimId(id, chargeId);

  const notify = (check: { status: ProofCheckStatus; reasons: string[] } | null) => {
    if (admin && order.customerId !== uid) return;
    after(async () => {
      const settings = await loadPaymentSettings(db).catch(() => null);
      await notifyAdmin({ type: "proof", orderId: id, proofKey: key, total: charge.amount, paymentMethod: paymentMethodLabel(order.paymentMethod, settings?.bankAccounts), check, label: CHARGE_LABEL, orderType: ORDER_TYPE_LABEL[orderTypeOf(order)], statusLabel: orderStatusLabel(order) });
    });
  };

  if (!admin) {
    const slot = await takeCheckSlot(db, uid);
    if (!slot.allowed) {
      notify(null);
      return jsonError(429, "Terlalu sering. Coba lagi beberapa menit lagi ya.");
    }
  }

  const image = await getObjectBuffer(privateBucket(), key, MAX_PROOF_SIZE).catch(() => null);
  if (!image) {
    notify(null);
    return jsonError(400, "File bukti gak bisa dibaca. Coba upload ulang ya.");
  }

  const extract = geminiExtractor();
  const result = await runProofCheck(
    { ...firestoreClaimStore(db), extract, preprocess: preprocessProof, model: extract ? geminiModel() : null, now: Date.now },
    { orderId: claimId, total: charge.amount, createdAtMs: chargeCreatedMs(charge), recipientNames: await recipientNames(db), image, previousReference: (internalSnap.data()?.reference as string | null | undefined) ?? null },
  );

  try {
    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(ref)).data() as Order | undefined;
      const update = fresh ? chargeCheckUpdate(fresh, chargeId, key, result) : null;
      if (!update) throw new Error("stale");
      tx.set(internalRef, { ...result, proofKey: key, checkedAt: FieldValue.serverTimestamp() });
      tx.update(ref, { extraCharges: update.extraCharges, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch {
    if (result.reference) await firestoreClaimStore(db).releaseReference(result.reference, claimId).catch(() => {});
    return jsonError(409, "Bukti udah diganti, cek ulang dibatalkan.");
  }

  notify({ status: result.status, reasons: result.reasons });
  return Response.json(admin ? { ok: true, status: result.status } : { ok: true });
}

export const POST = withQuota(postHandler);
