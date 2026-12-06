import "server-only";

import { FieldValue, type DocumentReference, type Firestore, type Query, type Transaction } from "firebase-admin/firestore";
import { takeSlot } from "@/lib/proof/rate-limit";
import type { VoucherReads, VoucherWrites } from "@/lib/voucher-redeem";
import { VOUCHER_ATTEMPT_LIMIT, VOUCHER_ATTEMPT_WINDOW_MS } from "@/lib/vouchers";
import type { Voucher } from "@/lib/types";

export function voucherFromDoc(code: string, d: Record<string, unknown> | undefined): Voucher | null {
  if (!d) return null;
  return {
    code,
    type: d.type === "amount" || d.type === "free-fee" ? d.type : "percent",
    value: typeof d.value === "number" ? d.value : 0,
    maxDiscount: typeof d.maxDiscount === "number" ? d.maxDiscount : null,
    minSubtotal: typeof d.minSubtotal === "number" ? d.minSubtotal : 0,
    startsAt: typeof d.startsAt === "string" ? d.startsAt : "",
    endsAt: typeof d.endsAt === "string" ? d.endsAt : "",
    quota: typeof d.quota === "number" ? d.quota : null,
    perUserLimit: typeof d.perUserLimit === "number" ? d.perUserLimit : 1,
    firstOrderOnly: d.firstOrderOnly === true,
    restaurantIds: Array.isArray(d.restaurantIds) ? d.restaurantIds.filter((x): x is string => typeof x === "string") : [],
    batchIds: Array.isArray(d.batchIds) ? d.batchIds.filter((x): x is string => typeof x === "string") : [],
    active: d.active === true,
    usedCount: typeof d.usedCount === "number" ? d.usedCount : 0,
    totalDiscount: typeof d.totalDiscount === "number" ? d.totalDiscount : 0,
  };
}

type Getter = Pick<Transaction, "get">;

export function voucherReads(db: Firestore, tx?: Getter): VoucherReads {
  const doc = (ref: DocumentReference) => (tx ? tx.get(ref) : ref.get());
  const query = (q: Query) => (tx ? tx.get(q) : q.get());
  return {
    async voucher(code) {
      const snap = await doc(db.collection("vouchers").doc(code));
      return voucherFromDoc(code, snap.data());
    },
    async userUses(code, uid) {
      const snap = await doc(db.collection("vouchers").doc(code).collection("users").doc(uid));
      const count = snap.data()?.count;
      return typeof count === "number" ? count : 0;
    },
    async hasPriorOrder(uid) {
      const snap = await query(db.collection("orders").where("customerId", "==", uid).limit(20));
      return snap.docs.some((d) => d.data().status !== "cancelled");
    },
  };
}

export function voucherWrites(db: Firestore, tx: Transaction): VoucherWrites {
  const apply = (code: string, uid: string, orderId: string, discount: number, sign: 1 | -1) => {
    const ref = db.collection("vouchers").doc(code);
    tx.set(ref, { usedCount: FieldValue.increment(sign), totalDiscount: FieldValue.increment(sign * discount), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(ref.collection("users").doc(uid), { count: FieldValue.increment(sign), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(ref.collection("redemptions").doc(orderId), { uid, orderId, discount, released: sign === -1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  };
  return {
    redeem: (code, uid, orderId, discount) => apply(code, uid, orderId, discount, 1),
    release: (code, uid, orderId, discount) => apply(code, uid, orderId, discount, -1),
  };
}

export async function takeRateSlot(db: Firestore, key: string, limit: number, windowMs: number, now = Date.now()) {
  const ref = db.collection("rateLimits").doc(key);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const slot = takeSlot(snap.data()?.history, now, limit, windowMs);
    if (slot.allowed) tx.set(ref, { history: slot.history, updatedAt: FieldValue.serverTimestamp() });
    return slot;
  });
}

export function takeVoucherAttempt(db: Firestore, uid: string) {
  return takeRateSlot(db, `voucher_${uid}`, VOUCHER_ATTEMPT_LIMIT, VOUCHER_ATTEMPT_WINDOW_MS);
}
