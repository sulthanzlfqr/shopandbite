import { chargeCanUpload } from "../extra-charges";
import { formatDateTime } from "../format";
import { chargesOf } from "../price-adjust";
import type { Order } from "../types";
import { MAX_PROOF_SIZE, PROOF_TYPES, proofStageOpen } from "./rules";

export const PROOF_COPY = {
  title: "Langkah terakhir: kirim bukti bayar",
  body: "Pesananmu baru diproses setelah bukti bayar dikirim dan diverifikasi admin.",
  chargeTitle: "Kirim bukti kekurangan bayar",
  chargeBody: "Tagihan ini baru lunas setelah bukti bayar dikirim dan diverifikasi admin.",
  choose: "Pilih foto bukti bayar",
  send: "Kirim bukti bayar",
  change: "Ganti foto",
  sending: "Mengirim...",
  sent: "Bukti bayar terkirim · menunggu verifikasi admin",
  leave: "Bukti bayar belum terkirim. Yakin mau keluar?",
} as const;

export function proofReminderText(orderId: string) {
  return `Jangan lupa kirim bukti bayar untuk pesanan #${orderId}`;
}

export function sentAtText(iso: string) {
  return `Dikirim ${formatDateTime(iso)}`;
}

export type UploadFlow = "choose" | "ready" | "sending";

export function uploadFlow(state: { hasFile: boolean; busy: boolean }): UploadFlow {
  if (state.busy) return "sending";
  return state.hasFile ? "ready" : "choose";
}

export function shouldGuardLeave(state: { hasFile: boolean; busy: boolean; sent: boolean }) {
  return !state.sent && (state.hasFile || state.busy);
}

export function proofFileError(file: { type: string; size: number }) {
  if (!PROOF_TYPES.includes(file.type)) return "Format file harus JPG, PNG, atau WEBP.";
  if (file.size > MAX_PROOF_SIZE) return "Ukuran file maksimal 5 MB.";
  return null;
}

export const UPLOAD_PROGRESS = { start: 5, uploadFrom: 10, uploadTo: 85, saved: 95 } as const;

export function uploadPercent(fraction: number) {
  const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  return Math.round(UPLOAD_PROGRESS.uploadFrom + (UPLOAD_PROGRESS.uploadTo - UPLOAD_PROGRESS.uploadFrom) * f);
}

type ReminderOrder = Pick<Order, "id" | "status" | "paymentStatus"> & Partial<Order>;

export function needsProofReminder(order: ReminderOrder) {
  if (order.status === "cancelled" || order.isTest) return false;
  const main = proofStageOpen(order) && !order.proofUploaded && (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected" || (order.paymentStatus === "proof-submitted" && !order.proof));
  if (main) return true;
  return chargesOf(order as Order).some((c) => c.status === "unpaid" && chargeCanUpload(order as Order, c));
}

export function proofReminderOrder<T extends ReminderOrder>(orders: T[]): T | null {
  return [...orders].filter(needsProofReminder).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0] ?? null;
}

export function proofReminderHref(orderId: string) {
  return `/account/orders/${encodeURIComponent(orderId)}#kirim-bukti`;
}

export function reminderBannerVisible(pathname: string, viewingOrderId: string | null, reminderOrderId: string) {
  if (pathname.startsWith("/admin") || pathname.startsWith("/login")) return false;
  if (pathname === "/account/orders") return false;
  return viewingOrderId !== reminderOrderId;
}
