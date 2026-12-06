import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { toLocalIso } from "@/lib/data/convert";
import { CONFIRMATION_DOC, dadakanExpired, expireDadakanUpdate } from "@/lib/dadakan";
import { INTERNAL_COLLECTION } from "@/lib/proof/state";
import { voucherWrites } from "@/lib/server/vouchers";
import type { Order } from "@/lib/types";

export function confirmationRef(db: Firestore, orderId: string) {
  return db.collection("orders").doc(orderId).collection(INTERNAL_COLLECTION).doc(CONFIRMATION_DOC);
}

export async function finalizeExpiredDadakan(db: Firestore, orderId: string) {
  const ref = db.collection("orders").doc(orderId);
  return db.runTransaction(async (tx) => {
    const order = (await tx.get(ref)).data() as Order | undefined;
    if (!order) return false;
    const nowIso = toLocalIso(new Date());
    const update = expireDadakanUpdate(order, orderId, nowIso, voucherWrites(db, tx));
    if (!update) return false;
    tx.update(ref, { ...update.patch, updatedAt: FieldValue.serverTimestamp() });
    tx.set(confirmationRef(db, orderId), { ...update.internal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
}

export async function finalizeExpiredAmong(db: Firestore, orders: { id: string; data: Record<string, unknown> }[]) {
  const nowIso = toLocalIso(new Date());
  const expired = orders.filter((o) => dadakanExpired(o.data as Order, nowIso));
  const results = await Promise.allSettled(expired.map((o) => finalizeExpiredDadakan(db, o.id)));
  return results.filter((r) => r.status === "fulfilled" && r.value).length;
}

export async function finalizeAllExpiredDadakan(db: Firestore) {
  const snap = await db.collection("orders").where("confirmation.status", "==", "pending").limit(200).get();
  return finalizeExpiredAmong(db, snap.docs.map((d) => ({ id: d.id, data: d.data() })));
}
