import { voucherToRelease } from "./vouchers";
import type { Order, Review } from "./types";

export const TEST_BADGE = "Tes";
export const DELETE_MANY_WORD = "HAPUS";
export const AUDIT_COLLECTION = "adminAudit";
export const BULK_MAX = 100;

type TestFlag = { isTest?: boolean | null };

export function isTestOrder(order: TestFlag | null | undefined) {
  return order?.isTest === true;
}

export function realOrders<T extends TestFlag>(orders: T[]) {
  return orders.filter((o) => !isTestOrder(o));
}

export function visibleOrders<T extends TestFlag>(orders: T[], hideTest: boolean) {
  return hideTest ? realOrders(orders) : orders;
}

export function countsTowardQuota(order: Pick<Order, "status"> & TestFlag) {
  return order.status !== "cancelled" && !isTestOrder(order);
}

export function deleteConfirmWord(ids: string[]) {
  return ids.length === 1 ? ids[0] : DELETE_MANY_WORD;
}

export function deleteConfirmOk(ids: string[], typed: unknown) {
  if (!ids.length || typeof typed !== "string") return false;
  return typed.trim() === deleteConfirmWord(ids);
}

type MarkOrder = Pick<Order, "status" | "voucher" | "customerId" | "batchId"> & TestFlag;

export type TestMarkPlan = {
  patch: Record<string, unknown>;
  voucher: { kind: "release" | "redeem"; code: string; discount: number; uid: string } | null;
  batchDelta: -1 | 0 | 1;
  hideReview: boolean;
};

export function testMarkPlan(order: MarkOrder, next: unknown, now: string): TestMarkPlan | { error: string; status: number } {
  if (typeof next !== "boolean") return { error: "Pilihan order tes gak valid.", status: 400 };
  if (isTestOrder(order) === next) return { error: next ? "Order ini udah ditandai sebagai order tes." : "Order ini bukan order tes.", status: 409 };
  const active = order.status !== "cancelled";
  const batchDelta: -1 | 0 | 1 = active && order.batchId ? (next ? -1 : 1) : 0;
  if (next) {
    const release = active && order.customerId ? voucherToRelease(order) : null;
    return {
      patch: { isTest: true, testMarkedAt: now, ...(release ? { "voucher.released": true } : {}) },
      voucher: release && order.customerId ? { kind: "release", ...release, uid: order.customerId } : null,
      batchDelta,
      hideReview: true,
    };
  }
  const redeem = active && order.customerId && order.voucher?.released ? order.voucher : null;
  return {
    patch: { isTest: false, testMarkedAt: null, ...(redeem ? { "voucher.released": false } : {}) },
    voucher: redeem && order.customerId ? { kind: "redeem", code: redeem.code, discount: redeem.discount, uid: order.customerId } : null,
    batchDelta,
    hideReview: false,
  };
}

type DeleteOrder = Pick<Order, "id" | "status" | "voucher" | "customerId" | "batchId" | "proof"> & Partial<Pick<Order, "extraCharges">> & TestFlag;
type ReviewMeta = { photoKey?: unknown; publicPhotoKey?: unknown } | null | undefined;

export type DeletePlan = {
  voucher: { code: string; uid: string; release: { discount: number } | null } | null;
  batchDelta: -1 | 0;
  reviewStatsDelta: -1 | 0;
  privatePrefixes: string[];
  privateKeys: string[];
  publicKeys: string[];
};

export function proofPrefix(orderId: string) {
  return `proofs/${orderId}/`;
}

export function orderDeletePlan(order: DeleteOrder, review?: Pick<Review, "status" | "rating"> | null, meta?: ReviewMeta): DeletePlan {
  const prefix = proofPrefix(order.id);
  const release = voucherToRelease(order);
  const voucher = order.voucher && order.customerId ? { code: order.voucher.code, uid: order.customerId, release: release ? { discount: release.discount } : null } : null;
  const proofKeys = [order.proof?.key, ...(order.extraCharges ?? []).map((c) => c.proof?.key)].filter((k): k is string => typeof k === "string" && !!k && !k.startsWith(prefix));
  const reviewPhoto = typeof meta?.photoKey === "string" && meta.photoKey ? [meta.photoKey] : [];
  return {
    voucher,
    batchDelta: countsTowardQuota(order) && order.batchId ? -1 : 0,
    reviewStatsDelta: review?.status === "published" ? -1 : 0,
    privatePrefixes: [prefix],
    privateKeys: [...proofKeys, ...reviewPhoto],
    publicKeys: typeof meta?.publicPhotoKey === "string" && meta.publicPhotoKey ? [meta.publicPhotoKey] : [],
  };
}

export function reviewIdFor(orderId: string) {
  return `order_${orderId}`;
}
