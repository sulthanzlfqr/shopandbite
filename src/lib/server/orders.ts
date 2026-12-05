import "server-only";

import { randomInt } from "node:crypto";
import { BANKS, EWALLETS } from "@/lib/config";
import { normalizePhone } from "@/lib/format";
import type { DeliveryMethod, PaymentMethod, PaymentStatus } from "@/lib/types";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function orderCode() {
  let out = "";
  for (let i = 0; i < 4; i++) out += CODE_CHARS[randomInt(CODE_CHARS.length)];
  return out;
}

export const ORDER_ID_PATTERN = /^SNB-\d{1,6}-[A-HJ-NP-Z2-9]{4}$/;

export function normalizeOrderId(raw: unknown) {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toUpperCase();
  return ORDER_ID_PATTERN.test(id) ? id : null;
}

export const EDITABLE_PAYMENT: PaymentStatus[] = ["unpaid", "rejected"];

export function parsePaymentMethod(raw: unknown): PaymentMethod | null {
  if (!raw || typeof raw !== "object") return null;
  const { type, provider } = raw as { type?: unknown; provider?: unknown };
  if (type === "qris") return { type: "qris" };
  if (type === "ewallet" && typeof provider === "string" && EWALLETS.some((e) => e.code === provider)) return { type, provider };
  if (type === "bank" && typeof provider === "string" && BANKS.some((b) => b.code === provider)) return { type, provider };
  return null;
}

export type CreateOrderInput = {
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  addressId?: string;
  batchId: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  items: { productId: string; qty: number }[];
  boxRestaurantIds: string[];
};

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 120 && !v.includes("/");

export function parseCreateOrder(raw: unknown): CreateOrderInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data pesanan gak valid." };
  const b = raw as Record<string, unknown>;
  const customerName = typeof b.customerName === "string" ? b.customerName.trim() : "";
  if (customerName.length < 2 || customerName.length > 80) return { error: "Nama minimal 2 karakter." };
  const whatsapp = typeof b.whatsapp === "string" ? normalizePhone(b.whatsapp) : "";
  if (!/^628\d{8,12}$/.test(whatsapp)) return { error: "Nomor WhatsApp belum valid." };
  if (b.delivery !== "courier" && b.delivery !== "pickup") return { error: "Metode pengiriman gak valid." };
  if (b.delivery === "courier" && !isId(b.addressId)) return { error: "Pilih atau tambahin alamat pengiriman dulu ya." };
  if (!isId(b.batchId)) return { error: "Pilih batch yang lagi buka." };
  const notes = typeof b.notes === "string" ? b.notes.trim() : "";
  if (notes.length > 300) return { error: "Catatan maksimal 300 karakter." };
  const paymentMethod = parsePaymentMethod(b.paymentMethod);
  if (!paymentMethod) return { error: "Metode pembayaran gak valid." };
  if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 100) return { error: "Keranjangmu kosong." };
  const items: { productId: string; qty: number }[] = [];
  for (const it of b.items) {
    const { productId, qty } = (it ?? {}) as { productId?: unknown; qty?: unknown };
    if (!isId(productId) || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 20) return { error: "Isi keranjang gak valid." };
    if (items.some((x) => x.productId === productId)) return { error: "Isi keranjang gak valid." };
    items.push({ productId, qty });
  }
  const rawBox = b.boxRestaurantIds ?? [];
  if (!Array.isArray(rawBox) || rawBox.length > 50 || !rawBox.every(isId)) return { error: "Pilihan box gak valid." };
  return {
    boxRestaurantIds: Array.from(new Set(rawBox)),
    customerName,
    whatsapp,
    delivery: b.delivery,
    addressId: b.delivery === "courier" ? (b.addressId as string) : undefined,
    batchId: b.batchId,
    notes: notes || undefined,
    paymentMethod,
    items,
  };
}
