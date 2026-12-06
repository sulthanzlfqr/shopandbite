import { dadakanPaymentOpen } from "../dadakan";
import type { Order } from "../types";
import type { FieldOps, UploadInput } from "./internal";

export const ADMIN_PROOF_SOURCE = "WhatsApp";
export const WHATSAPP_FALLBACK_COPY = "Gagal upload? Kirim buktinya ke admin lewat WhatsApp ya, nanti admin yang masukin ke pesananmu.";

type GuardOrder = Pick<Order, "status" | "paymentStatus"> & Partial<Pick<Order, "orderType" | "confirmation">>;

export function adminProofBlock(order: GuardOrder | undefined | null): { status: number; error: string } | null {
  if (!order) return { status: 404, error: "Pesanan gak ketemu." };
  if (order.status === "cancelled") return { status: 409, error: "Pesanan ini udah dibatalkan." };
  if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") return { status: 409, error: "Pembayaran pesanan ini udah diproses." };
  if (!dadakanPaymentOpen(order)) return { status: 409, error: "Order dadakan ini belum diterima. Terima dulu sebelum masukin bukti bayar." };
  return null;
}

export function adminUploadInput(key: string, contentType: string, adminEmail: string): UploadInput {
  return { key, contentType, uploadedBy: "admin", source: ADMIN_PROOF_SOURCE, adminEmail, countUpload: false };
}

export function resetUploadsPatch(fv: FieldOps) {
  return { proofUploads: 0, proofPresigns: 0, updatedAt: fv.now() };
}

export function proofKeyPattern(orderId: string) {
  return new RegExp(`^proofs/${orderId}/\\d{13}\\.(jpg|png|webp)$`);
}
