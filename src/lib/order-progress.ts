import { antriStage, type StatusTone } from "./order-status";
import { DADAKAN_EXPIRED_NOTE, dadakanStage, isConfirmable, orderTypeOf, scheduledDateOf, scheduleText } from "./dadakan";
import { formatDate, formatDateTime, formatDay, rupiah } from "./format";
import { proofNeedsReupload } from "./proof/rules";
import type { Order } from "./types";

export type ProgressOrder = Pick<Order, "status" | "paymentStatus"> & Partial<Omit<Order, "status" | "paymentStatus">>;

export type StepKey =
  | "created"
  | "confirm"
  | "payment"
  | "verified"
  | "processing"
  | "shopping"
  | "ready"
  | "completed"
  | "scheduled"
  | "queueing"
  | "forfeited-before"
  | "rejoined"
  | "called"
  | "done";

export type StepState = "done" | "current" | "todo";

export type PaymentPhase = "awaiting-proof" | "proof-sent" | "proof-rejected" | "proof-unclear" | "paid";

export type ProgressStep = { key: StepKey; title: string; note?: string; state: StepState; action?: "proof" };

export type EndKind = "cancelled" | "rejected" | "expired" | "forfeited";

export type ProgressEnd = { kind: EndKind; title: string; reason?: string; refund?: string };

export type OrderProgress = {
  steps: ProgressStep[];
  end: ProgressEnd | null;
  current: StepKey | null;
  payment: PaymentPhase;
  badge: { label: string; tone: StatusTone };
};

export const END_TITLE: Record<EndKind, string> = { cancelled: "Dibatalkan", rejected: "Ditolak", expired: "Kedaluwarsa", forfeited: "Hangus" };

export const PAYMENT_NOTE: Record<Exclude<PaymentPhase, "paid" | "proof-rejected">, string> = {
  "awaiting-proof": "Transfer dan kirim bukti bayar ya.",
  "proof-sent": "Bukti bayar terkirim, lagi dicek admin.",
  "proof-unclear": "Bukti bayar kurang jelas. Kirim ulang ya.",
};

export function rejectedPaymentNote(reason: string | null | undefined) {
  return `Bukti bayar ditolak: ${reason?.trim() || "gak sesuai"}. Kirim ulang ya.`;
}

export function paymentPhase(order: ProgressOrder): PaymentPhase {
  if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") return "paid";
  if (order.paymentStatus === "rejected") return "proof-rejected";
  if (proofNeedsReupload({ status: order.status, paymentStatus: order.paymentStatus, proofState: order.proofState, proofCheck: order.proofCheck })) return "proof-unclear";
  if (order.paymentStatus === "verification") return "proof-sent";
  if (order.paymentStatus === "proof-submitted" && (order.proof || order.proofUploaded)) return "proof-sent";
  if (order.proofUploaded) return "proof-sent";
  return "awaiting-proof";
}

function paymentNoteFor(order: ProgressOrder, phase: PaymentPhase) {
  if (phase === "paid") return undefined;
  if (phase === "proof-rejected") return rejectedPaymentNote(order.proofRejection?.reason);
  return PAYMENT_NOTE[phase];
}

function refundInfo(order: ProgressOrder) {
  const r = order.refund;
  if (r && r.amount > 0) return r.status === "refunded" ? `Refund ${rupiah(r.amount)} udah ditransfer${r.refundedAt ? ` ${formatDate(r.refundedAt)}` : ""}.` : `Refund ${rupiah(r.amount)} lagi diproses admin.`;
  if (order.paymentStatus === "refunded") return "Dana kamu udah dikembalikan.";
  return undefined;
}

function cancelReason(order: ProgressOrder) {
  const req = order.cancelRequest;
  if (req?.status === "approved") return req.reason ? `Alasan: ${req.reason}` : undefined;
  return order.confirmation?.note ? `Alasan: ${order.confirmation.note}` : undefined;
}

function rejoinNote(q: NonNullable<Order["queue"]>) {
  const req = q.rejoinRequest && q.rejoinRequest.forfeitedAt === q.forfeitedAt ? q.rejoinRequest : null;
  if (req?.status === "pending") return "Permintaan masuk antrian lagi lagi dicek admin.";
  if (req?.status === "rejected") return "Permintaan masuk antrian lagi ditolak, gak bisa direfund.";
  return "Antrian hangus dan gak bisa direfund.";
}

type Draft = Omit<ProgressStep, "state">;

function jastipSteps(order: ProgressOrder, phase: PaymentPhase, shoppingDate?: string): Draft[] {
  const pickup = order.delivery === "pickup";
  const deliverBy = order.deliverBy ? `Sampai paling lambat ${formatDay(order.deliverBy.slice(0, 10))} ${order.deliverBy.slice(11, 16)}` : undefined;
  const day = isConfirmable(order) ? scheduledDateOf(order) : shoppingDate;
  return [
    { key: "created", title: "Pesanan dibuat" },
    ...(isConfirmable(order) ? [{ key: "confirm" as const, title: "Konfirmasi admin", note: order.confirmation?.status === "accepted" ? scheduleText(order) || undefined : "Nunggu konfirmasi admin. Kamu baru bayar setelah dikonfirmasi." }] : []),
    { key: "payment", title: "Menunggu pembayaran", note: paymentNoteFor(order, phase), action: phase === "awaiting-proof" || phase === "proof-rejected" || phase === "proof-unclear" ? "proof" : undefined },
    { key: "verified", title: "Pembayaran diverifikasi" },
    { key: "processing", title: "Pesanan diproses" },
    { key: "shopping", title: "Sedang dibelanjakan", note: deliverBy ?? (day ? `Hari belanja ${formatDay(day)}` : undefined) },
    { key: "ready", title: pickup ? "Siap diambil" : "Siap dikirim", note: !pickup && order.status === "shipping" ? `Lagi di jalan${order.courierTracking ? ` · resi ${order.courierTracking}` : ""}` : undefined },
    { key: "completed", title: "Pesanan selesai" },
  ];
}

function antriSteps(order: ProgressOrder, phase: PaymentPhase): Draft[] {
  const q = order.queue!;
  const rejoined = q.rejoinRequest?.status === "approved" && q.status !== "forfeited";
  return [
    { key: "created", title: "Pesanan dibuat" },
    { key: "confirm", title: "Konfirmasi admin", note: order.confirmation?.status === "accepted" ? undefined : "Nunggu konfirmasi admin. Kamu baru bayar setelah dikonfirmasi." },
    { key: "payment", title: "Menunggu pembayaran", note: paymentNoteFor(order, phase), action: phase === "awaiting-proof" || phase === "proof-rejected" || phase === "proof-unclear" ? "proof" : undefined },
    { key: "verified", title: "Pembayaran diverifikasi" },
    { key: "scheduled", title: "Terjadwal", note: `${formatDay(q.date)} · datang ${q.arrivalTime}` },
    { key: "queueing", title: "Lagi diantriin" },
    ...(rejoined
      ? [
          { key: "forfeited-before" as const, title: "Hangus", note: q.rejoinRequest?.forfeitedAt ? `Hangus ${formatDateTime(q.rejoinRequest.forfeitedAt)}` : undefined },
          { key: "rejoined" as const, title: "Masuk antrian lagi", note: q.rejoinRequest?.decidedAt ? `Dimasukin lagi ${formatDateTime(q.rejoinRequest.decidedAt)}` : undefined },
        ]
      : []),
    { key: "called", title: "Giliran dipanggil", note: q.status === "called" ? "Segera datang ya, antrian bisa hangus kalau kamu belum ada." : undefined },
    { key: "done", title: "Selesai" },
  ];
}

const FINAL: StepKey[] = ["completed", "done"];

function jastipCurrent(order: ProgressOrder, phase: PaymentPhase): StepKey {
  if (order.status === "completed") return "completed";
  if (isConfirmable(order) && order.confirmation?.status !== "accepted") return "confirm";
  if (phase !== "paid") return "payment";
  if (order.status === "shopping") return "shopping";
  if (order.status === "ready-to-ship" || order.status === "shipping") return "ready";
  return "processing";
}

function antriCurrent(order: ProgressOrder, phase: PaymentPhase): StepKey {
  const q = order.queue!;
  if (q.status === "done") return "done";
  if (order.confirmation?.status !== "accepted") return "confirm";
  if (phase !== "paid") return "payment";
  if (q.status === "called") return "called";
  if (q.status === "queueing") return q.rejoinRequest?.status === "approved" ? "rejoined" : "queueing";
  return "scheduled";
}

function terminal(order: ProgressOrder, nowIso?: string | null): ProgressEnd | null {
  const type = orderTypeOf(order);
  if (type === "antri" && order.queue) {
    const stage = antriStage({ ...order, queue: order.queue }, nowIso);
    if (stage === "forfeited") return { kind: "forfeited", title: END_TITLE.forfeited, reason: rejoinNote(order.queue) };
    if (stage === "expired") return { kind: "expired", title: END_TITLE.expired, reason: order.confirmation?.note || DADAKAN_EXPIRED_NOTE, refund: refundInfo(order) };
    if (stage === "cancelled") {
      if (order.confirmation?.status === "rejected") return { kind: "rejected", title: END_TITLE.rejected, reason: cancelReason(order) };
      return { kind: "cancelled", title: END_TITLE.cancelled, reason: cancelReason(order), refund: refundInfo(order) };
    }
    return null;
  }
  const stage = dadakanStage(order, nowIso);
  if (stage === "expired") return { kind: "expired", title: END_TITLE.expired, reason: order.confirmation?.note || DADAKAN_EXPIRED_NOTE, refund: refundInfo(order) };
  if (stage === "rejected") return { kind: "rejected", title: END_TITLE.rejected, reason: cancelReason(order), refund: refundInfo(order) };
  if (order.status === "cancelled") return { kind: "cancelled", title: END_TITLE.cancelled, reason: cancelReason(order), refund: refundInfo(order) };
  return null;
}

function reachedBeforeEnd(order: ProgressOrder, end: ProgressEnd, keys: StepKey[]): number {
  if (end.kind === "forfeited") return keys.indexOf("called");
  if (end.kind === "rejected" || end.kind === "expired") return keys.indexOf("created");
  const paidBefore = order.paymentStatus === "paid" || order.paymentStatus === "refunded" || !!order.verifiedAt;
  if (paidBefore) {
    const q = order.queue;
    if (q && q.status === "queueing") return keys.indexOf("queueing");
    if (q && q.status === "called") return keys.indexOf("called");
    return keys.indexOf("verified");
  }
  if (isConfirmable(order) && order.confirmation?.status === "accepted") return keys.indexOf("confirm");
  return keys.indexOf("created");
}

const BADGE: Partial<Record<StepKey, { label: string; tone: StatusTone }>> = {
  confirm: { label: "Menunggu konfirmasi", tone: "neutral" },
  payment: { label: "Menunggu pembayaran", tone: "waiting" },
  verified: { label: "Pembayaran diverifikasi", tone: "active" },
  processing: { label: "Diproses", tone: "active" },
  shopping: { label: "Sedang dibelanjakan", tone: "active" },
  scheduled: { label: "Terjadwal", tone: "active" },
  queueing: { label: "Lagi diantriin", tone: "active" },
  rejoined: { label: "Lagi diantriin", tone: "active" },
  called: { label: "Giliran dipanggil", tone: "attention" },
};

function badgeFor(order: ProgressOrder, current: StepKey | null, end: ProgressEnd | null): OrderProgress["badge"] {
  if (end) return { label: end.title, tone: end.kind === "forfeited" ? "error" : "off" };
  if (!current || FINAL.includes(current)) return { label: "Selesai", tone: "done" };
  if (current === "ready") return order.status === "shipping" ? { label: "Dalam pengiriman", tone: "active" } : { label: order.delivery === "pickup" ? "Siap diambil" : "Siap dikirim", tone: "attention" };
  return BADGE[current] ?? { label: "Diproses", tone: "active" };
}

export function orderProgress(order: ProgressOrder, opts: { shoppingDate?: string; nowIso?: string | null } = {}): OrderProgress {
  const phase = paymentPhase(order);
  const antri = orderTypeOf(order) === "antri" && !!order.queue;
  const drafts = antri ? antriSteps(order, phase) : jastipSteps(order, phase, opts.shoppingDate);
  const keys = drafts.map((d) => d.key);
  const end = terminal(order, opts.nowIso);
  if (end) {
    const reached = Math.max(0, reachedBeforeEnd(order, end, keys));
    const steps = drafts.slice(0, reached + 1).map((d) => ({ ...d, note: d.key === "payment" ? undefined : d.key === "confirm" ? undefined : d.note, action: undefined, state: "done" as StepState }));
    return { steps, end, current: null, payment: phase, badge: badgeFor(order, null, end) };
  }
  const current = antri ? antriCurrent(order, phase) : jastipCurrent(order, phase);
  const at = keys.indexOf(current);
  const finished = FINAL.includes(current);
  const steps = drafts.map((d, i) => {
    const state: StepState = i < at || (i === at && finished) ? "done" : i === at ? "current" : "todo";
    const keepNote = state === "current" || (state === "done" && d.key !== "payment" && d.key !== "called");
    return { ...d, note: keepNote ? d.note : undefined, action: state === "current" ? d.action : undefined, state };
  });
  return { steps, end: null, current: finished ? null : current, payment: phase, badge: badgeFor(order, finished ? null : current, null) };
}
