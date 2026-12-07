import { canonicalAntriStatus, JASTIP_ONLY_STATUSES, orderStatusLabel, type StatusOrder } from "../order-status";
import type { OrderStatus } from "../types";

export type AntriStatusPlan =
  | { action: "update"; from: OrderStatus; to: OrderStatus; label: string }
  | { action: "review"; from: OrderStatus; reason: string; label: string }
  | null;

export function planAntriStatusFix(order: StatusOrder): AntriStatusPlan {
  if (order.orderType !== "antri" || !order.queue) return null;
  const label = orderStatusLabel(order);
  const terminal = order.queue.status === "done" || order.queue.status === "forfeited";
  if (order.status === "completed" && !terminal) return { action: "review", from: order.status, reason: "Status order Selesai tapi antrian belum Selesai/Hangus. Cek manual lalu ubah status antrian di menu Antri.", label };
  if (order.status === "cancelled" && order.queue.status !== "scheduled") return { action: "review", from: order.status, reason: "Order dibatalkan padahal antrian udah jalan. Cek manual.", label };
  const to = canonicalAntriStatus(order);
  if (to === order.status) return null;
  if (!JASTIP_ONLY_STATUSES.includes(order.status) && order.status !== "processing" && order.status !== "completed" && order.status !== "awaiting-payment") return null;
  return { action: "update", from: order.status, to, label };
}
