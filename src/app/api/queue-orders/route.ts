import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError, loadPaymentSettings, orderCode } from "@/lib/server/orders";
import { paymentMethodAllowed, paymentMethodShape } from "@/lib/payment-settings";
import { toLocalIso } from "@/lib/data/convert";
import { ANTRI_CLOSED_MESSAGE, antriOrderId, customQueuePlace, newQueue, parseQueueInput, placeMenu, preOrderTax, pricePreOrder, queueBookingError, queuePrice, queueTotal } from "@/lib/antri";
import { pendingConfirmation } from "@/lib/dadakan";
import { modifierLabel } from "@/lib/modifiers";
import { queuePlaceFromDoc, safeModifiers } from "@/lib/queue-place-doc";
import { finalizeExpiredAmong } from "@/lib/server/dadakan";
import { notifyAdmin } from "@/lib/server/notify";
import { takeRateSlot } from "@/lib/rate/slot";
import { ACTIVE_ORDER_SCAN, ACTIVE_UNPAID_MESSAGE, activeUnpaidCount, MAX_ACTIVE_UNPAID, ORDER_RATE, ORDER_RATE_MESSAGE, retryAfterSeconds } from "@/lib/rate/rules";
import type { Product, Restaurant } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";


async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const body = await readJson<Record<string, unknown>>(request);
  const input = parseQueueInput(body);
  if ("error" in input) return jsonError(400, input.error);
  const paymentMethod = paymentMethodShape(body?.paymentMethod);
  if (!paymentMethod) return jsonError(400, "Metode pembayaran gak valid. Pilih transfer bank atau QRIS.");

  const db = adminDb();
  const settings = await loadPaymentSettings(db);
  if (!settings.antri.acceptAntri) return jsonError(409, ANTRI_CLOSED_MESSAGE);
  if (!paymentMethodAllowed(paymentMethod, settings)) return jsonError(400, "Metode pembayaran ini lagi gak tersedia. Pilih transfer bank atau QRIS yang ada ya.");

  let place;
  if (input.customPlace) {
    place = customQueuePlace(input.customPlace);
  } else {
    const placeSnap = await db.collection("queuePlaces").doc(input.placeId).get();
    if (!placeSnap.exists) return jsonError(404, "Tempat antri gak ketemu.");
    place = queuePlaceFromDoc(placeSnap.id, placeSnap.data() ?? {});
  }
  let products: Pick<Product, "id" | "restaurantId" | "name" | "price" | "isAvailable" | "modifiers">[] = [];
  if (place.useRestaurantMenu && place.restaurantId) {
    const snap = await db.collection("products").where("restaurantId", "==", place.restaurantId).get();
    products = snap.docs.map((d) => {
      const p = d.data() as Product;
      return { id: d.id, restaurantId: p.restaurantId, name: p.name, price: p.price, isAvailable: p.isAvailable, modifiers: safeModifiers(p.modifiers) };
    });
  }
  const preOrder = place.preOrder.enabled ? pricePreOrder(placeMenu(place, products), input.preOrder) : Array.isArray(input.preOrder) && input.preOrder.length ? { error: "Tempat ini gak nerima pre-order." } : { lines: [], total: 0 };
  if ("error" in preOrder) return jsonError(400, preOrder.error);
  const now = new Date();
  const nowIso = toLocalIso(now);
  const bookingError = queueBookingError(place, input, preOrder.lines.length, nowIso);
  if (bookingError) return jsonError(409, bookingError);
  const price = queuePrice(settings.antri, input.date, input.people);
  const taxRestaurant = place.restaurantId && preOrder.total > 0 ? await db.collection("restaurants").doc(place.restaurantId).get() : null;
  const tax = preOrderTax(preOrder.total, place.restaurantId, taxRestaurant?.exists ? (taxRestaurant.data() as Pick<Restaurant, "tax">) : null, settings.pricing.taxRounding);
  const total = queueTotal(price.fee, preOrder.total, tax);
  const confirmBy = toLocalIso(new Date(now.getTime() + settings.antri.confirmHours * 3600 * 1000));
  const queue = newQueue(input, place, price.weekend, preOrder);

  const data = {
    customerId: token.uid,
    customerName: input.queueName,
    whatsapp: input.whatsapp,
    items: [],
    boxRestaurantIds: [],
    restaurantIds: place.restaurantId ? [place.restaurantId] : [],
    address: null,
    delivery: "pickup",
    orderType: "antri",
    batchId: "",
    confirmation: pendingConfirmation(confirmBy),
    queue,
    queueFee: price.fee,
    notes: input.notes ?? null,
    paymentMethod,
    status: "pending-confirmation",
    paymentStatus: "unpaid",
    proof: null,
    proofUploaded: false,
    subtotal: preOrder.total,
    jastipTotal: 0,
    taxTotal: tax?.taxAmount ?? 0,
    taxes: tax ? [tax] : [],
    deliveryFee: 0,
    total,
    voucher: null,
    voucherDiscount: 0,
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
    const id = antriOrderId(input.date, orderCode());
    const orderRef = db.collection("orders").doc(id);
    try {
      await db.runTransaction(async (tx) => {
        if ((await tx.get(orderRef)).exists) throw Object.assign(new Error("exists"), { code: 6 });
        const mine = await tx.get(recentOrders);
        if (activeUnpaidCount(mine.docs.map((d) => d.data()), toLocalIso(new Date())) >= MAX_ACTIVE_UNPAID) throw new HttpError(429, ACTIVE_UNPAID_MESSAGE);
        tx.create(orderRef, data);
      });
      after(() =>
        notifyAdmin({
          type: "antri",
          orderId: id,
          customerName: input.queueName,
          placeName: place.name,
          customPlace: input.customPlace ?? null,
          date: input.date,
          arrivalTime: input.arrivalTime,
          people: input.people,
          total,
          tax: tax?.taxAmount || undefined,
          confirmBy,
          preOrder: preOrder.lines.map((l) => ({ name: l.name, qty: l.qty, modifiers: modifierLabel(l.modifiers) })),
        }),
      );
      return Response.json({ id }, { status: 201 });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.status, err.message);
      const code = (err as { code?: unknown }).code;
      if (code === 6 || code === "already-exists") continue;
      return jsonError(500, "Gagal bikin pesanan jasa antri. Coba lagi ya.");
    }
  }
  return jsonError(500, "Gagal bikin pesanan jasa antri. Coba lagi ya.");
}

export const POST = withQuota(postHandler);
