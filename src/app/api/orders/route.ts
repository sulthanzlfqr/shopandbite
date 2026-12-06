import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, loadPaymentSettings, orderCode, parseCreateOrder } from "@/lib/server/orders";
import { priceOrder } from "@/lib/order-pricing";
import { paymentMethodAllowed } from "@/lib/payment-settings";
import { toLocalIso } from "@/lib/data/convert";
import { voucherReads, voucherWrites } from "@/lib/server/vouchers";
import { prepareRedemption } from "@/lib/voucher-redeem";
import { batchLabel } from "@/lib/availability";
import { BATCH_CLOSED_MESSAGE, batchOrderBlock, plainDoc } from "@/lib/catalog-data";
import { notifyAdmin } from "@/lib/server/notify";
import { takeRateSlot } from "@/lib/rate/slot";
import { ACTIVE_ORDER_SCAN, ACTIVE_UNPAID_MESSAGE, activeUnpaidCount, MAX_ACTIVE_UNPAID, ORDER_RATE, ORDER_RATE_MESSAGE, retryAfterSeconds } from "@/lib/rate/rules";
import type { Address, Batch, OrderAddressSnapshot, OrderItem, Product, Restaurant } from "@/lib/types";

function restaurantQty(items: OrderItem[]) {
  const map = new Map<string, { name: string; qty: number }>();
  for (const item of items) {
    const entry = map.get(item.restaurantId) ?? { name: item.restaurantName, qty: 0 };
    entry.qty += item.qty;
    map.set(item.restaurantId, entry);
  }
  return Array.from(map.values());
}

export async function POST(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const input = parseCreateOrder(await readJson(request));
  if ("error" in input) return jsonError(400, input.error);

  const db = adminDb();
  const settings = await loadPaymentSettings(db);
  if (!paymentMethodAllowed(input.paymentMethod, settings)) return jsonError(400, "Metode pembayaran ini lagi gak tersedia. Pilih transfer bank atau QRIS yang ada ya.");
  const batchRef = db.collection("batches").doc(input.batchId);
  const batchSnap = await batchRef.get();
  if (!batchSnap.exists) return jsonError(409, "Batch ini gak ditemukan. Pilih batch lain ya.");
  const batch = plainDoc<Batch>(batchSnap.id, batchSnap.data() ?? {});
  const early = batchOrderBlock(batch, new Date());
  if (early) return jsonError(409, early);

  const productSnaps = await db.getAll(...input.items.map((i) => db.collection("products").doc(i.productId)));
  const products: Product[] = [];
  for (const snap of productSnaps) {
    if (!snap.exists) return jsonError(409, "Ada menu yang udah gak tersedia. Cek keranjangmu ya.");
    products.push({ ...(snap.data() as Product), id: snap.id });
  }
  for (const p of products) {
    if (!Array.isArray(p.batchIds) || !p.batchIds.includes(input.batchId)) return jsonError(409, `${p.name} gak tersedia di batch ini.`);
    if (p.stock === "sold-out" || !p.isAvailable) return jsonError(409, `${p.name} lagi habis. Hapus dari keranjang dulu ya.`);
  }

  const restaurantIds = Array.from(new Set(products.map((p) => p.restaurantId)));
  const restaurantSnaps = await db.getAll(...restaurantIds.map((id) => db.collection("restaurants").doc(id)));
  const restaurants = new Map<string, Restaurant>();
  for (const snap of restaurantSnaps) {
    if (!snap.exists) return jsonError(409, "Ada resto yang udah gak tersedia. Cek keranjangmu ya.");
    const r = { ...(snap.data() as Restaurant), id: snap.id };
    if (!r.isAvailable) return jsonError(409, `${r.name} lagi gak tersedia. Hapus menunya dari keranjang dulu ya.`);
    restaurants.set(snap.id, r);
  }

  let address: OrderAddressSnapshot | null = null;
  if (input.delivery === "courier" && input.addressId) {
    const snap = await db.collection("customers").doc(token.uid).collection("addresses").doc(input.addressId).get();
    if (!snap.exists) return jsonError(400, "Alamat pengiriman gak ditemukan. Pilih ulang alamatnya ya.");
    const a = snap.data() as Address;
    address = {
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

  const priced = priceOrder(input.items, new Map(products.map((p) => [p.id, p])), restaurants, input.boxRestaurantIds);
  if ("error" in priced) return jsonError(400, priced.error);
  const { items, subtotal, jastipTotal, boxRestaurantIds, deliveryFee, total } = priced;

  const data = {
    customerId: token.uid,
    customerName: input.customerName,
    whatsapp: input.whatsapp,
    items,
    boxRestaurantIds,
    restaurantIds,
    address,
    delivery: input.delivery,
    batchId: input.batchId,
    notes: input.notes ?? null,
    paymentMethod: input.paymentMethod,
    status: "pending-confirmation",
    paymentStatus: "unpaid",
    proof: null,
    proofUploaded: false,
    subtotal,
    jastipTotal,
    deliveryFee,
    total,
    termsAcceptedAt: FieldValue.serverTimestamp(),
    termsVersion: input.termsVersion,
    cancelRequest: null,
    refund: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  const slot = await takeRateSlot(db, `order_${token.uid}`, ORDER_RATE.limit, ORDER_RATE.windowMs);
  if (!slot.allowed) return Response.json({ error: ORDER_RATE_MESSAGE }, { status: 429, headers: { "Retry-After": retryAfterSeconds(slot.retryAfterMs) } });
  const recentOrders = db.collection("orders").where("customerId", "==", token.uid).orderBy("createdAt", "desc").limit(ACTIVE_ORDER_SCAN);

  for (let attempt = 0; attempt < 8; attempt++) {
    const id = `SNB-${batch.number}-${orderCode()}`;
    const orderRef = db.collection("orders").doc(id);
    try {
      const finalTotal = await db.runTransaction(async (tx) => {
        if ((await tx.get(orderRef)).exists) throw Object.assign(new Error("exists"), { code: 6 });
        const liveBatch = await tx.get(batchRef);
        const blocked = liveBatch.exists ? batchOrderBlock(plainDoc<Batch>(liveBatch.id, liveBatch.data() ?? {}), new Date()) : BATCH_CLOSED_MESSAGE;
        if (blocked) throw new HttpError(409, blocked);
        const mine = await tx.get(recentOrders);
        if (activeUnpaidCount(mine.docs.map((d) => d.data())) >= MAX_ACTIVE_UNPAID) throw new HttpError(429, ACTIVE_UNPAID_MESSAGE);
        let voucherFields: Record<string, unknown> = { voucher: null, voucherDiscount: 0 };
        let redemption: { code: string; discount: number } | null = null;
        if (input.voucherCode) {
          const prepared = await prepareRedemption(voucherReads(db, tx), input.voucherCode, token.uid, { subtotal, batchId: input.batchId, items }, toLocalIso(new Date()));
          if ("error" in prepared) throw new HttpError(409, prepared.error);
          redemption = { code: prepared.code, discount: prepared.discount };
          voucherFields = { voucher: prepared.snapshot, voucherDiscount: prepared.discount, total: total - prepared.discount };
        }
        tx.create(orderRef, { ...data, ...voucherFields });
        tx.update(batchRef, { orderCount: FieldValue.increment(1) });
        if (redemption) voucherWrites(db, tx).redeem(redemption.code, token.uid, id, redemption.discount);
        return redemption ? total - redemption.discount : total;
      });
      after(() =>
        notifyAdmin({
          type: "order",
          orderId: id,
          customerName: input.customerName,
          total: finalTotal,
          restaurants: restaurantQty(items),
          delivery: input.delivery,
          batch: batchLabel(batch),
        }),
      );
      return Response.json({ id }, { status: 201 });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.status, err.message);
      const code = (err as { code?: unknown }).code;
      if (code === 6 || code === "already-exists") continue;
      return jsonError(500, "Gagal bikin pesanan. Coba lagi ya.");
    }
  }
  return jsonError(500, "Gagal bikin pesanan. Coba lagi ya.");
}
