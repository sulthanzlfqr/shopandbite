import type { CheaperAdjustment, ExtraCharge, ExtraChargeStatus, Order, OrderItem, PriceAdjustment } from "./types";

export const OUTSTANDING_CHARGE: ExtraChargeStatus[] = ["unpaid", "submitted"];

export const CHARGE_STATUS_LABEL: Record<ExtraChargeStatus, string> = {
  unpaid: "Belum dibayar",
  submitted: "Bukti dicek admin",
  paid: "Lunas",
  waived: "Dibebaskan",
};

type Items = Pick<Order, "items">;
type Charges = Partial<Pick<Order, "extraCharges">>;

export function adjustmentOf(item: Pick<OrderItem, "stockOut">): PriceAdjustment | null {
  return item.stockOut?.action === "replace" ? item.stockOut.priceAdjustment ?? null : null;
}

export function cheaperOf(item: Pick<OrderItem, "stockOut">): CheaperAdjustment | null {
  const adj = adjustmentOf(item);
  return adj && adj.type === "cheaper" ? adj : null;
}

export function priceDiffTotal(order: Items) {
  return order.items.reduce((s, i) => {
    const adj = adjustmentOf(i);
    if (!adj) return s;
    return s + (adj.type === "pricier" ? adj.amount : -adj.amount);
  }, 0);
}

export function cheaperRefundTotal(order: Items, status?: "pending" | "refunded") {
  return order.items.reduce((s, i) => {
    const adj = cheaperOf(i);
    if (!adj || adj.resolution !== "refund") return s;
    if (status && adj.status !== status) return s;
    return s + adj.amount;
  }, 0);
}

export function pendingItemRefunds(order: Items) {
  return order.items.filter((i) => (i.stockOut?.action === "refund" && i.stockOut.status === "pending") || cheaperOf(i)?.status === "pending");
}

export function chargesOf(order: Charges): ExtraCharge[] {
  return Array.isArray(order.extraCharges) ? order.extraCharges : [];
}

export function outstandingCharges(order: Charges) {
  return chargesOf(order).filter((c) => OUTSTANDING_CHARGE.includes(c.status));
}

export function chargeTotals(order: Charges) {
  const sum = (status: ExtraChargeStatus[]) => chargesOf(order).filter((c) => status.includes(c.status)).reduce((s, c) => s + c.amount, 0);
  return { billed: sum(["unpaid", "submitted", "paid"]), paid: sum(["paid"]), outstanding: sum(OUTSTANDING_CHARGE), waived: sum(["waived"]), submitted: sum(["submitted"]) };
}

export function stockRefundTotal(order: Items) {
  return order.items.reduce((s, i) => s + (i.stockOut?.action === "refund" ? i.stockOut.amount : 0), 0);
}

export type MoneySummary = {
  total: number;
  diff: number;
  extraBilled: number;
  extraPaid: number;
  extraOutstanding: number;
  extraWaived: number;
  refunds: number;
  hasChanges: boolean;
};

export function moneySummary(order: Items & Charges & Pick<Order, "total">): MoneySummary {
  const charges = chargeTotals(order);
  const refunds = stockRefundTotal(order) + cheaperRefundTotal(order);
  const diff = priceDiffTotal(order);
  return {
    total: order.total,
    diff,
    extraBilled: charges.billed,
    extraPaid: charges.paid,
    extraOutstanding: charges.outstanding,
    extraWaived: charges.waived,
    refunds,
    hasChanges: diff !== 0 || chargesOf(order).length > 0 || refunds > 0,
  };
}

export function completionNeedsConfirm(order: Charges & Pick<Order, "status">, nextStatus: string | undefined) {
  return nextStatus === "completed" && order.status !== "completed" && outstandingCharges(order).length > 0;
}

export const OUTSTANDING_COMPLETE_MESSAGE = "Masih ada tagihan tambahan yang belum lunas. Yakin tandai pesanan selesai?";
