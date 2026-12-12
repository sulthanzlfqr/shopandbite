import { tsToLocal } from "@/lib/data/convert";
import { orderNotesFromDoc } from "@/lib/restaurant-notes";
import type { Order, OrderAddressSnapshot, OrderItem, ProofCheck } from "@/lib/types";

export type ProofCheckDoc = Omit<ProofCheck, "checkedAt"> & { checkedAt: unknown; proofKey?: string | null };

export function proofCheckFromDoc(d: ProofCheckDoc): ProofCheck & { proofKey?: string | null } {
  return { ...d, reasons: d.reasons ?? [], checkedAt: tsToLocal(d.checkedAt) };
}

export type OrderDoc = Omit<Order, "id" | "createdAt" | "addressId" | "addressLabel" | "address" | "city" | "proof" | "notes" | "restaurantNotes" | "proofCheck" | "proofRejection" | "verifiedAt" | "termsAcceptedAt" | "printedAt"> & {
  termsAcceptedAt?: unknown;
  printedAt?: unknown;
  proofCheck?: ProofCheckDoc | null;
  proofRejection?: { reason: string; at: unknown } | null;
  verifiedAt?: unknown;
  notes?: string | null;
  restaurantNotes?: unknown;
  address: OrderAddressSnapshot | null;
  proof: { key: string; uploadedAt: unknown; contentType: string; uploadedBy?: "customer" | "admin"; source?: string; addedBy?: string } | null;
  createdAt: unknown;
  updatedAt?: unknown;
};

export function addressLine(a: OrderAddressSnapshot) {
  return [a.address, a.district, a.postalCode].filter(Boolean).join(", ");
}

export function cityLine(a: OrderAddressSnapshot) {
  return `${a.city}, ${a.province}`;
}

export function orderFromDoc(id: string, d: OrderDoc): Order {
  const a = d.address;
  return {
    id,
    createdAt: tsToLocal(d.createdAt),
    customerId: d.customerId,
    customerName: d.customerName,
    whatsapp: d.whatsapp,
    delivery: d.delivery,
    addressId: a?.id,
    addressLabel: a?.label,
    address: a ? addressLine(a) : undefined,
    city: a ? cityLine(a) : undefined,
    batchId: d.batchId ?? "",
    ...(d.orderType === "dadakan" || d.orderType === "prioritas" || d.orderType === "antri" ? { orderType: d.orderType } : {}),
    ...(typeof d.requestedDate === "string" ? { requestedDate: d.requestedDate } : {}),
    ...(d.confirmation ? { confirmation: d.confirmation } : {}),
    ...(typeof d.deliverBy === "string" ? { deliverBy: d.deliverBy } : {}),
    ...(typeof d.priorityFee === "number" ? { priorityFee: d.priorityFee } : {}),
    ...(d.hoursUnknown ? { hoursUnknown: true, hoursUnknownRestaurants: Array.isArray(d.hoursUnknownRestaurants) ? d.hoursUnknownRestaurants : [] } : {}),
    ...(d.queue ? { queue: d.queue } : {}),
    ...(typeof d.queueFee === "number" ? { queueFee: d.queueFee } : {}),
    restaurantIds: d.restaurantIds ?? [],
    notes: d.notes ?? undefined,
    ...(orderNotesFromDoc(d.restaurantNotes) ? { restaurantNotes: orderNotesFromDoc(d.restaurantNotes) } : {}),
    items: (d.items ?? []) as OrderItem[],
    boxRestaurantIds: d.boxRestaurantIds ?? [],
    subtotal: d.subtotal,
    jastipTotal: d.jastipTotal,
    ...(typeof d.taxTotal === "number" ? { taxTotal: d.taxTotal } : {}),
    ...(Array.isArray(d.taxes) ? { taxes: d.taxes.filter((t) => t && typeof t.restaurantId === "string" && typeof t.taxAmount === "number") } : {}),
    deliveryFee: d.deliveryFee ?? 0,

    total: d.total,
    paymentMethod: d.paymentMethod,
    status: d.status,
    paymentStatus: d.paymentStatus,
    proofUploaded: d.proofUploaded ?? !!d.proof,
    ...(d.isTest === true ? { isTest: true, testMarkedAt: typeof d.testMarkedAt === "string" ? d.testMarkedAt : null } : {}),
    proof: d.proof
      ? {
          key: d.proof.key,
          contentType: d.proof.contentType,
          uploadedAt: tsToLocal(d.proof.uploadedAt),
          ...(d.proof.uploadedBy ? { uploadedBy: d.proof.uploadedBy } : {}),
          ...(d.proof.source ? { source: d.proof.source } : {}),
          ...(d.proof.addedBy ? { addedBy: d.proof.addedBy } : {}),
        }
      : null,
    courierTracking: d.courierTracking || undefined,
    courierName: d.courierName || undefined,
    trackingUrl: d.trackingUrl || undefined,
    proofUploads: d.proofUploads ?? 0,
    proofState: d.proofState ?? null,
    proofPresigns: d.proofPresigns ?? 0,
    proofCheck: d.proofCheck ? proofCheckFromDoc(d.proofCheck) : null,
    proofRejection: d.proofRejection ? { reason: d.proofRejection.reason, at: tsToLocal(d.proofRejection.at) } : null,
    verifiedBy: d.verifiedBy || undefined,
    verifiedAt: d.verifiedAt ? tsToLocal(d.verifiedAt) : undefined,
    termsAcceptedAt: d.termsAcceptedAt ? tsToLocal(d.termsAcceptedAt) : undefined,
    termsVersion: d.termsVersion || undefined,
    cancelRequest: d.cancelRequest ?? null,
    refund: d.refund ?? null,
    printedAt: d.printedAt ? tsToLocal(d.printedAt) : undefined,
    printedBy: d.printedBy || undefined,
    voucher: d.voucher ?? null,
    voucherDiscount: d.voucherDiscount ?? 0,
    extraCharges: Array.isArray(d.extraCharges) ? d.extraCharges : [],
    ...(typeof d.handoverAt === "string" ? { handoverAt: d.handoverAt } : {}),
    ...(d.completedBy === "customer" || d.completedBy === "system" || d.completedBy === "admin" ? { completedBy: d.completedBy } : {}),
    ...(typeof d.completedAt === "string" ? { completedAt: d.completedAt } : {}),
    ...(d.waNotified && typeof d.waNotified.stage === "string" && typeof d.waNotified.at === "string" ? { waNotified: d.waNotified } : {}),
    ...(Array.isArray(d.stockAsks) && d.stockAsks.length ? { stockAsks: d.stockAsks.filter((a) => a && typeof a.productId === "string" && typeof a.deadline === "string") } : {}),
  };
}
