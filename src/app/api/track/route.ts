import { adminDb } from "@/lib/firebase/admin";
import { tsToLocal } from "@/lib/data/convert";
import { cityLine, type OrderDoc } from "@/lib/data/order-doc";
import { jsonError, readJson } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { checkPublicLimit, trackLimiter } from "@/lib/server/public-limit";
import { clientIp } from "@/lib/rate/public";

const NOT_FOUND = "Order ID atau 4 digit terakhir WhatsApp gak cocok. Cek lagi ya, contoh SNB-14-XXXX.";

export async function POST(request: Request) {
  const body = (await readJson<{ orderId?: unknown; digits?: unknown }>(request)) ?? {};
  const id = normalizeOrderId(body.orderId);
  const digits = typeof body.digits === "string" ? body.digits : "";
  if (!id || !/^\d{4}$/.test(digits)) return jsonError(404, NOT_FOUND);

  const limited = await checkPublicLimit(trackLimiter, `${clientIp(request.headers)}:${id}`);
  if (limited) return limited;

  const snap = await adminDb().collection("orders").doc(id).get();
  const order = snap.data() as OrderDoc | undefined;
  if (!order || typeof order.whatsapp !== "string" || !order.whatsapp.endsWith(digits)) return jsonError(404, NOT_FOUND);

  return Response.json({
    id: snap.id,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    total: order.total,
    items: (order.items ?? []).map((i) => ({ productId: i.productId, restaurantName: i.restaurantName, name: i.name, qty: i.qty })),
    createdAt: tsToLocal(order.createdAt),
    delivery: order.delivery,
    batchId: order.batchId,
    ...(order.orderType === "dadakan" ? { orderType: "dadakan", requestedDate: order.requestedDate, confirmation: order.confirmation ? { status: order.confirmation.status, scheduledDate: order.confirmation.scheduledDate, expiresAt: order.confirmation.expiresAt, expired: order.confirmation.expired, note: order.confirmation.note } : null } : {}),
    city: order.delivery === "courier" && order.address ? cityLine(order.address) : undefined,
  });
}
