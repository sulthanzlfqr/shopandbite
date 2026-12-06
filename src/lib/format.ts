import { CONTACT, DEFAULT_BANK_ACCOUNTS, instagramUrl, LEGACY_EWALLET_NAMES } from "./config";
import type { BankAccount, OrderStatus, PaymentMethod, PaymentStatus } from "./types";

export const OWNER_WHATSAPP = CONTACT.whatsapp;
export const INSTAGRAM_URL = instagramUrl(CONTACT.instagram);
export const OWNER_INSTAGRAM_URL = instagramUrl(CONTACT.ownerInstagram);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export function rupiah(value: number) {
  const sign = value < 0 ? "-" : "";
  const digits = Math.abs(Math.round(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp${digits}`;
}

export function compactRupiah(value: number) {
  if (value >= 1_000_000) return `Rp${(value / 1_000_000).toFixed(1).replace(".", ",")}jt`;
  if (value >= 1_000) return `Rp${Math.round(value / 1_000)}rb`;
  return rupiah(value);
}

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return { y, m, d, dow: date.getUTCDay() };
}

export function formatDate(iso: string) {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function formatDay(iso: string) {
  const { m, d, dow } = parts(iso);
  return `${DAYS[dow]}, ${d} ${MONTHS[m - 1]}`;
}

export function formatDateTime(iso: string) {
  const time = iso.length > 10 ? iso.slice(11, 16) : "";
  return time ? `${formatDate(iso)} · ${time}` : formatDate(iso);
}

export function shortDate(iso: string) {
  const { m, d } = parts(iso);
  return { day: String(d).padStart(2, "0"), month: MONTHS[m - 1].toUpperCase() };
}

export function waLink(message: string, phone = OWNER_WHATSAPP) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function adminChatMessage(orderId?: string | null) {
  return orderId ? `Halo admin Shop and Bite, aku mau tanya soal pesanan #${orderId}` : "Halo admin Shop and Bite, aku mau tanya dong";
}

export function orderIdFromLocation(pathname: string, search: URLSearchParams | null) {
  const detail = pathname.match(/^\/account\/orders\/([^/]+)\/?$/);
  if (detail) return decodeURIComponent(detail[1]);
  if (pathname === "/payment") return search?.get("order") || null;
  return null;
}

export function dadakanChatMessage(orderId: string) {
  return `Halo admin Shop and Bite, aku baru kirim order dadakan #${orderId}. Mohon dicek bisa atau gaknya ya.`;
}

export function cancelChatMessage(orderId: string) {
  return `Halo admin Shop and Bite, aku mau ngajuin pembatalan pesanan #${orderId}`;
}

export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  "pending-confirmation": "Pending Confirmation",
  "awaiting-payment": "Awaiting Payment",
  processing: "Processing",
  shopping: "Shopping",
  "ready-to-ship": "Ready to Ship",
  shipping: "Shipping",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  "proof-submitted": "Proof Submitted",
  verification: "Verification",
  paid: "Paid",
  rejected: "Rejected",
  refunded: "Refunded",
};

export const ORDER_STATUS_ID: Record<OrderStatus, string> = {
  "pending-confirmation": "Menunggu konfirmasi",
  "awaiting-payment": "Menunggu pembayaran",
  processing: "Diproses",
  shopping: "Sedang dibelanjakan",
  "ready-to-ship": "Siap dikirim",
  shipping: "Dalam pengiriman",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const PAYMENT_STATUS_ID: Record<PaymentStatus, string> = {
  unpaid: "Belum bayar",
  "proof-submitted": "Menunggu verifikasi",
  verification: "Sedang dicek",
  paid: "Lunas",
  rejected: "Bukti ditolak",
  refunded: "Dana dikembalikan",
};

export function paymentMethodLabel(m?: PaymentMethod, banks: BankAccount[] = DEFAULT_BANK_ACCOUNTS) {
  if (!m) return "-";
  if (m.type === "qris") return "QRIS";
  if (m.type === "ewallet") return `E-Wallet · ${(m.provider && LEGACY_EWALLET_NAMES[m.provider]) ?? m.provider ?? "-"}`;
  const bank = banks.find((b) => b.code === m.provider) ?? DEFAULT_BANK_ACCOUNTS.find((b) => b.code === m.provider);
  return `Transfer ${bank?.name ?? (m.provider ? m.provider.toUpperCase() : "Bank")}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export const ORDER_FLOW: OrderStatus[] = [
  "pending-confirmation",
  "awaiting-payment",
  "processing",
  "shopping",
  "ready-to-ship",
  "shipping",
  "completed",
];

export function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
