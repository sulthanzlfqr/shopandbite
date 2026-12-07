import { rupiah } from "./format";
import type { Order, OrderVoucher, Voucher, VoucherType } from "./types";

export const VOUCHER_TYPE_LABEL: Record<VoucherType, string> = {
  percent: "Persen dari biaya jasa",
  amount: "Potongan nominal dari biaya jasa",
  "free-fee": "Gratis biaya jasa",
};

export const VOUCHER_ATTEMPT_LIMIT = 10;
export const VOUCHER_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

const CODE = /^[A-Z0-9-]{3,24}$/;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function normalizeCode(raw: unknown) {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export type VoucherInput = Omit<Voucher, "usedCount" | "totalDiscount">;

function intOrNull(v: unknown) {
  if (v === null || v === undefined || v === "") return null;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : NaN;
}

function idList(v: unknown) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) return null;
  const ids = v.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(x));
  return ids.length === v.length ? Array.from(new Set(ids)) : null;
}

export function parseVoucherInput(raw: unknown): VoucherInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data voucher gak valid." };
  const b = raw as Record<string, unknown>;
  const code = normalizeCode(b.code);
  if (!code) return { error: "Kode voucher 3–24 karakter, cuma huruf, angka, atau strip." };
  if (b.type !== "percent" && b.type !== "amount" && b.type !== "free-fee") return { error: "Tipe voucher gak valid." };
  const type = b.type as VoucherType;
  const value = type === "free-fee" ? 0 : intOrNull(b.value);
  if (value === null || Number.isNaN(value) || (type !== "free-fee" && value <= 0)) return { error: "Nilai voucher harus angka bulat lebih dari 0." };
  if (type === "percent" && value > 100) return { error: "Persen voucher maksimal 100." };
  const maxDiscount = intOrNull(b.maxDiscount);
  if (Number.isNaN(maxDiscount) || maxDiscount === 0) return { error: "Maksimal potongan harus angka bulat lebih dari 0 atau dikosongin." };
  const minSubtotal = intOrNull(b.minSubtotal) ?? 0;
  if (Number.isNaN(minSubtotal)) return { error: "Minimal subtotal harus angka bulat." };
  if (typeof b.startsAt !== "string" || !LOCAL_DATETIME.test(b.startsAt) || typeof b.endsAt !== "string" || !LOCAL_DATETIME.test(b.endsAt)) return { error: "Isi tanggal berlaku dari dan sampai." };
  if (b.endsAt <= b.startsAt) return { error: "Tanggal selesai harus setelah tanggal mulai." };
  const quota = intOrNull(b.quota);
  if (Number.isNaN(quota) || quota === 0) return { error: "Kuota harus angka bulat lebih dari 0 atau dikosongin." };
  const perUserLimit = intOrNull(b.perUserLimit) ?? 1;
  if (Number.isNaN(perUserLimit) || perUserLimit < 1) return { error: "Batas per user minimal 1." };
  const restaurantIds = idList(b.restaurantIds);
  const batchIds = idList(b.batchIds);
  if (!restaurantIds || !batchIds) return { error: "Daftar resto atau batch gak valid." };
  return {
    code,
    type,
    value,
    maxDiscount,
    minSubtotal,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    quota,
    perUserLimit,
    firstOrderOnly: b.firstOrderOnly === true,
    restaurantIds,
    batchIds,
    active: b.active !== false,
  };
}

export type VoucherOrder = { subtotal: number; batchId: string; items: { restaurantId: string; jastipFee: number; qty: number }[] };
export type VoucherContext = { now: string; userUses: number; hasPriorOrder: boolean };

export function evaluateVoucher(v: Voucher | null | undefined, order: VoucherOrder, ctx: VoucherContext): { discount: number; eligibleFee: number } | { error: string } {
  if (!v || !v.active) return { error: "Kode voucher gak ditemukan atau udah gak aktif." };
  if (ctx.now < v.startsAt) return { error: "Voucher ini belum bisa dipakai." };
  if (ctx.now > v.endsAt) return { error: "Voucher ini udah kedaluwarsa." };
  if (v.quota !== null && v.usedCount >= v.quota) return { error: "Kuota voucher ini udah habis." };
  if (ctx.userUses >= v.perUserLimit) return { error: "Kamu udah mencapai batas pemakaian voucher ini." };
  if (v.firstOrderOnly && ctx.hasPriorOrder) return { error: "Voucher ini khusus pesanan pertama." };
  if (v.batchIds.length && !order.batchId) return { error: "Voucher ini cuma berlaku buat order batch tertentu." };
  if (v.batchIds.length && !v.batchIds.includes(order.batchId)) return { error: "Voucher ini gak berlaku di batch ini." };
  if (order.subtotal < v.minSubtotal) return { error: `Minimal belanja produk ${rupiah(v.minSubtotal)} buat pakai voucher ini.` };
  const eligible = v.restaurantIds.length ? order.items.filter((i) => v.restaurantIds.includes(i.restaurantId)) : order.items;
  const eligibleFee = eligible.reduce((s, i) => s + i.jastipFee * i.qty, 0);
  if (eligibleFee <= 0) return { error: v.restaurantIds.length ? "Voucher ini cuma berlaku buat resto tertentu." : "Gak ada biaya jasa yang bisa dipotong." };
  let discount = v.type === "percent" ? Math.floor((eligibleFee * v.value) / 100) : v.type === "amount" ? v.value : eligibleFee;
  if (v.maxDiscount !== null) discount = Math.min(discount, v.maxDiscount);
  discount = Math.max(0, Math.min(Math.round(discount), eligibleFee));
  if (discount <= 0) return { error: "Voucher ini gak ngasih potongan buat pesanan ini." };
  return { discount, eligibleFee };
}

export function voucherSnapshot(v: Pick<Voucher, "code" | "type" | "value" | "maxDiscount">, discount: number): OrderVoucher {
  return { code: v.code, type: v.type, value: v.value, maxDiscount: v.maxDiscount, discount };
}

export function voucherToRelease(order: Pick<Order, "voucher">) {
  const v = order.voucher;
  if (!v || v.released) return null;
  return { code: v.code, discount: v.discount };
}

export function effectiveVoucherDiscount(order: Pick<Order, "voucherDiscount" | "jastipTotal">, effectiveJastip: number) {
  const discount = order.voucherDiscount ?? 0;
  if (discount <= 0 || order.jastipTotal <= 0) return 0;
  return Math.min(effectiveJastip, Math.round((discount * effectiveJastip) / order.jastipTotal));
}

export function netJastip(order: Pick<Order, "voucherDiscount" | "jastipTotal">, effectiveJastip: number) {
  return Math.max(0, effectiveJastip - effectiveVoucherDiscount(order, effectiveJastip));
}

export function describeVoucher(v: Pick<Voucher, "type" | "value" | "maxDiscount">) {
  const cap = v.maxDiscount ? `, maks ${rupiah(v.maxDiscount)}` : "";
  if (v.type === "percent") return `${v.value}% biaya jasa${cap}`;
  if (v.type === "amount") return `Potongan biaya jasa ${rupiah(v.value)}`;
  return `Gratis biaya jasa${cap}`;
}
