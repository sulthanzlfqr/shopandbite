import "server-only";

import type { Firestore } from "firebase-admin/firestore";
import { CHARGE_ID, chargeInternalDoc } from "@/lib/extra-charges";
import { INTERNAL_COLLECTION } from "@/lib/proof/state";
import { normalizeOrderId } from "@/lib/server/orders";

export function chargeCheckRef(db: Firestore, orderId: string, chargeId: string) {
  return db.collection("orders").doc(orderId).collection(INTERNAL_COLLECTION).doc(chargeInternalDoc(chargeId));
}

export async function chargeParams(ctx: { params: Promise<{ id: string; chargeId: string }> }) {
  const params = await ctx.params;
  const id = normalizeOrderId(params.id);
  const chargeId = typeof params.chargeId === "string" && CHARGE_ID.test(params.chargeId) ? params.chargeId : null;
  return id && chargeId ? { id, chargeId } : null;
}
