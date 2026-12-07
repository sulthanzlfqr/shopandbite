import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { toLocalIso } from "@/lib/data/convert";
import { orderTypeOf } from "@/lib/dadakan";
import { INTERNAL_COLLECTION } from "@/lib/proof/state";
import { deleteObject, deletePrefix, privateBucket, publicBucket } from "@/lib/r2";
import { HttpError } from "@/lib/server/orders";
import { nextStats, statsRef, unpublishPhoto } from "@/lib/server/reviews";
import { voucherWrites } from "@/lib/server/vouchers";
import { AUDIT_COLLECTION, orderDeletePlan, reviewIdFor, testMarkPlan, type DeletePlan } from "@/lib/test-orders";
import type { Order, Review } from "@/lib/types";

function audit(db: Firestore) {
  return db.collection(AUDIT_COLLECTION).doc();
}

export async function markTestOrder(db: Firestore, id: string, next: unknown, by: string) {
  const ref = db.collection("orders").doc(id);
  const reviewRef = db.collection("reviews").doc(reviewIdFor(id));
  const metaRef = db.collection("reviewMeta").doc(reviewIdFor(id));
  const now = toLocalIso(new Date());
  let removedPhoto: string | null = null;
  await db.runTransaction(async (tx) => {
    removedPhoto = null;
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, "Pesanan gak ketemu.");
    const order = snap.data() as Order;
    const plan = testMarkPlan(order, next, now);
    if ("error" in plan) throw new HttpError(plan.status, plan.error);
    const batchRef = plan.batchDelta && order.batchId ? db.collection("batches").doc(order.batchId) : null;
    const [batchSnap, reviewSnap, metaSnap, statsSnap] = await Promise.all([
      batchRef ? tx.get(batchRef) : Promise.resolve(null),
      plan.hideReview ? tx.get(reviewRef) : Promise.resolve(null),
      plan.hideReview ? tx.get(metaRef) : Promise.resolve(null),
      plan.hideReview ? tx.get(statsRef(db)) : Promise.resolve(null),
    ]);
    if (plan.voucher) {
      const writes = voucherWrites(db, tx);
      writes[plan.voucher.kind](plan.voucher.code, plan.voucher.uid, id, plan.voucher.discount);
    }
    if (batchRef && batchSnap?.exists) tx.update(batchRef, { orderCount: FieldValue.increment(plan.batchDelta) });
    const review = reviewSnap?.exists ? (reviewSnap.data() as Review) : null;
    if (review && review.status === "published") {
      tx.update(reviewRef, { status: "hidden", hiddenReason: "test-order", photoUrl: null, moderatedBy: by, moderatedAt: FieldValue.serverTimestamp() });
      tx.set(statsRef(db), nextStats(statsSnap?.data(), review.rating, -1));
      const publicKey = metaSnap?.data()?.publicPhotoKey;
      if (typeof publicKey === "string" && publicKey) {
        removedPhoto = publicKey;
        tx.set(metaRef, { publicPhotoKey: null }, { merge: true });
      }
    }
    tx.update(ref, { ...plan.patch, updatedAt: FieldValue.serverTimestamp() });
    tx.set(audit(db), { action: next ? "order-mark-test" : "order-unmark-test", orderId: id, by, at: now, createdAt: FieldValue.serverTimestamp() });
  });
  if (removedPhoto) await unpublishPhoto(removedPhoto).catch(() => false);
  return { reviewHidden: !!removedPhoto };
}

export type DeleteResult = { id: string; filesRemoved: number; fileErrors: number; reviewDeleted: boolean };

export async function hardDeleteOrder(db: Firestore, id: string, by: string, opts: { onlyTest?: boolean } = {}): Promise<DeleteResult> {
  const ref = db.collection("orders").doc(id);
  const reviewRef = db.collection("reviews").doc(reviewIdFor(id));
  const metaRef = db.collection("reviewMeta").doc(reviewIdFor(id));
  const internal = await ref.collection(INTERNAL_COLLECTION).listDocuments();
  const now = toLocalIso(new Date());
  let plan: DeletePlan | null = null;
  let reviewDeleted = false;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, `Pesanan ${id} gak ketemu.`);
    const order = { ...(snap.data() as Order), id };
    if (opts.onlyTest && order.isTest !== true) throw new HttpError(409, `Pesanan ${id} bukan order tes.`);
    const batchRef = order.batchId ? db.collection("batches").doc(order.batchId) : null;
    const [reviewSnap, metaSnap, statsSnap, refsSnap, hashesSnap, batchSnap] = await Promise.all([
      tx.get(reviewRef),
      tx.get(metaRef),
      tx.get(statsRef(db)),
      tx.get(db.collection("paymentRefs").where("orderId", "==", id)),
      tx.get(db.collection("proofHashes").where("orderId", "==", id)),
      batchRef ? tx.get(batchRef) : Promise.resolve(null),
    ]);
    const review = reviewSnap.exists ? (reviewSnap.data() as Review) : null;
    const current = orderDeletePlan(order, review, metaSnap.data());
    plan = current;
    if (current.voucher) {
      const voucherRef = db.collection("vouchers").doc(current.voucher.code);
      if (current.voucher.release) {
        tx.set(voucherRef, { usedCount: FieldValue.increment(-1), totalDiscount: FieldValue.increment(-current.voucher.release.discount), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(voucherRef.collection("users").doc(current.voucher.uid), { count: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      tx.delete(voucherRef.collection("redemptions").doc(id));
    }
    if (current.batchDelta && batchRef && batchSnap?.exists) tx.update(batchRef, { orderCount: FieldValue.increment(current.batchDelta) });
    if (current.reviewStatsDelta && review) tx.set(statsRef(db), nextStats(statsSnap.data(), review.rating, current.reviewStatsDelta));
    for (const d of refsSnap.docs) tx.delete(d.ref);
    for (const d of hashesSnap.docs) tx.delete(d.ref);
    for (const r of internal) tx.delete(r);
    if (reviewSnap.exists) tx.delete(reviewRef);
    if (metaSnap.exists) tx.delete(metaRef);
    reviewDeleted = reviewSnap.exists;
    tx.delete(ref);
    tx.set(audit(db), {
      action: "order-delete",
      orderId: id,
      by,
      at: now,
      isTest: order.isTest === true,
      orderType: orderTypeOf(order),
      customerId: order.customerId ?? null,
      total: typeof order.total === "number" ? order.total : 0,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  const done = plan as DeletePlan | null;
  let filesRemoved = 0;
  let fileErrors = 0;
  if (done) {
    for (const prefix of done.privatePrefixes) {
      try {
        filesRemoved += await deletePrefix(privateBucket(), prefix);
      } catch {
        fileErrors += 1;
      }
    }
    const singles = [...done.privateKeys.map((k) => ["private", k] as const), ...done.publicKeys.map((k) => ["public", k] as const)];
    for (const [kind, key] of singles) {
      try {
        if (await deleteObject(kind === "private" ? privateBucket() : publicBucket(), key)) filesRemoved += 1;
        else fileErrors += 1;
      } catch {
        fileErrors += 1;
      }
    }
  }
  return { id, filesRemoved, fileErrors, reviewDeleted };
}

export async function testOrderIds(db: Firestore, limit = 500) {
  const snap = await db.collection("orders").where("isTest", "==", true).limit(limit).get();
  return snap.docs.map((d) => d.id);
}
