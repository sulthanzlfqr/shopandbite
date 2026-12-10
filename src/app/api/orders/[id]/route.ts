import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isId, parseNotes } from "@/lib/order-input";
import { customerEditGuard } from "@/lib/order-rules";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import type { Address, Order } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

async function patchHandler(request: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const body = (await readJson<{ notes?: unknown; addressId?: unknown; items?: unknown }>(request)) ?? {};
  if (body.items !== undefined) return jsonError(400, "Item pesanan gak bisa diubah. Buat pesanan baru buat nambah, terus konfirmasi ke admin ya.");
  if (body.notes === undefined && body.addressId === undefined) return jsonError(400, "Gak ada perubahan yang dikirim.");

  const patch: Record<string, unknown> = {};
  if (body.notes !== undefined) {
    const notes = parseNotes(body.notes);
    if (typeof notes !== "string") return jsonError(400, notes.error);
    patch.notes = notes || null;
  }

  const db = adminDb();
  if (body.addressId !== undefined) {
    if (!isId(body.addressId)) return jsonError(400, "Alamat gak valid.");
    const snap = await db.collection("customers").doc(token.uid).collection("addresses").doc(body.addressId).get();
    if (!snap.exists) return jsonError(400, "Alamat pengiriman gak ditemukan.");
    const a = snap.data() as Address;
    patch.address = {
      id: snap.id,
      label: a.label,
      recipientName: a.recipientName,
      phone: a.phone,
      address: a.address,
      province: a.province,
      city: a.city,
      district: a.district,
      postalCode: a.postalCode,
      instructions: a.instructions ?? "",
    };
  }

  const ref = db.collection("orders").doc(id);
  try {
    await db.runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data() as Order | undefined;
      if (!order || order.customerId !== token.uid) throw new HttpError(404, "Pesanan gak ketemu.");
      const guard = customerEditGuard(order);
      if (guard && "error" in guard) throw new HttpError(guard.status, guard.error);
      if (patch.address && order.delivery !== "courier") throw new HttpError(400, "Pesanan ini diambil sendiri, gak pakai alamat.");
      tx.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan perubahan. Coba lagi ya.");
  }
  return Response.json({ ok: true });
}

export const PATCH = withQuota(patchHandler);
