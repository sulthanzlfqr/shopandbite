import { evaluateVoucher, normalizeCode, voucherSnapshot, voucherToRelease, type VoucherOrder } from "./vouchers";
import type { Order, OrderVoucher, Voucher } from "./types";

export type VoucherReads = {
  voucher(code: string): Promise<Voucher | null>;
  userUses(code: string, uid: string): Promise<number>;
  hasPriorOrder(uid: string): Promise<boolean>;
};

export type VoucherWrites = {
  redeem(code: string, uid: string, orderId: string, discount: number): void;
  release(code: string, uid: string, orderId: string, discount: number): void;
};

export async function prepareRedemption(reads: VoucherReads, rawCode: unknown, uid: string, order: VoucherOrder, now: string): Promise<{ code: string; discount: number; snapshot: OrderVoucher } | { error: string }> {
  const code = normalizeCode(rawCode);
  if (!code) return { error: "Kode voucher gak ditemukan atau udah gak aktif." };
  const voucher = await reads.voucher(code);
  const [userUses, hasPriorOrder] = voucher ? await Promise.all([reads.userUses(code, uid), voucher.firstOrderOnly ? reads.hasPriorOrder(uid) : Promise.resolve(false)]) : [0, false];
  const result = evaluateVoucher(voucher, order, { now, userUses, hasPriorOrder });
  if ("error" in result) return result;
  return { code, discount: result.discount, snapshot: voucherSnapshot(voucher!, result.discount) };
}

export function releaseOnStatusChange(order: Pick<Order, "voucher" | "customerId" | "status">, orderId: string, nextStatus: string | undefined, writes: VoucherWrites): Record<string, unknown> {
  if (!order.voucher || !order.customerId || nextStatus === undefined || nextStatus === order.status) return {};
  if (nextStatus === "cancelled") {
    const release = voucherToRelease(order);
    if (!release) return {};
    writes.release(release.code, order.customerId, orderId, release.discount);
    return { "voucher.released": true };
  }
  if (order.status === "cancelled" && order.voucher.released) {
    writes.redeem(order.voucher.code, order.customerId, orderId, order.voucher.discount);
    return { "voucher.released": false };
  }
  return {};
}
