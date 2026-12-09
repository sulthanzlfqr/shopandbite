import "server-only";

import { randomInt } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { parsePaymentSettings } from "@/lib/payment-settings";
import type { PaymentStatus, Restaurant } from "@/lib/types";


export { parseCreateOrder, type CreateOrderInput } from "@/lib/order-input";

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

export async function loadPaymentSettings(db: Firestore) {
  const snap = await db.collection("settings").doc("public").get();
  return parsePaymentSettings(snap.data());
}

export async function loadReplacePricing(db: Firestore, restaurantId: string) {
  const [settings, snap] = await Promise.all([loadPaymentSettings(db), restaurantId ? db.collection("restaurants").doc(restaurantId).get() : Promise.resolve(null)]);
  const data = snap?.exists ? (snap.data() as Pick<Restaurant, "feeGroups" | "feeRule" | "bundleFee">) : null;
  return { restaurant: data ? { feeGroups: data.feeGroups, feeRule: data.feeRule, bundleFee: data.bundleFee } : null, drinkFee: settings.pricing.drinkFee };
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
