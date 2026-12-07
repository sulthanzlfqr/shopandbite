import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { tsToLocal, toLocalIso } from "@/lib/data/convert";
import { autoCompleteDue, completePatch } from "@/lib/order-complete";
import { loadPaymentSettings } from "@/lib/server/orders";
import type { Order } from "@/lib/types";

export async function autoCompleteOrders(db: Firestore) {
  const settings = await loadPaymentSettings(db);
  const days = settings.autoCompleteDays;
  const snap = await db.collection("orders").where("status", "in", ["ready-to-ship", "shipping"]).limit(300).get();
  const nowMs = Date.now();
  const now = toLocalIso(new Date(nowMs));
  const done: string[] = [];
  for (const d of snap.docs) {
    const data = d.data() as Order & { updatedAt?: unknown };
    const fallback = data.updatedAt ? tsToLocal(data.updatedAt) : null;
    if (!autoCompleteDue(data, days, nowMs, fallback)) continue;
    const ok = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(d.ref);
      const order = fresh.data() as (Order & { updatedAt?: unknown }) | undefined;
      if (!order) return false;
      const freshFallback = order.updatedAt ? tsToLocal(order.updatedAt) : null;
      if (!autoCompleteDue(order, days, nowMs, freshFallback)) return false;
      tx.update(d.ref, { ...completePatch("system", now), updatedAt: FieldValue.serverTimestamp() });
      return true;
    });
    if (ok) done.push(d.id);
  }
  return done;
}
