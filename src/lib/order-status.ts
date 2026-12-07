import { dadakanExpired, orderTypeOf } from "./dadakan";
import { AWAITING_VERIFICATION } from "./proof/rules";
import type { Order, OrderStatus, OrderType, QueueStatus } from "./types";

export type AntriStage =
  | "pending-confirmation"
  | "awaiting-payment"
  | "awaiting-verification"
  | "scheduled"
  | "queueing"
  | "called"
  | "done"
  | "forfeited"
  | "cancelled"
  | "expired";

export const ANTRI_STAGES: AntriStage[] = ["pending-confirmation", "awaiting-payment", "awaiting-verification", "scheduled", "queueing", "called", "done", "forfeited", "cancelled", "expired"];

export const ANTRI_STAGE_LABEL: Record<AntriStage, string> = {
  "pending-confirmation": "Menunggu konfirmasi",
  "awaiting-payment": "Menunggu pembayaran",
  "awaiting-verification": "Menunggu verifikasi",
  scheduled: "Terjadwal",
  queueing: "Lagi diantriin",
  called: "Giliran dipanggil",
  done: "Selesai",
  forfeited: "Hangus",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

export const JASTIP_ONLY_STATUSES: OrderStatus[] = ["shopping", "ready-to-ship", "shipping"];

export const ANTRI_ORDER_STATUSES: OrderStatus[] = ["pending-confirmation", "awaiting-payment", "processing", "completed", "cancelled"];

export type StatusOrder = Pick<Order, "status" | "paymentStatus"> & Partial<Pick<Order, "orderType" | "queue" | "confirmation" | "proof">>;

const STARTED: QueueStatus[] = ["queueing", "called", "done", "forfeited"];

export function antriStage(order: StatusOrder, nowIso?: string | null): AntriStage {
  const q = order.queue;
  const c = order.confirmation;
  if (q && (q.status === "done" || q.status === "forfeited")) return q.status;
  if (order.status === "cancelled") return c?.expired ? "expired" : "cancelled";
  if (q && STARTED.includes(q.status)) return q.status;
  if (!c || c.status === "pending") return dadakanExpired({ ...order, orderType: "antri" }, nowIso) ? "expired" : "pending-confirmation";
  if (c.status === "rejected") return c.expired ? "expired" : "cancelled";
  if (order.paymentStatus === "paid") return "scheduled";
  if (AWAITING_VERIFICATION.includes(order.paymentStatus) && (order.paymentStatus === "verification" || order.proof !== null)) return "awaiting-verification";
  return "awaiting-payment";
}

export function canonicalAntriStatus(order: StatusOrder): OrderStatus {
  const stage = antriStage(order);
  if (stage === "done" || stage === "forfeited") return "completed";
  if (stage === "cancelled" || stage === "expired") return "cancelled";
  if (stage === "queueing" || stage === "called" || stage === "scheduled") return "processing";
  return order.status === "awaiting-payment" ? "awaiting-payment" : "pending-confirmation";
}

export type StatusKey = OrderStatus | "expired" | `antri:${AntriStage}`;

const JASTIP_LABEL: Record<OrderStatus | "expired", string> = {
  "pending-confirmation": "Menunggu konfirmasi",
  "awaiting-payment": "Menunggu pembayaran",
  processing: "Diproses",
  shopping: "Sedang dibelanjakan",
  "ready-to-ship": "Siap dikirim",
  shipping: "Dalam pengiriman",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

export function jastipStatusKey(order: StatusOrder): OrderStatus | "expired" {
  if (order.status === "cancelled" && order.confirmation?.expired) return "expired";
  if (order.status === "pending-confirmation" && order.confirmation?.status === "accepted") return "awaiting-payment";
  return order.status;
}

export function statusKey(order: StatusOrder, nowIso?: string | null): StatusKey {
  return orderTypeOf(order) === "antri" ? `antri:${antriStage(order, nowIso)}` : jastipStatusKey(order);
}

export function statusKeyLabel(key: StatusKey) {
  return key.startsWith("antri:") ? ANTRI_STAGE_LABEL[key.slice(6) as AntriStage] : JASTIP_LABEL[key as OrderStatus | "expired"];
}

export function orderStatusLabel(order: StatusOrder, nowIso?: string | null) {
  return statusKeyLabel(statusKey(order, nowIso));
}

export type StatusFilterOption = { value: StatusKey; label: string; group: string };

const TYPE_GROUP: Record<OrderType, string> = { batch: "Jastip", dadakan: "Jastip", prioritas: "Jastip", antri: "Jasa antri" };

export function statusFilterOptions(): StatusFilterOption[] {
  const jastip = (Object.keys(JASTIP_LABEL) as (OrderStatus | "expired")[]).map((k) => ({ value: k as StatusKey, label: JASTIP_LABEL[k], group: TYPE_GROUP.batch }));
  const antri = ANTRI_STAGES.map((s) => ({ value: `antri:${s}` as StatusKey, label: ANTRI_STAGE_LABEL[s], group: TYPE_GROUP.antri }));
  return [...jastip, ...antri];
}

export type StatusTone = "neutral" | "waiting" | "active" | "attention" | "done" | "off" | "error";

export function statusTone(key: StatusKey): StatusTone {
  switch (key) {
    case "pending-confirmation":
    case "antri:pending-confirmation":
      return "neutral";
    case "awaiting-payment":
    case "antri:awaiting-payment":
    case "antri:awaiting-verification":
      return "waiting";
    case "processing":
    case "shopping":
    case "shipping":
    case "antri:scheduled":
    case "antri:queueing":
      return "active";
    case "ready-to-ship":
    case "antri:called":
      return "attention";
    case "completed":
    case "antri:done":
      return "done";
    case "antri:forfeited":
      return "error";
    default:
      return "off";
  }
}

export type AntriAction = "accept" | "reject" | "cancel" | QueueStatus;

export const ANTRI_TRANSITIONS: Record<AntriStage, AntriAction[]> = {
  "pending-confirmation": ["accept", "reject"],
  "awaiting-payment": ["cancel"],
  "awaiting-verification": ["cancel"],
  scheduled: ["queueing", "forfeited", "cancel"],
  queueing: ["called", "done", "forfeited"],
  called: ["done", "forfeited"],
  done: [],
  forfeited: [],
  cancelled: [],
  expired: [],
};

export function antriActions(order: StatusOrder, nowIso?: string | null) {
  return ANTRI_TRANSITIONS[antriStage(order, nowIso)];
}

export type PaymentNotice =
  | { kind: "pay"; title: string; body: string }
  | { kind: "verifying"; title: string; body: string }
  | { kind: "paid"; title: string; body: string }
  | null;

export function paymentNotice(order: StatusOrder & Partial<Pick<Order, "proof">>, acceptedTitle: string, acceptedBody: string, nowIso?: string | null): PaymentNotice {
  if (order.status === "cancelled") return null;
  if (orderTypeOf(order) === "batch") return null;
  if (order.confirmation?.status !== "accepted") return null;
  if (order.paymentStatus === "paid") return { kind: "paid", title: "Pembayaran terverifikasi", body: `Status sekarang: ${orderStatusLabel(order, nowIso)}.` };
  if (order.paymentStatus === "refunded") return null;
  if (AWAITING_VERIFICATION.includes(order.paymentStatus) && (order.paymentStatus === "verification" || order.proof !== null)) {
    return { kind: "verifying", title: "Bukti bayar lagi dicek", body: "Bukti bayarmu udah masuk dan lagi diverifikasi admin. Kamu gak perlu upload lagi." };
  }
  return { kind: "pay", title: acceptedTitle, body: acceptedBody };
}

export type ProofCardMode = "upload" | "submitted" | "verified" | "hidden";

export function proofCardMode(order: StatusOrder & Partial<Pick<Order, "proof" | "proofState" | "proofCheck">>, canUpload: boolean, needsReupload: boolean): ProofCardMode {
  if (order.status === "cancelled") return order.paymentStatus === "paid" ? "verified" : "hidden";
  if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") return order.paymentStatus === "paid" ? "verified" : "hidden";
  if (order.paymentStatus === "rejected" || needsReupload) return canUpload ? "upload" : order.proof ? "submitted" : "hidden";
  if (order.proof && AWAITING_VERIFICATION.includes(order.paymentStatus)) return "submitted";
  return canUpload ? "upload" : "hidden";
}

export const ANTRI_STATUS_MESSAGE = "Status jasa antri diubah lewat tombol antrian (Mulai antri, Giliran dipanggil, Selesai, Hangus), bukan status jastip.";

export function adminStatusChangeError(order: StatusOrder, next: OrderStatus | undefined, nowIso?: string | null): string | null {
  if (next === undefined || next === order.status) return null;
  if (orderTypeOf(order) !== "antri") return null;
  if (next !== "cancelled") return ANTRI_STATUS_MESSAGE;
  return antriActions(order, nowIso).includes("cancel") ? null : "Jasa antri di tahap ini gak bisa dibatalkan.";
}

export function antriPaymentPatch(order: StatusOrder, nextPayment: Order["paymentStatus"] | undefined): Record<string, unknown> {
  if (orderTypeOf(order) !== "antri" || nextPayment !== "paid") return {};
  return order.status === "pending-confirmation" || order.status === "awaiting-payment" ? { status: "processing" } : {};
}
