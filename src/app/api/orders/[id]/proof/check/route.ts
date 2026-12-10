import { ORDER_TYPE_LABEL, orderTypeOf } from "@/lib/dadakan";
import { orderStatusLabel } from "@/lib/order-status";
import { Timestamp } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { paymentMethodLabel } from "@/lib/format";
import type { ProofNotifyEvent } from "@/lib/notify/messages";
import { notifyAdmin } from "@/lib/server/notify";
import { runProofCheck } from "@/lib/proof/check";
import { preprocessProof } from "@/lib/proof/image";
import { MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { getObjectBuffer, privateBucket } from "@/lib/r2";
import { jsonError, ownerEmails, verifyRequest } from "@/lib/server/auth";
import { isAdminToken } from "@/lib/admin-check";
import { loadPaymentSettings, normalizeOrderId } from "@/lib/server/orders";
import { fieldOps, firestoreClaimStore, geminiExtractor, geminiModel, proofCheckRef, recipientNames, takeCheckSlot } from "@/lib/server/proof";
import { CHECKABLE, checkWrites, previousReference } from "@/lib/proof/internal";
import type { Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

export const maxDuration = 60;

type OrderDoc = Pick<Order, "customerId" | "status" | "paymentStatus" | "total" | "proofCheck" | "paymentMethod"> & Partial<Pick<Order, "orderType" | "queue" | "confirmation">> & { proof?: { key?: string } | null; createdAt?: unknown };

async function postHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/proof/check">) {
  const started = Date.now();
  const token = await verifyRequest(request, true);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const admin = isAdminToken(token, ownerEmails());

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const internalRef = proofCheckRef(db, id);
  const [snap, internalSnap] = await Promise.all([ref.get(), internalRef.get()]);
  const order = snap.data() as OrderDoc | undefined;
  if (!order || (!admin && order.customerId !== token.uid)) return jsonError(404, "Pesanan gak ketemu.");
  if (order.status === "cancelled") return jsonError(409, "Pesanan ini udah dibatalkan.");
  if (!CHECKABLE.includes(order.paymentStatus)) return jsonError(409, "Pembayaran pesanan ini udah diproses.");
  const key = order.proof?.key;
  if (!key) return jsonError(400, "Belum ada bukti bayar yang diupload.");

  const notifyProof = (check: ProofNotifyEvent["check"]) => {
    if (admin) return;
    after(async () => {
      const settings = await loadPaymentSettings(db).catch(() => null);
      await notifyAdmin({ type: "proof", orderId: id, proofKey: key, total: order.total, paymentMethod: paymentMethodLabel(order.paymentMethod, settings?.bankAccounts), check, orderType: ORDER_TYPE_LABEL[orderTypeOf(order)], statusLabel: orderStatusLabel({ ...order, proof: order.proof ? (order.proof as Order["proof"]) : null }) });
    });
  };

  if (!admin) {
    const slot = await takeCheckSlot(db, token.uid);
    if (!slot.allowed) {
      notifyProof(null);
      return jsonError(429, "Terlalu sering. Coba lagi beberapa menit lagi ya.");
    }
  }

  const image = await getObjectBuffer(privateBucket(), key, MAX_PROOF_SIZE).catch(() => null);
  if (!image) {
    notifyProof(null);
    return jsonError(400, "File bukti gak bisa dibaca. Coba upload ulang ya.");
  }

  const createdAtMs = order.createdAt instanceof Timestamp ? order.createdAt.toMillis() : Date.now();
  const extract = geminiExtractor();
  const result = await runProofCheck(
    { ...firestoreClaimStore(db), extract, preprocess: preprocessProof, model: extract ? geminiModel() : null, now: Date.now },
    { orderId: id, total: order.total, createdAtMs, recipientNames: await recipientNames(db), image, previousReference: previousReference(order, internalSnap.data() as { reference?: string | null } | undefined) },
  );

  try {
    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(ref)).data() as OrderDoc | undefined;
      if (!fresh || fresh.proof?.key !== key) throw new Error("stale");
      const writes = checkWrites(result, key, fresh.paymentStatus, fieldOps);
      tx.set(internalRef, writes.internal);
      tx.update(ref, writes.orderPatch);
    });
  } catch {
    if (result.reference) await firestoreClaimStore(db).releaseReference(result.reference, id).catch(() => {});
    return jsonError(409, "Bukti udah diganti, cek ulang dibatalkan.");
  }

  notifyProof({ status: result.status, reasons: result.reasons });
  console.info(JSON.stringify({ event: "proof-check", orderId: id, status: result.status, ms: Date.now() - started }));
  return Response.json(admin ? { ok: true, status: result.status } : { ok: true, reupload: result.status === "unreadable" && result.unclear });
}

export const POST = withQuota(postHandler);
