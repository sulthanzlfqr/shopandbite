import { normalizePhone } from "./format";
import { isSelection } from "./modifiers";
import { normalizeCode } from "./vouchers";
import { paymentMethodShape } from "./payment-settings";
import { TERMS_VERSION } from "./terms";
import { parseRestaurantNotes, type RestaurantNotes } from "./restaurant-notes";
import type { DeliveryMethod, OrderType, PaymentMethod } from "./types";

export type CreateOrderInput = {
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  addressId?: string;
  orderType: OrderType;
  batchId: string;
  requestedDate?: string;
  deliverBy?: string;
  notes?: string;
  restaurantNotes: RestaurantNotes;
  paymentMethod: PaymentMethod;
  items: { productId: string; qty: number; modifiers?: Record<string, string[]> }[];
  boxRestaurantIds: string[];
  termsVersion: string;
  voucherCode?: string;
};

export const TERMS_REQUIRED_MESSAGE = "Kamu perlu baca dan setuju ketentuan jastip dulu ya.";

export const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 120 && !v.includes("/");

export function parseNotes(raw: unknown): string | { error: string } {
  const notes = typeof raw === "string" ? raw.trim() : "";
  if (notes.length > 300) return { error: "Catatan maksimal 300 karakter." };
  return notes;
}

export function parseCreateOrder(raw: unknown): CreateOrderInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data pesanan gak valid." };
  const b = raw as Record<string, unknown>;
  if (b.termsAccepted !== true || b.termsVersion !== TERMS_VERSION) return { error: TERMS_REQUIRED_MESSAGE };
  const customerName = typeof b.customerName === "string" ? b.customerName.trim() : "";
  if (customerName.length < 2 || customerName.length > 80) return { error: "Nama minimal 2 karakter." };
  const whatsapp = typeof b.whatsapp === "string" ? normalizePhone(b.whatsapp) : "";
  if (!/^628\d{8,12}$/.test(whatsapp)) return { error: "Nomor WhatsApp belum valid." };
  if (b.delivery !== "courier" && b.delivery !== "pickup") return { error: "Metode pengiriman gak valid." };
  if (b.delivery === "courier" && !isId(b.addressId)) return { error: "Pilih atau tambahin alamat pengiriman dulu ya." };
  if (b.orderType !== undefined && b.orderType !== "batch" && b.orderType !== "dadakan" && b.orderType !== "prioritas") return { error: "Tipe pesanan gak valid." };
  const orderType: OrderType = b.orderType === "dadakan" || b.orderType === "prioritas" ? b.orderType : "batch";
  if (orderType === "batch" && !isId(b.batchId)) return { error: "Pilih batch yang lagi buka." };
  if (orderType === "dadakan" && (typeof b.requestedDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.requestedDate))) return { error: "Pilih tanggal belanja buat order dadakan." };
  if (orderType === "prioritas" && (typeof b.deliverBy !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.deliverBy))) return { error: "Pilih tanggal dan jam paling lambat sampai." };
  const notes = parseNotes(b.notes);
  if (typeof notes !== "string") return notes;
  const parsedNotes = parseRestaurantNotes(b.restaurantNotes);
  if ("error" in parsedNotes) return parsedNotes;
  const paymentMethod = paymentMethodShape(b.paymentMethod);
  if (!paymentMethod) return { error: "Metode pembayaran gak valid. Pilih transfer bank atau QRIS." };
  if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 100) return { error: "Keranjangmu kosong." };
  const items: { productId: string; qty: number; modifiers?: Record<string, string[]> }[] = [];
  for (const it of b.items) {
    const { productId, qty, modifiers } = (it ?? {}) as { productId?: unknown; qty?: unknown; modifiers?: unknown };
    if (!isId(productId) || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 20) return { error: "Isi keranjang gak valid." };
    if (items.some((x) => x.productId === productId)) return { error: "Isi keranjang gak valid." };
    if (modifiers !== undefined && modifiers !== null && !isSelection(modifiers)) return { error: "Pilihan varian gak valid." };
    items.push({ productId, qty, ...(isSelection(modifiers) ? { modifiers } : {}) });
  }
  let voucherCode: string | undefined;
  if (b.voucherCode !== undefined && b.voucherCode !== null && b.voucherCode !== "") {
    const code = normalizeCode(b.voucherCode);
    if (!code) return { error: "Kode voucher gak ditemukan atau udah gak aktif." };
    voucherCode = code;
  }
  const rawBox = b.boxRestaurantIds ?? [];
  if (!Array.isArray(rawBox) || rawBox.length > 50 || !rawBox.every(isId)) return { error: "Pilihan box gak valid." };
  return {
    boxRestaurantIds: Array.from(new Set(rawBox)),
    customerName,
    whatsapp,
    delivery: b.delivery,
    addressId: b.delivery === "courier" ? (b.addressId as string) : undefined,
    orderType,
    batchId: orderType === "batch" ? (b.batchId as string) : "",
    requestedDate: orderType === "dadakan" ? (b.requestedDate as string) : undefined,
    deliverBy: orderType === "prioritas" ? (b.deliverBy as string) : undefined,
    notes: notes || undefined,
    restaurantNotes: parsedNotes.notes,
    paymentMethod,
    items,
    termsVersion: TERMS_VERSION,
    voucherCode,
  };
}
