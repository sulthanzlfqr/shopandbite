import { randomInt } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { newChargeId, waiveCharge } from "@/lib/extra-charges";
import { completionNeedsConfirm, OUTSTANDING_COMPLETE_MESSAGE } from "@/lib/price-adjust";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/format";
import { INTERNAL_COLLECTION, stateForPayment } from "@/lib/proof/state";
import { appendWaLog, isWaTemplateId, QUEUE_NOTIFY_TEMPLATE, templateDef, WA_LOG_DOC, type WaTemplateId } from "@/lib/wa-templates";
import { notifiedPatch } from "@/lib/owner-actions";
import { resetUploadsPatch } from "@/lib/proof/admin-upload";
import { fieldOps } from "@/lib/server/proof";
import { cancelRefundPlan, decideCancel, markItemRefunded, markRefunded, refundItem, replaceItem, type RuleResult } from "@/lib/order-rules";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError, loadPaymentSettings, loadReplacePricing, normalizeOrderId } from "@/lib/server/orders";

import { voucherWrites } from "@/lib/server/vouchers";
import { releaseOnStatusChange } from "@/lib/voucher-redeem";
import { decideDadakanUpdate, expireDadakanUpdate, orderTypeOf } from "@/lib/dadakan";
import { adminCompletePatch, handoverPatch } from "@/lib/order-complete";
import { decideRejoin, queueNotifyUpdate, queueStatusUpdate } from "@/lib/antri";
import { adminStatusChangeError, antriPaymentPatch } from "@/lib/order-status";
import { confirmationRef } from "@/lib/server/dadakan";
import { reviewsChanged } from "@/lib/server/catalog-changes";
import { deleteConfirmOk, reviewIdFor } from "@/lib/test-orders";
import { hardDeleteOrder, markTestOrder } from "@/lib/server/test-orders";
import type { Order, OrderStatus, PaymentStatus, Product } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

const ACTIONS = ["approve-cancel", "reject-cancel", "mark-refunded", "replace-item", "refund-item", "mark-item-refunded", "reset-proof-uploads", "accept-dadakan", "reject-dadakan", "waive-extra-charge", "queue-status", "queue-notify", "rejoin-decision", "wa-log", "wa-manual", "mark-test", "update"] as const;
type Action = (typeof ACTIONS)[number];

type Body = {
  action?: unknown;
  note?: unknown;
  deliverBy?: unknown;
  queueStatus?: unknown;
  refundedAt?: unknown;
  productId?: unknown;
  replacementId?: unknown;
  status?: unknown;
  paymentStatus?: unknown;
  proofUploaded?: unknown;
  courierTracking?: unknown;
  courierName?: unknown;
  trackingUrl?: unknown;
  templateId?: unknown;
  scheduledDate?: unknown;
  resolution?: unknown;
  chargeId?: unknown;
  confirmOutstanding?: unknown;
  kind?: unknown;
  approve?: unknown;
  isTest?: unknown;
  confirm?: unknown;
  stockAsk?: unknown;
};

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,100}$/;

function parseStockAsk(raw: unknown): { productId: string; deadline: string } | null | { error: string } {
  if (raw === undefined || raw === null) return null;
  const v = raw as { productId?: unknown; deadline?: unknown };
  if (typeof v !== "object" || typeof v.productId !== "string" || !PRODUCT_ID.test(v.productId)) return { error: "Item stok gak valid." };
  if (typeof v.deadline !== "string" || !LOCAL_TIME.test(v.deadline)) return { error: "Batas jawab gak valid." };
  return { productId: v.productId, deadline: v.deadline };
}

function validTrackingUrl(v: string) {
  if (v.length > 300 || !v.toLowerCase().startsWith("https://")) return false;
  try {
    return !!new URL(v).hostname;
  } catch {
    return false;
  }
}

function parseUpdate(body: Body): { patch: Record<string, unknown>; status?: OrderStatus } | { error: string } {
  const patch: Record<string, unknown> = {};
  let status: OrderStatus | undefined;
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !(body.status in ORDER_STATUS_LABEL)) return { error: "Status pesanan gak valid." };
    status = body.status as OrderStatus;
    patch.status = status;
  }
  if (body.paymentStatus !== undefined) {
    if (typeof body.paymentStatus !== "string" || !(body.paymentStatus in PAYMENT_STATUS_LABEL)) return { error: "Status pembayaran gak valid." };
    patch.paymentStatus = body.paymentStatus as PaymentStatus;
  }
  if (body.proofUploaded !== undefined) {
    if (typeof body.proofUploaded !== "boolean") return { error: "Data bukti gak valid." };
    patch.proofUploaded = body.proofUploaded;
  }
  if (body.courierTracking !== undefined) {
    if (body.courierTracking === null || body.courierTracking === "") patch.courierTracking = FieldValue.delete();
    else if (typeof body.courierTracking === "string" && body.courierTracking.trim().length <= 100) patch.courierTracking = body.courierTracking.trim();
    else return { error: "Nomor resi maksimal 100 karakter." };
  }
  if (body.courierName !== undefined) {
    if (body.courierName === null || body.courierName === "") patch.courierName = FieldValue.delete();
    else if (typeof body.courierName === "string" && body.courierName.trim().length <= 60) patch.courierName = body.courierName.trim();
    else return { error: "Nama kurir maksimal 60 karakter." };
  }
  if (body.trackingUrl !== undefined) {
    if (body.trackingUrl === null || body.trackingUrl === "") patch.trackingUrl = FieldValue.delete();
    else if (typeof body.trackingUrl === "string" && validTrackingUrl(body.trackingUrl.trim())) patch.trackingUrl = body.trackingUrl.trim();
    else return { error: "Link lacak harus diawali https:// dan maksimal 300 karakter." };
  }
  if (!Object.keys(patch).length) return { error: "Gak ada perubahan yang dikirim." };
  return { patch, status };
}

async function postHandler(request: Request, ctx: RouteContext<"/api/admin/orders/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<Body>(request)) ?? {};
  const action = ACTIONS.includes(body.action as Action) ? (body.action as Action) : null;
  if (!action) return jsonError(400, "Aksi gak valid.");

  const db = adminDb();
  const ref = db.collection("orders").doc(id);
  const by = token.email ?? token.uid;
  const now = toLocalIso(new Date());

  let replacement: Product | undefined;
  if (action === "replace-item") {
    if (typeof body.replacementId !== "string" || !body.replacementId || body.replacementId.includes("/")) return jsonError(400, "Pilih produk pengganti.");
    const snap = await db.collection("products").doc(body.replacementId).get();
    replacement = snap.exists ? { ...(snap.data() as Product), id: snap.id } : undefined;
  }
  const replacePricing = replacement ? await loadReplacePricing(db, replacement.restaurantId) : undefined;

  if (action === "mark-test") {
    try {
      const res = await markTestOrder(db, id, body.isTest, by);
      if (res.reviewHidden) await reviewsChanged([reviewIdFor(id)]);
      return Response.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.status, err.message);
      return jsonError(500, "Gagal menyimpan perubahan. Coba lagi ya.");
    }
  }

  const rejoinMinutes = action === "rejoin-decision" ? (await loadPaymentSettings(db)).antri.rejoinMinutes : 0;
  const update = action === "update" ? parseUpdate(body) : null;
  if (action === "wa-log" && !isWaTemplateId(body.templateId)) return jsonError(400, "Template WA gak valid.");
  const stockAsk = action === "wa-log" ? parseStockAsk(body.stockAsk) : null;
  if (stockAsk && "error" in stockAsk) return jsonError(400, stockAsk.error);
  if (update && "error" in update) return jsonError(400, update.error);

  try {
    const outcome = await db.runTransaction(async (tx): Promise<"expired" | void> => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order) throw new HttpError(404, "Pesanan gak ketemu.");
      if (action === "accept-dadakan" || action === "reject-dadakan") {
        const writes = voucherWrites(db, tx);
        const expired = expireDadakanUpdate(order, id, now, writes);
        if (expired) {
          tx.update(ref, { ...expired.patch, updatedAt: FieldValue.serverTimestamp() });
          tx.set(confirmationRef(db, id), { ...expired.internal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          return "expired";
        }
        const decided = decideDadakanUpdate(order, id, { accept: action === "accept-dadakan", scheduledDate: body.scheduledDate, deliverBy: body.deliverBy, note: body.note, by, nowIso: now }, writes);
        if ("error" in decided) throw new HttpError(decided.status, decided.error);
        tx.update(ref, { ...decided.patch, updatedAt: FieldValue.serverTimestamp() });
        tx.set(confirmationRef(db, id), { ...decided.internal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        return;
      }
      if (action === "wa-log") {
        const templateId = body.templateId as WaTemplateId;
        const logRef = ref.collection(INTERNAL_COLLECTION).doc(WA_LOG_DOC);
        const logs = (await tx.get(logRef)).data()?.logs;
        const kind = QUEUE_NOTIFY_TEMPLATE[templateId];
        const queued = kind ? queueNotifyUpdate(order, kind, now) : null;
        if (queued && "error" in queued) throw new HttpError(queued.status, queued.error);
        tx.set(logRef, { logs: appendWaLog(logs, { templateId, label: templateDef(templateId).label, at: now, by }), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        const notified = notifiedPatch(queued ? { ...order, ...queued.patch } as Order : order, now, templateId);
        const asks = stockAsk && !("error" in stockAsk) ? { stockAsks: [...(Array.isArray(order.stockAsks) ? order.stockAsks : []).filter((a) => a.productId !== stockAsk.productId), { ...stockAsk, at: now }].slice(-30) } : {};
        const patch = { ...(queued?.patch ?? {}), ...(notified ?? {}), ...asks };
        if (Object.keys(patch).length) tx.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp() });
        return;
      }
      if (action === "wa-manual") {
        const notified = notifiedPatch(order, now, undefined, true);
        if (!notified) throw new HttpError(409, "Status pesanan ini gak perlu dikabari.");
        tx.update(ref, { ...notified, updatedAt: FieldValue.serverTimestamp() });
        return;
      }
      if (action === "queue-status") {
        const res = queueStatusUpdate(order, body.queueStatus, { by, now });
        if ("error" in res) throw new HttpError(res.status, res.error);
        tx.update(ref, { ...res.patch, updatedAt: FieldValue.serverTimestamp() });
        return;
      }
      if (action === "queue-notify" || action === "rejoin-decision") {
        const res = action === "queue-notify" ? queueNotifyUpdate(order, body.kind, now) : decideRejoin(order, { approve: body.approve, minutes: rejoinMinutes, by, now });
        if ("error" in res) throw new HttpError(res.status, res.error);
        tx.update(ref, { ...res.patch, updatedAt: FieldValue.serverTimestamp() });
        return;
      }
      if (update && !("error" in update)) {
        const statusError = adminStatusChangeError(order, update.status, now);
        if (statusError) throw new HttpError(409, statusError);
        if (completionNeedsConfirm(order, update.status) && body.confirmOutstanding !== true) throw new HttpError(409, OUTSTANDING_COMPLETE_MESSAGE);
        const toggled = update.status !== undefined && (order.status === "cancelled") !== (update.status === "cancelled") && order.isTest !== true;
        const statusBatch = toggled && order.batchId ? db.collection("batches").doc(order.batchId) : null;
        const statusBatchExists = statusBatch ? (await tx.get(statusBatch)).exists : false;
        const voucherPatch = order.isTest === true ? {} : releaseOnStatusChange(order, id, update.status, voucherWrites(db, tx));
        const plan = update.status === "cancelled" && order.status !== "cancelled" && !order.refund ? cancelRefundPlan(order) : null;
        const refundPatch = plan ? { refund: { status: "pending", amount: plan.amount, ...(plan.needsCheck ? { needsCheck: true } : {}) } } : {};
        const nextState = update.patch.paymentStatus && order.proof ? stateForPayment(update.patch.paymentStatus as Order["paymentStatus"], order.proofState) : undefined;
        const statePatch = nextState && nextState !== order.proofState ? { proofState: nextState } : {};
        const antriPatch = update.status === undefined ? antriPaymentPatch(order, update.patch.paymentStatus as Order["paymentStatus"] | undefined) : {};
        const completion = orderTypeOf(order) === "antri" ? {} : { ...handoverPatch(order, update.status, now), ...adminCompletePatch(order, update.status, now) };
        tx.update(ref, { ...update.patch, ...antriPatch, ...voucherPatch, ...refundPatch, ...statePatch, ...completion, updatedAt: FieldValue.serverTimestamp() });
        if (statusBatch && statusBatchExists) tx.update(statusBatch, { orderCount: FieldValue.increment(update.status === "cancelled" ? -1 : 1) });
        return;
      }
      if (action === "waive-extra-charge") {
        const waived = waiveCharge(order, body.chargeId, { note: body.note, by, now });
        if ("error" in waived) throw new HttpError(waived.status, waived.error);
        tx.update(ref, { extraCharges: waived.extraCharges, updatedAt: FieldValue.serverTimestamp() });
        return;
      }
      if (action === "reset-proof-uploads") {
        if (order.status === "cancelled") throw new HttpError(409, "Pesanan ini udah dibatalkan.");
        tx.update(ref, resetUploadsPatch(fieldOps));
        return;
      }
      const batchRef = action === "approve-cancel" && order.batchId && order.isTest !== true ? db.collection("batches").doc(order.batchId) : null;
      const batchExists = batchRef ? (await tx.get(batchRef)).exists : false;
      let result: RuleResult;
      switch (action) {
        case "approve-cancel":
        case "reject-cancel":
          result = decideCancel(order, { approve: action === "approve-cancel", note: body.note, by, now });
          break;
        case "mark-refunded":
          result = markRefunded(order, { note: body.note, refundedAt: body.refundedAt, by, now });
          break;
        case "replace-item":
          result = replaceItem(order, { productId: body.productId, replacement, resolution: body.resolution, note: body.note, chargeId: newChargeId(() => randomInt(0, 1_000_000_000) / 1_000_000_000), pricing: replacePricing, by, now });
          break;
        case "refund-item":
          result = refundItem(order, { productId: body.productId, by, now });
          break;
        case "mark-item-refunded":
          result = markItemRefunded(order, { productId: body.productId, note: body.note, refundedAt: body.refundedAt, now });
          break;
        default:
          throw new HttpError(400, "Aksi gak valid.");
      }
      if ("error" in result) throw new HttpError(result.status, result.error);
      const voucherPatch = result.cancelled && order.isTest !== true ? releaseOnStatusChange(order, id, "cancelled", voucherWrites(db, tx)) : {};
      tx.update(ref, { ...result.patch, ...voucherPatch, updatedAt: FieldValue.serverTimestamp() });
      if (result.cancelled && batchRef && batchExists) tx.update(batchRef, { orderCount: FieldValue.increment(-1) });
    });
    if (outcome === "expired") return jsonError(409, "Batas waktu konfirmasi udah lewat, order ini otomatis dibatalkan.");
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan perubahan. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

async function deleteHandler(request: Request, ctx: RouteContext<"/api/admin/orders/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<Body>(request)) ?? {};
  if (!deleteConfirmOk([id], body.confirm)) return jsonError(400, "Ketik ID pesanan persis buat konfirmasi hapus permanen.");
  try {
    const result = await hardDeleteOrder(adminDb(), id, token.email ?? token.uid);
    if (result.reviewDeleted) await reviewsChanged([reviewIdFor(id)]);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menghapus pesanan. Coba lagi ya.");
  }
}

export const POST = withQuota(postHandler);
export const DELETE = withQuota(deleteHandler);
