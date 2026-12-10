import { adminDb } from "@/lib/firebase/admin";
import { tsToLocal } from "@/lib/data/convert";
import { cityLine, type OrderDoc } from "@/lib/data/order-doc";
import { jsonError, readJson } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { checkPublicLimit, trackLimiter } from "@/lib/server/public-limit";
import { clientIp } from "@/lib/rate/public";
import { withQuota } from "@/lib/server/quota";

function trackExtras(order: OrderDoc) {
  const type = order.orderType;
  if (type !== "dadakan" && type !== "prioritas" && type !== "antri") return {};
  const c = order.confirmation;
  const q = order.queue;
  return {
    orderType: type,
    requestedDate: order.requestedDate,
    deliverBy: order.deliverBy,
    confirmation: c ? { status: c.status, scheduledDate: c.scheduledDate, expiresAt: c.expiresAt, expired: c.expired, note: c.note } : null,
    ...(type === "antri" && q ? { proof: order.proof ? { uploaded: true } : null, queue: { placeName: q.placeName, date: q.date, arrivalTime: q.arrivalTime, people: q.people, status: q.status, preOrder: [], preOrderTotal: q.preOrderTotal } } : {}),
  };
}

const NOT_FOUND = "Order ID atau 4 digit terakhir WhatsApp gak cocok. Cek lagi ya, contoh SNB-14-XXXX.";

async function postHandler(request: Request) {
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
    ...trackExtras(order),
    city: order.delivery === "courier" && order.address ? cityLine(order.address) : undefined,
  });
}

export const POST = withQuota(postHandler);
