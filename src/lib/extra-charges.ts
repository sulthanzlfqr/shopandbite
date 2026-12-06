import { chargesOf } from "./price-adjust";
import type { ExtraCharge, ExtraChargeProof, Order, ProofCheckStatus } from "./types";

export const MAX_CHARGE_UPLOADS = 3;
export const CHARGE_ID = /^xc[a-z0-9]{6,24}$/;
export const CHARGE_LABEL = "Kekurangan bayar";

type ChargeOrder = Pick<Order, "status"> & Partial<Pick<Order, "extraCharges">>;
type Fail = { status: number; error: string };

const fail = (status: number, error: string): Fail => ({ status, error });

export function newChargeId(random: () => number = Math.random) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(random() * chars.length)];
  return `xc${out}`;
}

export function chargeKeyPattern(orderId: string, chargeId: string) {
  return new RegExp(`^proofs/${orderId}/extra-${chargeId}-\\d{13}\\.(jpg|png|webp)$`);
}

export function chargeProofKey(orderId: string, chargeId: string, ext: string, now = Date.now()) {
  return `proofs/${orderId}/extra-${chargeId}-${now}.${ext}`;
}

export function chargeClaimId(orderId: string, chargeId: string) {
  return `${orderId}~${chargeId}`;
}

export function chargeInternalDoc(chargeId: string) {
  return `extra-${chargeId}`;
}

export function findCharge(order: Partial<Pick<Order, "extraCharges">> | undefined, chargeId: unknown): ExtraCharge | null {
  if (typeof chargeId !== "string") return null;
  return chargesOf(order ?? {}).find((c) => c.id === chargeId) ?? null;
}

function replaceCharge(order: Partial<Pick<Order, "extraCharges">>, chargeId: string, next: ExtraCharge) {
  return chargesOf(order).map((c) => (c.id === chargeId ? next : c));
}

export function newCharge(input: { id: string; reason: string; amount: number; productId?: string; by: string; now: string }): ExtraCharge {
  return {
    id: input.id,
    reason: input.reason,
    amount: input.amount,
    status: "unpaid",
    ...(input.productId ? { productId: input.productId } : {}),
    createdAt: input.now,
    createdBy: input.by,
    proof: null,
    uploads: 0,
    rejection: null,
    check: null,
  };
}

export function chargeUploadBlock(order: ChargeOrder | undefined, chargeId: unknown, admin = false): Fail | null {
  if (!order) return fail(404, "Pesanan gak ketemu.");
  if (order.status === "cancelled") return fail(409, "Pesanan ini udah dibatalkan.");
  const charge = findCharge(order, chargeId);
  if (!charge) return fail(404, "Tagihan tambahan gak ketemu.");
  if (charge.status === "paid" || charge.status === "waived") return fail(409, "Tagihan ini udah selesai.");
  if (charge.status === "submitted" && !admin) return fail(409, "Bukti tagihan ini lagi dicek admin.");
  if (!admin && (charge.uploads ?? 0) >= MAX_CHARGE_UPLOADS) return fail(429, "Kamu udah upload bukti tagihan ini 3 kali. Kirim buktinya ke admin lewat WhatsApp ya.");
  return null;
}

export function chargeCanUpload(order: ChargeOrder, charge: ExtraCharge) {
  return chargeUploadBlock(order, charge.id) === null;
}

export function chargeUploadUpdate(order: ChargeOrder, chargeId: string, proof: ExtraChargeProof): { extraCharges: ExtraCharge[] } | Fail {
  const blocked = chargeUploadBlock(order, chargeId, proof.uploadedBy === "admin");
  if (blocked) return blocked;
  const charge = findCharge(order, chargeId)!;
  const uploads = (charge.uploads ?? 0) + (proof.uploadedBy === "customer" ? 1 : 0);
  return { extraCharges: replaceCharge(order, chargeId, { ...charge, status: "submitted", proof, uploads, rejection: null, check: null }) };
}

export function chargeCheckUpdate(order: ChargeOrder, chargeId: string, proofKey: string, check: { status: ProofCheckStatus; reasons: string[] }): { extraCharges: ExtraCharge[] } | null {
  const charge = findCharge(order, chargeId);
  if (!charge || charge.proof?.key !== proofKey || charge.status !== "submitted") return null;
  return { extraCharges: replaceCharge(order, chargeId, { ...charge, check: { status: check.status, reasons: check.reasons.slice(0, 5) } }) };
}

export function reviewCharge(order: ChargeOrder | undefined, chargeId: unknown, input: { approve: boolean; reason?: unknown; by: string; now: string }): { extraCharges: ExtraCharge[] } | Fail {
  if (!order) return fail(404, "Pesanan gak ketemu.");
  const charge = findCharge(order, chargeId);
  if (!charge) return fail(404, "Tagihan tambahan gak ketemu.");
  if (charge.status === "paid" || charge.status === "waived") return fail(409, "Tagihan ini udah selesai.");
  if (input.approve) {
    if (charge.status !== "submitted") return fail(409, "Belum ada bukti bayar buat tagihan ini.");
    return { extraCharges: replaceCharge(order, charge.id, { ...charge, status: "paid", decidedAt: input.now, decidedBy: input.by, rejection: null }) };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < 3 || reason.length > 200) return fail(400, "Alasan penolakan 3–200 karakter.");
  if (charge.status !== "submitted") return fail(409, "Belum ada bukti bayar buat tagihan ini.");
  return { extraCharges: replaceCharge(order, charge.id, { ...charge, status: "unpaid", rejection: { reason, at: input.now }, decidedAt: input.now, decidedBy: input.by }) };
}

export function waiveCharge(order: ChargeOrder | undefined, chargeId: unknown, input: { note?: unknown; by: string; now: string }): { extraCharges: ExtraCharge[] } | Fail {
  if (!order) return fail(404, "Pesanan gak ketemu.");
  const charge = findCharge(order, chargeId);
  if (!charge) return fail(404, "Tagihan tambahan gak ketemu.");
  if (charge.status === "paid" || charge.status === "waived") return fail(409, "Tagihan ini udah selesai.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length < 3 || note.length > 300) return fail(400, "Tulis catatan kenapa tagihan ini dibebaskan (3–300 karakter).");
  return { extraCharges: replaceCharge(order, charge.id, { ...charge, status: "waived", note, decidedAt: input.now, decidedBy: input.by }) };
}

export function chargeCreatedMs(charge: Pick<ExtraCharge, "createdAt">) {
  const ms = Date.parse(`${charge.createdAt.slice(0, 16)}:00+07:00`);
  return Number.isNaN(ms) ? Date.now() : ms;
}
