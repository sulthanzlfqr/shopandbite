import { needsDadakanConfirmation, orderTypeOf } from "./dadakan";
import { rupiah } from "./format";
import { hasPendingCancel } from "./order-rules";
import { outstandingCharges, shortageOf } from "./price-adjust";
import { AWAITING_VERIFICATION } from "./proof/rules";
import { allocationRank, paidAtOf } from "./shortage";
import type { Order, OrderItem, OrderStatus, Product, QueueStatus, StockAsk, WaNotified } from "./types";
import { isWaTemplateId, templateDef, waDate, type WaTemplateId, type WaVars } from "./wa-templates";

export const WA_NOTIFY_SINCE = "2026-12-08";
export const LEGACY_CLOSED_DAYS = 3;

type StageOrder = Pick<Order, "status" | "paymentStatus" | "delivery"> &
  Partial<Pick<Order, "orderType" | "confirmation" | "cancelRequest" | "refund" | "extraCharges" | "queue" | "proofState" | "proofUploads" | "items">>;

export type NotifyStage = { key: string; templateId: WaTemplateId };

export function notifyStage(order: StageOrder): NotifyStage | null {
  const type = orderTypeOf(order);
  const paid = order.paymentStatus === "paid";
  if (order.status === "cancelled") {
    if (order.confirmation?.status === "rejected") return { key: "order-rejected", templateId: "a-order-rejected" };
    if (order.refund?.status === "refunded") return { key: "cancel-refunded", templateId: "a-refund-done" };
    return { key: "cancelled", templateId: "a-cancel-approved" };
  }
  const charges = outstandingCharges({ extraCharges: order.extraCharges ?? [] });
  if (charges.length) return { key: `charge-${charges.map((c) => c.id).sort().join(",")}`, templateId: "a-extra-charge" };
  if (order.status === "completed") return { key: "completed", templateId: "a-completed-review" };
  if (!paid) {
    if (order.proofState === "rejected" || order.proofState === "needs_reupload") return { key: `proof-rejected-${order.proofUploads ?? 0}`, templateId: "a-proof-rejected" };
    if (type !== "batch" && type !== "antri" && order.confirmation?.status === "accepted") return { key: "order-accepted", templateId: "a-order-accepted" };
    return null;
  }
  if (type === "antri") {
    const q = order.queue;
    if (q?.status === "forfeited") return { key: "antri-forfeited", templateId: "a-antri-forfeited" };
    if (q?.rejoinRequest?.status === "approved" && q.status === "queueing") return { key: "antri-rejoin", templateId: "a-antri-rejoin-approved" };
    if (q?.status === "called") return { key: "antri-called", templateId: "a-antri-called" };
    if (q?.status === "queueing") return { key: "antri-queueing", templateId: "a-antri-reminder" };
    if (q?.status === "scheduled") return { key: "antri-scheduled", templateId: "a-antri-scheduled" };
    return null;
  }
  if (order.cancelRequest?.status === "rejected" && order.status === "processing") return { key: "cancel-rejected", templateId: "a-cancel-rejected" };
  switch (order.status) {
    case "processing":
      return { key: "paid", templateId: "a-payment-verified" };
    case "shopping": {
      const short = (order.items ?? []).filter((i) => shortageOf(i) || i.stockOut).length;
      return short ? { key: `shopping-short-${short}`, templateId: "a-shortage" } : { key: "shopping", templateId: "a-shopping-started" };
    }
    case "ready-to-ship":
      return order.delivery === "pickup" ? { key: "ready-pickup", templateId: "a-ready-pickup" } : { key: "ready-to-ship", templateId: "a-ready-to-ship" };
    case "shipping":
      return order.delivery === "courier" ? { key: "shipping", templateId: "a-shipped" } : { key: "ready-pickup", templateId: "a-ready-pickup" };
    default:
      return null;
  }
}

function localMs(iso: string | null | undefined) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const ms = Date.parse(iso.length >= 16 ? `${iso.slice(0, 16)}:00+07:00` : `${iso.slice(0, 10)}T00:00:00+07:00`);
  return Number.isNaN(ms) ? null : ms;
}

type NotifyOrder = StageOrder & Pick<Order, "createdAt"> & Partial<Pick<Order, "waNotified" | "completedAt">>;

export function needsNotify(order: NotifyOrder, nowIso?: string | null): NotifyStage | null {
  const stage = notifyStage(order);
  if (!stage) return null;
  if (order.waNotified?.stage === stage.key) return null;
  if (!order.waNotified && (order.createdAt ?? "").slice(0, 10) < WA_NOTIFY_SINCE) return null;
  if (order.status === "completed" || order.status === "cancelled") {
    const ref = localMs(order.completedAt ?? order.cancelRequest?.decidedAt ?? order.confirmation?.decidedAt ?? order.createdAt);
    const now = localMs(nowIso ?? null);
    if (ref !== null && now !== null && now - ref > LEGACY_CLOSED_DAYS * 86_400_000) return null;
  }
  return stage;
}

export function notifiedPatch(order: StageOrder, at: string, templateId?: string, manual = false): { waNotified: WaNotified } | null {
  const stage = notifyStage(order);
  if (!stage) return null;
  return { waNotified: { stage: stage.key, at, ...(templateId ? { templateId } : {}), ...(manual ? { manual: true } : {}) } };
}

export function notifiedText(notified: WaNotified | null | undefined, todayIso?: string | null) {
  if (!notified) return null;
  const label = notified.manual ? "Sudah dikabari manual" : isWaTemplateId(notified.templateId) ? templateDef(notified.templateId).label : "WhatsApp";
  const when = todayIso && notified.at.slice(0, 10) === todayIso.slice(0, 10) ? notified.at.slice(11, 16) : `${waDate(notified.at)} ${notified.at.slice(11, 16)}`.trim();
  return notified.manual ? `${label} · ${when}` : `Dikabari: ${label} · ${when}`;
}

export type NextStep =
  | { kind: "scroll"; title: string; hint: string; label: string; target: "dadakan" | "cancel" | "proof" | "refund" }
  | { kind: "wa"; title: string; hint: string; label: string; templateId: WaTemplateId }
  | { kind: "status"; title: string; hint: string; label: string; status: OrderStatus }
  | { kind: "ship"; title: string; hint: string; label: string }
  | { kind: "queue"; title: string; hint: string; label: string; queueStatus: QueueStatus };

type StepOrder = NotifyOrder & Pick<Order, "id"> & Partial<Pick<Order, "proof" | "proofUploaded" | "deliverBy">>;

export function nextStep(order: StepOrder, nowIso?: string | null): NextStep | null {
  const type = orderTypeOf(order);
  if (needsDadakanConfirmation(order, nowIso)) return { kind: "scroll", target: "dadakan", title: `Konfirmasi ${type === "prioritas" ? "order prioritas" : type === "antri" ? "jasa antri" : "order dadakan"}`, hint: "Cek jadwal lalu terima atau tolak sebelum batas waktunya.", label: "Putuskan sekarang" };
  if (hasPendingCancel(order)) return { kind: "scroll", target: "cancel", title: "Putuskan pengajuan batal", hint: "Customer minta pesanan dibatalkan.", label: "Lihat pengajuan" };
  if (order.status !== "cancelled" && AWAITING_VERIFICATION.includes(order.paymentStatus)) return { kind: "scroll", target: "proof", title: "Verifikasi pembayaran", hint: "Bukti bayar sudah masuk, cek nominal dan rekening tujuan.", label: "Cek bukti bayar" };
  const pending = needsNotify(order, nowIso);
  if (pending) return { kind: "wa", templateId: pending.templateId, title: "Kabari customer", hint: `Status sudah berubah, kirim "${templateDef(pending.templateId).label}".`, label: "Kirim WA" };
  if (outstandingCharges({ extraCharges: order.extraCharges ?? [] }).length) return { kind: "wa", templateId: "a-extra-charge", title: "Tunggu kekurangan bayar", hint: "Customer belum bayar tagihan tambahan.", label: "Kirim pengingat tagihan" };
  if (order.refund?.status === "pending") return { kind: "scroll", target: "refund", title: "Transfer refund", hint: "Setelah transfer, tandai refund selesai.", label: "Buka refund" };
  if (order.status === "cancelled" || order.status === "completed") return null;
  if (order.paymentStatus !== "paid") {
    if (order.status === "pending-confirmation") return null;
    return { kind: "wa", templateId: "a-payment-reminder", title: "Tunggu pembayaran", hint: "Pesanan belum dibayar.", label: "Kirim pengingat bayar" };
  }
  if (type === "antri") {
    const q = order.queue;
    if (q?.status === "scheduled") return { kind: "queue", queueStatus: "queueing", title: "Mulai antri", hint: "Tandai waktu mulai antri di lokasi.", label: "Mulai antri" };
    if (q?.status === "queueing" && !q.reminderSentAt) return { kind: "wa", templateId: "a-antri-reminder", title: "Kirim pengingat 30 menit", hint: "Kabari customer kalau giliran tinggal 30 menit lagi.", label: "Kirim pengingat" };
    if (q?.status === "queueing") return { kind: "queue", queueStatus: "called", title: "Giliran dipanggil", hint: "Tandai saat nama antrian dipanggil.", label: "Tandai dipanggil" };
    if (q?.status === "called") return { kind: "queue", queueStatus: "done", title: "Selesaikan antrian", hint: "Customer sudah sampai dan dilayani.", label: "Tandai selesai" };
    return null;
  }
  switch (order.status) {
    case "processing":
      return { kind: "status", status: "shopping", title: "Mulai belanja", hint: "Pembayaran lunas, pesanan siap dibelanjakan.", label: "Mulai belanja" };
    case "shopping":
      return { kind: "status", status: "ready-to-ship", title: order.delivery === "pickup" ? "Tandai siap diambil" : "Tandai siap dikirim", hint: "Semua item sudah dibeli dan dikemas.", label: order.delivery === "pickup" ? "Siap diambil" : "Siap dikirim" };
    case "ready-to-ship":
      return order.delivery === "courier"
        ? { kind: "ship", title: "Tandai dikirim + isi resi", hint: "Isi kurir, nomor resi, dan link lacak.", label: "Tandai dikirim" }
        : { kind: "status", status: "completed", title: "Tandai sudah diambil", hint: "Customer sudah ambil pesanannya.", label: "Tandai selesai" };
    case "shipping":
      return { kind: "status", status: "completed", title: "Tandai selesai", hint: "Pesanan sudah sampai di customer.", label: "Tandai selesai" };
    default:
      return null;
  }
}

export const STOCK_ASK_MINUTES = 15;
export const STOCK_SUBSTITUTE_MAX = 3;
export const STOCK_ASK_FALLBACK = " yang tersedia di resto yang sama";

export type StockAskState = { state: "not-notified" } | { state: "waiting"; minutesLeft: number; deadline: string } | { state: "overdue"; deadline: string } | { state: "decided" };

export function stockAskOf(order: Partial<Pick<Order, "stockAsks">>, productId: string): StockAsk | null {
  const list = (order.stockAsks ?? []).filter((a) => a.productId === productId);
  return list.length ? list[list.length - 1] : null;
}

export function stockAskStatus(order: Partial<Pick<Order, "stockAsks">>, item: Pick<OrderItem, "productId"> & Partial<Pick<OrderItem, "stockOut" | "shortage" | "fulfilledQty" | "qty">>, nowMs: number): StockAskState {
  if (item.stockOut || item.shortage) return { state: "decided" };
  const ask = stockAskOf(order, item.productId);
  if (!ask) return { state: "not-notified" };
  const deadline = localMs(ask.deadline);
  if (deadline === null) return { state: "not-notified" };
  const left = Math.ceil((deadline - nowMs) / 60_000);
  return left > 0 ? { state: "waiting", minutesLeft: left, deadline: ask.deadline } : { state: "overdue", deadline: ask.deadline };
}

export function stockAskLabel(status: StockAskState) {
  switch (status.state) {
    case "not-notified":
      return "Belum dikabari";
    case "waiting":
      return `Menunggu jawaban (sisa ${status.minutesLeft} menit)`;
    case "overdue":
      return "Lewat batas jawab, proses refund";
    case "decided":
      return "Sudah diputuskan";
  }
}

export function defaultAskDeadline(nowIso: string, minutes = STOCK_ASK_MINUTES) {
  const ms = localMs(nowIso);
  if (ms === null) return nowIso;
  return new Date(ms + minutes * 60_000 + 7 * 3600_000).toISOString().slice(0, 16);
}

export function deadlineLabel(deadline: string, nowIso?: string | null) {
  const time = deadline.slice(11, 16);
  if (nowIso && deadline.slice(0, 10) !== nowIso.slice(0, 10)) return `${waDate(deadline)} ${time} WIB`;
  return `${time} WIB`;
}

export function priceDiffLabel(price: number, base: number) {
  if (price === base) return "harga sama";
  return price > base ? `+${rupiah(price - base)}` : `−${rupiah(base - price)}`;
}

export function substituteLines(item: Pick<OrderItem, "price">, substitutes: Pick<Product, "name" | "price">[]) {
  const picked = substitutes.slice(0, STOCK_SUBSTITUTE_MAX);
  if (!picked.length) return STOCK_ASK_FALLBACK;
  return `\n${picked.map((p) => `   • ${p.name} ${rupiah(p.price)} (${priceDiffLabel(p.price, item.price)})`).join("\n")}`;
}

export function stockAskVars(input: { item: Pick<OrderItem, "name" | "qty" | "price">; shortQty: number; refund: number; substitutes: Pick<Product, "name" | "price">[]; deadline: string; nowIso?: string | null }): WaVars {
  const { item, shortQty } = input;
  const short = Math.max(1, Math.min(item.qty, shortQty));
  const got = item.qty - short;
  return {
    kekurangan: `• ${item.name}: ${got > 0 ? `cuma dapat ${got} dari ${item.qty}` : `habis (pesan ${item.qty})`}`,
    opsiPengganti: substituteLines(item, input.substitutes),
    nominalRefund: rupiah(input.refund),
    batasJawab: deadlineLabel(input.deadline, input.nowIso),
  };
}

export type BulkChoice = WaTemplateId | "auto-ready";

export const BULK_CHOICES: { id: BulkChoice; label: string }[] = [
  { id: "a-shopping-started", label: "Mulai belanja" },
  { id: "auto-ready", label: "Siap dikirim / siap diambil" },
  { id: "a-payment-reminder", label: "Pengingat pembayaran" },
  { id: "a-batch-new", label: "Info batch baru" },
];

export function isBulkChoice(v: unknown): v is BulkChoice {
  return v === "auto-ready" || isWaTemplateId(v);
}

export function resolveBulkTemplate(choice: BulkChoice, order: Pick<Order, "delivery">): WaTemplateId {
  if (choice !== "auto-ready") return choice;
  return order.delivery === "pickup" ? "a-ready-pickup" : "a-ready-to-ship";
}

export function bulkChoiceLabel(choice: BulkChoice) {
  return BULK_CHOICES.find((c) => c.id === choice)?.label ?? templateDef(choice as WaTemplateId).label;
}

type QueueOrder = Pick<Order, "id" | "customerName" | "createdAt" | "whatsapp"> & Partial<Pick<Order, "orderType" | "verifiedAt" | "proof" | "queue">>;

export function bulkQueueOrder<T extends QueueOrder>(orders: T[]): T[] {
  const seen = new Set<string>();
  const list = orders.filter((o) => {
    if (seen.has(o.id) || !(o.queue?.whatsapp || o.whatsapp)) return false;
    seen.add(o.id);
    return true;
  });
  const ref = (o: T) => ({ orderId: o.id, customerName: o.customerName, qty: 0, orderType: orderTypeOf(o), paidAt: paidAtOf(o), createdAt: o.createdAt });
  return list.sort((a, b) => allocationRank(ref(a), ref(b)));
}

export const WA_QUEUE_KEY = "snb-wa-queue-v1";

export type WaQueue = { orderIds: string[]; choice: BulkChoice; index: number; sent: string[]; skipped: string[]; paused: boolean; startedAt: string };

export function newWaQueue(orderIds: string[], choice: BulkChoice, startedAt: string): WaQueue {
  return { orderIds: Array.from(new Set(orderIds)), choice, index: 0, sent: [], skipped: [], paused: false, startedAt };
}

export function queueCurrent(q: WaQueue) {
  return q.index < q.orderIds.length ? q.orderIds[q.index] : null;
}

export function queueDone(q: WaQueue) {
  return q.index >= q.orderIds.length;
}

export function queueProgress(q: WaQueue) {
  const total = q.orderIds.length;
  return `${Math.min(q.index + 1, total)}/${total}`;
}

export function queueMarkSent(q: WaQueue): WaQueue {
  const id = queueCurrent(q);
  if (!id || q.sent.includes(id)) return q;
  return { ...q, sent: [...q.sent, id] };
}

export function queueNext(q: WaQueue): WaQueue {
  const id = queueCurrent(q);
  if (!id) return q;
  const skipped = q.sent.includes(id) || q.skipped.includes(id) ? q.skipped : [...q.skipped, id];
  return { ...q, index: q.index + 1, skipped };
}

export function queuePause(q: WaQueue): WaQueue {
  return { ...q, paused: true };
}

export function queueResume(q: WaQueue): WaQueue {
  return { ...q, paused: false };
}

export function parseWaQueue(raw: unknown): WaQueue | null {
  if (!raw || typeof raw !== "object") return null;
  const q = raw as Partial<WaQueue>;
  const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
  if (!strings(q.orderIds) || !q.orderIds!.length || !isBulkChoice(q.choice) || typeof q.index !== "number" || !Number.isInteger(q.index) || q.index < 0) return null;
  return {
    orderIds: q.orderIds as string[],
    choice: q.choice,
    index: Math.min(q.index, q.orderIds!.length),
    sent: strings(q.sent) ? (q.sent as string[]) : [],
    skipped: strings(q.skipped) ? (q.skipped as string[]) : [],
    paused: q.paused === true,
    startedAt: typeof q.startedAt === "string" ? q.startedAt : "",
  };
}

export function loadWaQueue(storage: Pick<Storage, "getItem"> | null | undefined): WaQueue | null {
  try {
    const raw = storage?.getItem(WA_QUEUE_KEY);
    return raw ? parseWaQueue(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveWaQueue(storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined, q: WaQueue | null) {
  try {
    if (!q || queueDone(q)) storage?.removeItem(WA_QUEUE_KEY);
    else storage?.setItem(WA_QUEUE_KEY, JSON.stringify(q));
  } catch {}
}
