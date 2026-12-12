import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, loadPaymentSettings, orderCode, parseCreateOrder } from "@/lib/server/orders";
import { priceOrder } from "@/lib/order-pricing";
import { orderTotal } from "@/lib/pricing";
import { paymentMethodAllowed } from "@/lib/payment-settings";
import { toLocalIso } from "@/lib/data/convert";
import { voucherReads, voucherWrites } from "@/lib/server/vouchers";
import { prepareRedemption } from "@/lib/voucher-redeem";
import { batchLabel } from "@/lib/availability";
import { BATCH_CLOSED_MESSAGE, batchOrderBlock, plainDoc } from "@/lib/catalog-data";
import { orderBatchError, orderDadakanError } from "@/lib/batch-availability";
import { confirmationExpiresAt, dadakanOrderId, pendingConfirmation, requestedDateError } from "@/lib/dadakan";
import { finalizeExpiredAmong } from "@/lib/server/dadakan";
import { closedMessage, deliverByError, prioritasConfirmExpiresAt, prioritasOrderId, restaurantWindowCheck } from "@/lib/prioritas";
import { notifyAdmin } from "@/lib/server/notify";
import { takeRateSlot } from "@/lib/rate/slot";
import { ACTIVE_ORDER_SCAN, ACTIVE_UNPAID_MESSAGE, activeUnpaidCount, MAX_ACTIVE_UNPAID, ORDER_RATE, ORDER_RATE_MESSAGE, retryAfterSeconds } from "@/lib/rate/rules";
import type { Address, Batch, OrderAddressSnapshot, OrderItem, Product, Restaurant } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";
import { notesForOrder, type RestaurantNotes } from "@/lib/restaurant-notes";

function restaurantItems(items: OrderItem[], notes: RestaurantNotes) {
  const map = new Map<string, { name: string; items: { name: string; qty: number }[]; note?: string }>();
  for (const item of items) {
    const entry = map.get(item.restaurantId) ?? { name: item.restaurantName, items: [], ...(notes[item.restaurantId] ? { note: notes[item.restaurantId] } : {}) };
    entry.items.push({ name: item.name, qty: item.qty });
    map.set(item.restaurantId, entry);
  }
  return Array.from(map.values());
}

function restaurantQty(items: OrderItem[], notes: RestaurantNotes) {
  const map = new Map<string, { name: string; qty: number; note?: string }>();
  for (const item of items) {
    const entry = map.get(item.restaurantId) ?? { name: item.restaurantName, qty: 0, ...(notes[item.restaurantId] ? { note: notes[item.restaurantId] } : {}) };
    entry.qty += item.qty;
    map.set(item.restaurantId, entry);
  }
  return Array.from(map.values());
}

async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const input = parseCreateOrder(await readJson(request));
  if ("error" in input) return jsonError(400, input.error);

  const db = adminDb();
  const dadakan = input.orderType === "dadakan";
  const prioritas = input.orderType === "prioritas";
  const batchRef = dadakan || prioritas ? null : db.collection("batches").doc(input.batchId);
  const addressRef = input.delivery === "courier" && input.addressId ? db.collection("customers").doc(token.uid).collection("addresses").doc(input.addressId) : null;
  const [settings, batchSnap, productSnaps, addressSnap] = await Promise.all([
    loadPaymentSettings(db),
    batchRef ? batchRef.get() : null,
    db.getAll(...input.items.map((i) => db.collection("products").doc(i.productId))),
    addressRef ? addressRef.get() : null,
  ]);
  if (!paymentMethodAllowed(input.paymentMethod, settings)) return jsonError(400, "Metode pembayaran ini lagi gak tersedia. Pilih transfer bank atau QRIS yang ada ya.");
  const now = new Date();
  let batch: Batch | null = null;
  if (batchSnap) {
    if (!batchSnap.exists) return jsonError(409, "Batch ini gak ditemukan. Pilih batch lain ya.");
    batch = plainDoc<Batch>(batchSnap.id, batchSnap.data() ?? {});
    const early = batchOrderBlock(batch);
    if (early) return jsonError(409, early);
  } else if (prioritas) {
    const deliverError = deliverByError(input.deliverBy, settings.prioritas, now);
    if (deliverError) return jsonError(settings.prioritas.acceptPrioritas ? 400 : 409, deliverError);
  } else {
    const dateError = requestedDateError(input.requestedDate, settings.dadakan, now);
    if (dateError) return jsonError(settings.dadakan.acceptDadakan ? 400 : 409, dateError);
  }

  const products: Product[] = [];
  for (const snap of productSnaps) {
    if (!snap.exists) return jsonError(409, "Ada menu yang udah gak tersedia. Cek keranjangmu ya.");
    products.push({ ...(snap.data() as Product), id: snap.id });
  }
  const restaurantIds = Array.from(new Set(products.map((p) => p.restaurantId)));
  const restaurantSnaps = await db.getAll(...restaurantIds.map((id) => db.collection("restaurants").doc(id)));
  const restaurants = new Map<string, Restaurant>();
  for (const snap of restaurantSnaps) {
    if (!snap.exists) return jsonError(409, "Ada resto yang udah gak tersedia. Cek keranjangmu ya.");
    restaurants.set(snap.id, { ...(snap.data() as Restaurant), id: snap.id });
  }
  const availabilityError = batch ? orderBatchError(products, restaurants, batch, BATCH_CLOSED_MESSAGE) : orderDadakanError(products, restaurants);
  if (availabilityError) return jsonError(409, availabilityError);
  const hours = prioritas && input.deliverBy ? restaurantWindowCheck(Array.from(restaurants.values()), toLocalIso(now), input.deliverBy) : null;
  if (hours?.closed.length) return jsonError(409, closedMessage(hours.closed));

  let address: OrderAddressSnapshot | null = null;
  if (addressSnap) {
    const snap = addressSnap;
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

  const priced = priceOrder(input.items, new Map(products.map((p) => [p.id, p])), restaurants, input.boxRestaurantIds, settings.pricing);
  if ("error" in priced) return jsonError(400, priced.error);
  const { items, subtotal, jastipTotal, taxTotal, taxes, boxRestaurantIds, deliveryFee } = priced;
  const priorityFee = prioritas ? settings.prioritas.fee : 0;
  const total = orderTotal({ subtotal, jastip: jastipTotal, tax: taxTotal, priorityFee });
  const restaurantNotes = notesForOrder(input.restaurantNotes, restaurantIds);
  const confirmBy = dadakan ? confirmationExpiresAt(settings.dadakan, now) : prioritas ? prioritasConfirmExpiresAt(settings.prioritas, now, input.deliverBy) : null;

  const data = {
    customerId: token.uid,
    customerName: input.customerName,
    whatsapp: input.whatsapp,
    items,
    boxRestaurantIds,
    restaurantIds,
    address,
    delivery: input.delivery,
    orderType: input.orderType,
    batchId: input.batchId,
    ...(dadakan && confirmBy ? { requestedDate: input.requestedDate, confirmation: pendingConfirmation(confirmBy) } : {}),
    ...(prioritas && confirmBy
      ? { deliverBy: input.deliverBy, priorityFee, hoursUnknown: !!hours?.unknown.length, hoursUnknownRestaurants: hours?.unknown ?? [], confirmation: pendingConfirmation(confirmBy) }
      : {}),
    notes: input.notes ?? null,
    ...(Object.keys(restaurantNotes).length ? { restaurantNotes } : {}),
    paymentMethod: input.paymentMethod,
    status: "pending-confirmation",
    paymentStatus: "unpaid",
    proof: null,
    proofUploaded: false,
    subtotal,
    jastipTotal,
    taxTotal,
    taxes,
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
  const prior = await recentOrders.get();
  await finalizeExpiredAmong(db, prior.docs.map((d) => ({ id: d.id, data: d.data() })));

  for (let attempt = 0; attempt < 8; attempt++) {
    const id = batch ? `SNB-${batch.number}-${orderCode()}` : prioritas ? prioritasOrderId(input.deliverBy ?? "", orderCode()) : dadakanOrderId(input.requestedDate ?? "", orderCode());
    const orderRef = db.collection("orders").doc(id);
    try {
      const finalTotal = await db.runTransaction(async (tx) => {
        if ((await tx.get(orderRef)).exists) throw Object.assign(new Error("exists"), { code: 6 });
        if (batchRef) {
          const liveBatch = await tx.get(batchRef);
          const blocked = liveBatch.exists ? batchOrderBlock(plainDoc<Batch>(liveBatch.id, liveBatch.data() ?? {})) : BATCH_CLOSED_MESSAGE;
          if (blocked) throw new HttpError(409, blocked);
        }
        const mine = await tx.get(recentOrders);
        if (activeUnpaidCount(mine.docs.map((d) => d.data()), toLocalIso(new Date())) >= MAX_ACTIVE_UNPAID) throw new HttpError(429, ACTIVE_UNPAID_MESSAGE);
        let voucherFields: Record<string, unknown> = { voucher: null, voucherDiscount: 0 };
        let redemption: { code: string; discount: number } | null = null;
        if (input.voucherCode) {
          const prepared = await prepareRedemption(voucherReads(db, tx), input.voucherCode, token.uid, { subtotal, batchId: input.batchId, items }, toLocalIso(new Date()));
          if ("error" in prepared) throw new HttpError(409, prepared.error);
          redemption = { code: prepared.code, discount: prepared.discount };
          voucherFields = { voucher: prepared.snapshot, voucherDiscount: prepared.discount, total: total - prepared.discount };
        }
        tx.create(orderRef, { ...data, ...voucherFields });
        if (batchRef) tx.update(batchRef, { orderCount: FieldValue.increment(1) });
        if (redemption) voucherWrites(db, tx).redeem(redemption.code, token.uid, id, redemption.discount);
        return redemption ? total - redemption.discount : total;
      });
      after(() =>
        notifyAdmin(
          batch
            ? { type: "order", orderId: id, customerName: input.customerName, total: finalTotal,
                tax: taxTotal || undefined, restaurants: restaurantQty(items, restaurantNotes), delivery: input.delivery, batch: batchLabel(batch) }
            : prioritas
            ? {
                type: "prioritas",
                orderId: id,
                customerName: input.customerName,
                total: finalTotal,
                tax: taxTotal || undefined,
                deliverBy: input.deliverBy ?? "",
                confirmBy: confirmBy ?? "",
                priorityFee,
                hoursUnknown: hours?.unknown ?? [],
                restaurants: restaurantItems(items, restaurantNotes),
                delivery: input.delivery,
              }
            : {
                type: "dadakan",
                orderId: id,
                customerName: input.customerName,
                total: finalTotal,
                tax: taxTotal || undefined,
                requestedDate: input.requestedDate ?? "",
                confirmBy: confirmBy ?? "",
                restaurants: restaurantItems(items, restaurantNotes),
                delivery: input.delivery,
              },
        ),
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

export const POST = withQuota(postHandler);
