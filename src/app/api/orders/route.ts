import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { loadPaymentSettings, orderCode, parseCreateOrder } from "@/lib/server/orders";
import { priceOrder } from "@/lib/order-pricing";
import { paymentMethodAllowed } from "@/lib/payment-settings";
import type { Address, Batch, OrderAddressSnapshot, Product, Restaurant } from "@/lib/types";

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
  const batch = batchSnap.data() as Batch;
  if (batch.status !== "open") return jsonError(409, "Batch ini udah gak buka. Pilih batch lain ya.");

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

  for (let attempt = 0; attempt < 8; attempt++) {
    const id = `SNB-${batch.number}-${orderCode()}`;
    const write = db.batch();
    write.create(db.collection("orders").doc(id), data);
    write.update(batchRef, { orderCount: FieldValue.increment(1) });
    try {
      await write.commit();
      return Response.json({ id }, { status: 201 });
    } catch (err) {
      const code = (err as { code?: unknown }).code;
      if (code === 6 || code === "already-exists") continue;
      return jsonError(500, "Gagal bikin pesanan. Coba lagi ya.");
    }
  }
  return jsonError(500, "Gagal bikin pesanan. Coba lagi ya.");
}
