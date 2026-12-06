import type { OrderStatus, PaymentStatus } from "@/lib/types";

export const ORDER_RATE = { limit: 5, windowMs: 10 * 60 * 1000 };
export const MAX_ACTIVE_UNPAID = 3;
export const ACTIVE_ORDER_SCAN = 20;
export const VOTE_RATE = { limit: 30, windowMs: 60 * 60 * 1000 };
export const MAX_PROOF_PRESIGNS = 6;
export const TRACK_RATE = { limit: 10, windowSec: 15 * 60 };
export const INVITE_RATE = { limit: 30, windowSec: 10 * 60 };

export const ORDER_RATE_MESSAGE = "Kamu bikin pesanan terlalu sering. Tunggu sebentar lalu coba lagi ya.";
export const ACTIVE_UNPAID_MESSAGE = "Kamu masih punya 3 pesanan yang belum dibayar. Selesaikan atau batalkan dulu salah satunya ya.";
export const VOTE_RATE_MESSAGE = "Kebanyakan vote dalam sejam. Coba lagi nanti ya.";
export const PRESIGN_LIMIT_MESSAGE = "Batas upload bukti untuk pesanan ini udah habis. Gagal upload? Kirim buktinya ke admin lewat WhatsApp ya, nanti admin yang masukin ke pesananmu.";
export const PUBLIC_RATE_MESSAGE = "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi ya.";

const CLOSED: OrderStatus[] = ["cancelled", "completed"];

export function isActiveUnpaid(order: { status?: unknown; paymentStatus?: unknown }) {
  return (order.paymentStatus as PaymentStatus) === "unpaid" && !CLOSED.includes(order.status as OrderStatus);
}

export function activeUnpaidCount(orders: { status?: unknown; paymentStatus?: unknown }[]) {
  return orders.filter(isActiveUnpaid).length;
}

export function presignAllowed(order: { proofPresigns?: unknown }) {
  const used = typeof order.proofPresigns === "number" ? order.proofPresigns : 0;
  return used < MAX_PROOF_PRESIGNS;
}

export function retryAfterSeconds(ms: number) {
  return String(Math.max(1, Math.ceil(ms / 1000)));
}
