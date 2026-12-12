import { formatDateTime, formatDay } from "../format";
import type { DeliveryMethod, ProofCheckStatus } from "../types";

export const NOTIFY_EVENT_TYPES = ["order", "dadakan", "prioritas", "antri", "proof", "cancel", "review", "request", "complete", "rejoin", "shortage"] as const;

export type NotifyEventType = (typeof NOTIFY_EVENT_TYPES)[number];

export const NOTIFY_EVENT_LABEL: Record<NotifyEventType, string> = {
  order: "Order baru",
  dadakan: "Order dadakan",
  prioritas: "Order prioritas",
  antri: "Jasa antri",
  proof: "Bukti bayar diupload",
  cancel: "Pengajuan pembatalan",
  review: "Ulasan baru",
  request: "Request resto baru",
  complete: "Pesanan diselesaikan customer",
  rejoin: "Minta masuk antrian lagi",
  shortage: "Ringkasan stok kurang setelah belanja",
};

export type OrderNotifyEvent = {
  type: "order";
  orderId: string;
  customerName: string;
  total: number;
  tax?: number;
  restaurants: { name: string; qty: number; note?: string }[];
  delivery: DeliveryMethod;
  batch: string;
};

export type DadakanNotifyEvent = {
  type: "dadakan";
  orderId: string;
  customerName: string;
  total: number;
  tax?: number;
  requestedDate: string;
  confirmBy: string;
  restaurants: { name: string; items: { name: string; qty: number }[]; note?: string }[];
  delivery: DeliveryMethod;
};

export type PrioritasNotifyEvent = {
  type: "prioritas";
  orderId: string;
  customerName: string;
  total: number;
  tax?: number;
  deliverBy: string;
  confirmBy: string;
  priorityFee: number;
  hoursUnknown: string[];
  restaurants: { name: string; items: { name: string; qty: number }[]; note?: string }[];
  delivery: DeliveryMethod;
};

export type AntriNotifyEvent = {
  type: "antri";
  orderId: string;
  customerName: string;
  placeName: string;
  customPlace?: { instagram: string | null } | null;
  date: string;
  arrivalTime: string;
  people: number;
  total: number;
  tax?: number;
  confirmBy: string;
  preOrder: { name: string; qty: number; modifiers: string }[];
};

export type ProofNotifyEvent = {
  type: "proof";
  orderId: string;
  proofKey: string;
  total: number;
  paymentMethod: string;
  check: { status: ProofCheckStatus; reasons: string[] } | null;
  label?: string;
  orderType?: string;
  statusLabel?: string;
};

export type CancelNotifyEvent = {
  type: "cancel";
  orderId: string;
  requestedAt: string;
  reason: string;
  paymentStatus: string;
  orderType?: string;
  statusLabel?: string;
};

export type ReviewNotifyEvent = {
  type: "review";
  reviewId: string;
  rating: number;
  text: string;
};

export type RequestNotifyEvent = {
  type: "request";
  requestId: string;
  name: string;
  instagram: string;
};

export type CompleteNotifyEvent = {
  type: "complete";
  orderId: string;
  completedAt: string;
  customerName: string;
};

export type RejoinNotifyEvent = {
  type: "rejoin";
  orderId: string;
  requestedAt: string;
  placeName: string;
  queueName: string;
};

export type ShortageNotifyEvent = {
  type: "shortage";
  batchId: string;
  batchLabel: string;
  finishedAt: string;
  orders: { orderId: string; lines: { name: string; fulfilled: number; qty: number; handling: string }[] }[];
};

export type NotifyEvent = OrderNotifyEvent | DadakanNotifyEvent | PrioritasNotifyEvent | AntriNotifyEvent | ProofNotifyEvent | CancelNotifyEvent | ReviewNotifyEvent | RequestNotifyEvent | CompleteNotifyEvent | RejoinNotifyEvent | ShortageNotifyEvent;

export type NotifySettings = { events: Record<NotifyEventType, boolean> };

export function parseNotifySettings(raw: unknown): NotifySettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const events = data.events && typeof data.events === "object" ? (data.events as Record<string, unknown>) : {};
  return { events: Object.fromEntries(NOTIFY_EVENT_TYPES.map((t) => [t, events[t] !== false])) as Record<NotifyEventType, boolean> };
}

export type NotifyTarget = { collection: string; id: string; key: NotifyEventType; ref: string };

export function notifyTarget(event: NotifyEvent): NotifyTarget {
  switch (event.type) {
    case "order":
      return { collection: "orders", id: event.orderId, key: "order", ref: event.orderId };
    case "dadakan":
      return { collection: "orders", id: event.orderId, key: "dadakan", ref: event.orderId };
    case "prioritas":
      return { collection: "orders", id: event.orderId, key: "prioritas", ref: event.orderId };
    case "antri":
      return { collection: "orders", id: event.orderId, key: "antri", ref: event.orderId };
    case "proof":
      return { collection: "orders", id: event.orderId, key: "proof", ref: event.proofKey };
    case "cancel":
      return { collection: "orders", id: event.orderId, key: "cancel", ref: event.requestedAt };
    case "review":
      return { collection: "reviewMeta", id: event.reviewId, key: "review", ref: event.reviewId };
    case "request":
      return { collection: "restaurantRequests", id: event.requestId, key: "request", ref: event.requestId };
    case "complete":
      return { collection: "orders", id: event.orderId, key: "complete", ref: event.completedAt };
    case "rejoin":
      return { collection: "orders", id: event.orderId, key: "rejoin", ref: event.requestedAt };
    case "shortage":
      return { collection: "shopping", id: event.batchId, key: "shortage", ref: event.finishedAt };
  }
}

export function alreadyNotified(notifiedAt: unknown, target: NotifyTarget) {
  if (!notifiedAt || typeof notifiedAt !== "object") return false;
  const prev = (notifiedAt as Record<string, unknown>)[target.key];
  return !!prev && typeof prev === "object" && (prev as { ref?: unknown }).ref === target.ref;
}

export function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function truncate(value: string, max: number) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function rupiah(value: number) {
  const digits = Math.abs(Math.round(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${value < 0 ? "-" : ""}Rp${digits}`;
}

export const CHECK_ICON: Record<ProofCheckStatus, string> = {
  match: "✅",
  mismatch: "⚠️",
  needs_review: "⚠️",
  unreadable: "❌",
  duplicate: "🔁",
};

const CHECK_TEXT: Record<ProofCheckStatus, string> = {
  match: "Cocok",
  mismatch: "Perlu dicek",
  needs_review: "Perlu dicek",
  unreadable: "Gak kebaca",
  duplicate: "Duplikat",
};

export function adminUrl(baseUrl: string | undefined, path: string) {
  const base = (baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) return null;
  return `${base}${path}`;
}

function link(baseUrl: string | undefined, path: string) {
  const url = adminUrl(baseUrl, path);
  return url ? `<a href="${escapeHtml(url)}">Buka di admin</a>` : null;
}

const orderPath = (id: string) => `/admin/orders?open=${encodeURIComponent(id)}`;

function lines(...parts: (string | null | undefined | false)[]) {
  return parts.filter((p): p is string => typeof p === "string").join("\n");
}

function noteLine(note: string | undefined) {
  return note ? `\n  📝 <b>Catatan:</b> <i>${escapeHtml(truncate(note, 200))}</i>` : "";
}

function taxNote(tax: number | undefined) {
  return tax ? ` (termasuk PPN ${rupiah(tax)})` : "";
}

export function formatNotifyMessage(event: NotifyEvent, baseUrl?: string) {
  const e = escapeHtml;
  switch (event.type) {
    case "order": {
      const items = event.restaurants.map((r) => `• ${e(r.name)}: ${r.qty} item${noteLine(r.note)}`);
      return lines(
        `🛍️ <b>Order baru #${e(event.orderId)}</b>`,
        `Nama: ${e(event.customerName)}`,
        `Total: <b>${rupiah(event.total)}</b>${taxNote(event.tax)}`,
        items.length ? `Item:\n${items.join("\n")}` : null,
        `Metode: ${event.delivery === "courier" ? "Diantar" : "Ambil sendiri"}`,
        `Batch: ${e(event.batch)}`,
        link(baseUrl, orderPath(event.orderId)),
      );
    }
    case "dadakan": {
      const groups = event.restaurants.map((r) => `<b>${e(r.name)}</b>\n${r.items.map((i) => `• ${i.qty}× ${e(i.name)}`).join("\n")}${noteLine(r.note)}`);
      return lines(
        `⚡ <b>Order dadakan #${e(event.orderId)}</b>`,
        `Nama: ${e(event.customerName)}`,
        `Tanggal diminta: <b>${e(formatDay(event.requestedDate))}</b>`,
        `Total: <b>${rupiah(event.total)}</b>${taxNote(event.tax)}`,
        groups.length ? `Item:\n${groups.join("\n")}` : null,
        `Metode: ${event.delivery === "courier" ? "Diantar" : "Ambil sendiri"}`,
        `Konfirmasi sebelum: <b>${e(formatDateTime(event.confirmBy))}</b>`,
        link(baseUrl, orderPath(event.orderId)),
      );
    }
    case "prioritas": {
      const groups = event.restaurants.map((r) => `<b>${e(r.name)}</b>\n${r.items.map((i) => `• ${i.qty}× ${e(i.name)}`).join("\n")}${noteLine(r.note)}`);
      return lines(
        `🚀 <b>Order prioritas #${e(event.orderId)}</b>`,
        `Nama: ${e(event.customerName)}`,
        `Sampai paling lambat: <b>${e(formatDateTime(event.deliverBy))}</b>`,
        `Total: <b>${rupiah(event.total)}</b> (termasuk biaya prioritas ${rupiah(event.priorityFee)}${event.tax ? `, PPN ${rupiah(event.tax)}` : ""})`,
        groups.length ? `Item:\n${groups.join("\n")}` : null,
        event.hoursUnknown.length ? `⚠️ Jam buka belum diisi: ${e(event.hoursUnknown.join(", "))}. Cek dulu restonya buka.` : null,
        `Metode: ${event.delivery === "courier" ? "Diantar" : "Ambil sendiri"}`,
        `Konfirmasi sebelum: <b>${e(formatDateTime(event.confirmBy))}</b>`,
        link(baseUrl, orderPath(event.orderId)),
      );
    }
    case "antri": {
      const pre = event.preOrder.map((p) => `• ${p.qty}× ${e(p.name)}${p.modifiers ? ` (${e(p.modifiers)})` : ""}`);
      return lines(
        `🧍 <b>Jasa antri baru #${e(event.orderId)}</b>`,
        `Nama: ${e(event.customerName)}`,
        `Tempat: <b>${e(event.placeName)}</b>`,
        event.customPlace ? `🏷️ <b>Resto custom</b>${event.customPlace.instagram ? ` · IG @${e(event.customPlace.instagram)}` : ""} · cek dulu restonya` : null,
        `Tanggal: <b>${e(formatDay(event.date))}</b>`,
        `Jam datang: <b>${e(event.arrivalTime)}</b>`,
        `Jumlah orang: ${event.people}`,
        pre.length ? `Pre-order:\n${pre.join("\n")}` : "Pre-order: -",
        `Total: <b>${rupiah(event.total)}</b>${taxNote(event.tax)}`,
        `Konfirmasi sebelum: <b>${e(formatDateTime(event.confirmBy))}</b>`,
        link(baseUrl, orderPath(event.orderId)),
      );
    }
    case "proof": {
      const check = event.check;
      const reasons = check ? check.reasons.filter(Boolean).slice(0, 3).map((r) => `  - ${e(truncate(r, 120))}`) : [];
      return lines(
        `💸 <b>Bukti bayar masuk #${e(event.orderId)}</b>`,
        event.label ? `Jenis: <b>${e(event.label)}</b>` : null,
        event.orderType ? `Order: ${e(event.orderType)}${event.statusLabel ? ` · ${e(event.statusLabel)}` : ""}` : null,
        `${event.label ? "Nominal" : "Total"}: <b>${rupiah(event.total)}</b>`,
        `Metode bayar: ${e(event.paymentMethod)}`,
        check ? `Pra-cek: ${CHECK_ICON[check.status]} ${CHECK_TEXT[check.status]}` : null,
        reasons.length ? reasons.join("\n") : null,
        link(baseUrl, orderPath(event.orderId)),
      );
    }
    case "cancel":
      return lines(
        `🚫 <b>Minta batal #${e(event.orderId)}</b>`,
        event.orderType ? `Order: ${e(event.orderType)}${event.statusLabel ? ` · ${e(event.statusLabel)}` : ""}` : null,
        `Alasan: ${e(truncate(event.reason, 300))}`,
        `Status bayar: ${e(event.paymentStatus)}`,
        link(baseUrl, orderPath(event.orderId)),
      );
    case "review": {
      const rating = Math.max(0, Math.min(5, Math.round(event.rating)));
      return lines(
        `⭐ <b>Ulasan baru</b>`,
        `Rating: ${"★".repeat(rating)}${"☆".repeat(5 - rating)} (${rating}/5)`,
        event.text.trim() ? `"${e(truncate(event.text, 160))}"` : null,
        `Menunggu moderasi.`,
        link(baseUrl, "/admin/reviews"),
      );
    }
    case "request":
      return lines(
        `📍 <b>Request resto</b>`,
        `Nama: ${e(event.name)}`,
        `IG: @${e(event.instagram.replace(/^@+/, ""))}`,
        link(baseUrl, "/admin/requests"),
      );
    case "complete":
      return lines(
        `✅ <b>Pesanan #${e(event.orderId)} diselesaikan customer</b>`,
        `Nama: ${e(event.customerName)}`,
        `Waktu: ${e(formatDateTime(event.completedAt))}`,
        link(baseUrl, orderPath(event.orderId)),
      );
    case "rejoin":
      return lines(
        `🔁 <b>Minta masuk antrian lagi #${e(event.orderId)}</b>`,
        `Tempat: <b>${e(event.placeName)}</b>`,
        `Atas nama: ${e(event.queueName)}`,
        `Diminta: ${e(formatDateTime(event.requestedAt))}`,
        link(baseUrl, orderPath(event.orderId)),
      );
    case "shortage": {
      const blocks = event.orders.slice(0, 20).map((o) => `<b>#${e(o.orderId)}</b>\n${o.lines.map((l) => `• ${e(l.name)}: dapat ${l.fulfilled} dari ${l.qty} · ${e(l.handling)}`).join("\n")}`);
      return lines(
        `📦 <b>Stok kurang · ${e(event.batchLabel)}</b>`,
        `${event.orders.length} pesanan kena kekurangan.`,
        blocks.join("\n"),
        event.orders.length > 20 ? `dan ${event.orders.length - 20} pesanan lain` : null,
        link(baseUrl, "/admin/orders"),
      );
    }
  }
}

export function formatTestMessage(baseUrl?: string) {
  return lines(`🔔 <b>Notif tes Shop and Bite</b>`, `Bot Telegram udah tersambung.`, link(baseUrl, "/admin/settings"));
}
