import { dadakanPaymentOpen } from "../dadakan";
import type { Order, PaymentStatus } from "../types";

export const MAX_PROOF_UPLOADS = 3;
export const MAX_PROOF_SIZE = 5 * 1024 * 1024;
export const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const UPLOAD_LIMIT_MESSAGE = "Kamu udah upload bukti 3 kali. Gagal upload? Kirim buktinya ke admin lewat WhatsApp ya, nanti admin yang masukin ke pesananmu.";

export const AWAITING_VERIFICATION: PaymentStatus[] = ["proof-submitted", "verification"];

type ProofOrder = Pick<Order, "status" | "paymentStatus"> & Partial<Pick<Order, "proof" | "proofCheck" | "proofUploads" | "proofState" | "orderType" | "confirmation">>;

export function uploadsUsed(order: ProofOrder) {
  return order.proofUploads ?? 0;
}

export function uploadLimitReached(order: ProofOrder) {
  return uploadsUsed(order) >= MAX_PROOF_UPLOADS;
}

export function proofNeedsReupload(order: ProofOrder) {
  if (order.proofState) return order.proofState === "needs_reupload";
  return !!order.proofCheck && order.proofCheck.status === "unreadable" && order.proofCheck.unclear;
}

export function proofStageOpen(order: ProofOrder) {
  if (order.status === "cancelled") return false;
  if (!dadakanPaymentOpen(order)) return false;
  if (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected") return true;
  if (order.paymentStatus === "proof-submitted" && !order.proof) return true;
  return AWAITING_VERIFICATION.includes(order.paymentStatus) && proofNeedsReupload(order);
}

export function canUploadProof(order: ProofOrder) {
  return proofStageOpen(order) && !uploadLimitReached(order);
}
