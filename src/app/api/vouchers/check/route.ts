import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { priceLines } from "@/lib/pricing";
import { loadPaymentSettings } from "@/lib/server/orders";
import { isId } from "@/lib/order-input";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { takeVoucherAttempt, voucherReads } from "@/lib/server/vouchers";
import { prepareRedemption } from "@/lib/voucher-redeem";
import { describeVoucher, normalizeCode } from "@/lib/vouchers";
import { finalizeExpiredAmong } from "@/lib/server/dadakan";
import { ACTIVE_ORDER_SCAN } from "@/lib/rate/rules";
import type { Product, Restaurant } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

type Body = { code?: unknown; batchId?: unknown; items?: unknown };

async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Masuk dulu buat pakai voucher ya.");
  const body = (await readJson<Body>(request)) ?? {};
  const code = normalizeCode(body.code);
  if (!code) return jsonError(400, "Kode voucher gak ditemukan atau udah gak aktif.");
  const batchId = body.batchId === "" || body.batchId === undefined || body.batchId === null ? "" : body.batchId;
  if (batchId !== "" && !isId(batchId)) return jsonError(400, "Pilih batch dulu ya.");
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) return jsonError(400, "Keranjangmu kosong.");
  const lines: { productId: string; qty: number }[] = [];
  for (const it of body.items) {
    const { productId, qty } = (it ?? {}) as { productId?: unknown; qty?: unknown };
    if (!isId(productId) || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 20) return jsonError(400, "Isi keranjang gak valid.");
    lines.push({ productId, qty });
  }

  const db = adminDb();
  const slot = await takeVoucherAttempt(db, token.uid);
  if (!slot.allowed) return jsonError(429, `Kebanyakan coba kode voucher. Coba lagi ${Math.ceil(slot.retryAfterMs / 60000)} menit lagi ya.`);

  const productSnaps = await db.getAll(...lines.map((l) => db.collection("products").doc(l.productId)));
  const products = new Map<string, Product>();
  for (const snap of productSnaps) if (snap.exists) products.set(snap.id, { ...(snap.data() as Product), id: snap.id });
  const restaurantIds = Array.from(new Set(Array.from(products.values()).map((p) => p.restaurantId)));
  const restaurantSnaps = restaurantIds.length ? await db.getAll(...restaurantIds.map((id) => db.collection("restaurants").doc(id))) : [];
  const restaurants = new Map<string, Restaurant>();
  for (const snap of restaurantSnaps) if (snap.exists) restaurants.set(snap.id, { ...(snap.data() as Restaurant), id: snap.id });

  const inputs = [];
  for (const line of lines) {
    const p = products.get(line.productId);
    const r = p ? restaurants.get(p.restaurantId) : undefined;
    if (!p || !r) return jsonError(409, "Ada menu yang udah gak tersedia. Cek keranjangmu ya.");
    inputs.push({ product: p, restaurant: r, qty: line.qty });
  }
  const settings = await loadPaymentSettings(db);
  const priced = priceLines(inputs, settings.pricing);
  const subtotal = priced.subtotal;
  const items = priced.items;

  const prior = await db.collection("orders").where("customerId", "==", token.uid).orderBy("createdAt", "desc").limit(ACTIVE_ORDER_SCAN).get();
  await finalizeExpiredAmong(db, prior.docs.map((d) => ({ id: d.id, data: d.data() })));
  const result = await prepareRedemption(voucherReads(db), code, token.uid, { subtotal, batchId, items }, toLocalIso(new Date()));
  if ("error" in result) return jsonError(409, result.error);
  return Response.json({ code: result.code, discount: result.discount, label: describeVoucher(result.snapshot) });
}

export const POST = withQuota(postHandler);
