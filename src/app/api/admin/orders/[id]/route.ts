import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { decideCancel, markItemRefunded, markRefunded, refundItem, replaceItem, type RuleResult } from "@/lib/order-rules";
import { isAdmin, jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import type { Order, Product } from "@/lib/types";

const ACTIONS = ["approve-cancel", "reject-cancel", "mark-refunded", "replace-item", "refund-item", "mark-item-refunded"] as const;
type Action = (typeof ACTIONS)[number];

type Body = { action?: unknown; note?: unknown; refundedAt?: unknown; productId?: unknown; replacementId?: unknown };

export async function POST(request: Request, ctx: RouteContext<"/api/admin/orders/[id]">) {
  const token = await verifyRequest(request);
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

  try {
    await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order) throw new HttpError(404, "Pesanan gak ketemu.");
      const batchRef = action === "approve-cancel" && order.batchId ? db.collection("batches").doc(order.batchId) : null;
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
          result = replaceItem(order, { productId: body.productId, replacement, by, now });
          break;
        case "refund-item":
          result = refundItem(order, { productId: body.productId, by, now });
          break;
        case "mark-item-refunded":
          result = markItemRefunded(order, { productId: body.productId, note: body.note, refundedAt: body.refundedAt, now });
          break;
      }
      if ("error" in result) throw new HttpError(result.status, result.error);
      tx.update(ref, { ...result.patch, updatedAt: FieldValue.serverTimestamp() });
      if (result.cancelled && batchRef && batchExists) tx.update(batchRef, { orderCount: FieldValue.increment(-1) });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan perubahan. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}
