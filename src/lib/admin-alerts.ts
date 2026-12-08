import { needsDadakanConfirmation } from "./dadakan";
import { hasPendingCancel } from "./order-rules";
import { needsNotify } from "./owner-actions";
import { AWAITING_VERIFICATION } from "./proof/rules";
import type { Order } from "./types";

type AlertOrder = Pick<Order, "id" | "status" | "paymentStatus"> & Partial<Pick<Order, "cancelRequest" | "proof" | "orderType" | "confirmation" | "createdAt" | "delivery" | "isTest">>;

export const ADMIN_TITLE = "Admin · Shop and Bite";
export const SOUND_KEY = "shopandbite-admin-sound-v1";

export function awaitingProof(order: AlertOrder) {
  return order.status !== "cancelled" && AWAITING_VERIFICATION.includes(order.paymentStatus);
}

export function needsAction(order: AlertOrder, nowIso?: string | null) {
  return awaitingProof(order) || hasPendingCancel(order) || needsDadakanConfirmation(order, nowIso);
}

export function unnotified(order: AlertOrder, nowIso?: string | null) {
  if (!order.createdAt || !order.delivery || order.isTest) return false;
  return !!needsNotify(order as Order, nowIso);
}

export function needsActionCount(orders: AlertOrder[], nowIso?: string | null, options?: { notify?: boolean }) {
  return orders.filter((o) => needsAction(o, nowIso) || (options?.notify === true && unnotified(o, nowIso))).length;
}

export function adminTitle(count: number) {
  return count > 0 ? `(${count}) ${ADMIN_TITLE}` : ADMIN_TITLE;
}

export type AlertSnapshot = Map<string, string | null>;

export function snapshotOrders(orders: AlertOrder[]): AlertSnapshot {
  return new Map(orders.map((o) => [o.id, o.proof?.key ?? null]));
}

export function diffAlerts<T extends AlertOrder>(prev: AlertSnapshot, orders: T[]) {
  const newOrders: T[] = [];
  const newProofs: T[] = [];
  for (const o of orders) {
    const key = o.proof?.key ?? null;
    if (!prev.has(o.id)) {
      newOrders.push(o);
      if (key) newProofs.push(o);
    } else if (key && prev.get(o.id) !== key) {
      newProofs.push(o);
    }
  }
  return { newOrders, newProofs };
}

export function alertMessage(alerts: { newOrders: AlertOrder[]; newProofs: AlertOrder[] }) {
  const { newOrders, newProofs } = alerts;
  if (newOrders.length === 0 && newProofs.length === 0) return null;
  const parts: string[] = [];
  if (newOrders.length === 1) parts.push(`Order baru #${newOrders[0].id}`);
  else if (newOrders.length > 1) parts.push(`${newOrders.length} order baru`);
  if (newProofs.length === 1) parts.push(`Bukti bayar masuk #${newProofs[0].id}`);
  else if (newProofs.length > 1) parts.push(`${newProofs.length} bukti bayar masuk`);
  return parts.join(" · ");
}

export function readSoundPref(storage: Pick<Storage, "getItem"> | null | undefined) {
  try {
    return storage?.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeSoundPref(storage: Pick<Storage, "setItem"> | null | undefined, on: boolean) {
  try {
    storage?.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {}
}
