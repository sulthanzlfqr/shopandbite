import { tsToLocal } from "@/lib/data/convert";
import type { Order, OrderAddressSnapshot, OrderItem } from "@/lib/types";

export type OrderDoc = Omit<Order, "id" | "createdAt" | "addressId" | "addressLabel" | "address" | "city" | "proof" | "notes"> & {
  notes?: string | null;
  address: OrderAddressSnapshot | null;
  proof: { key: string; uploadedAt: unknown; contentType: string } | null;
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
    batchId: d.batchId,
    restaurantIds: d.restaurantIds ?? [],
    notes: d.notes ?? undefined,
    items: (d.items ?? []) as OrderItem[],
    boxRestaurantIds: d.boxRestaurantIds ?? [],
    subtotal: d.subtotal,
    jastipTotal: d.jastipTotal,
    deliveryFee: d.deliveryFee,
    total: d.total,
    paymentMethod: d.paymentMethod,
    status: d.status,
    paymentStatus: d.paymentStatus,
    proofUploaded: d.proofUploaded ?? !!d.proof,
    proof: d.proof ? { key: d.proof.key, contentType: d.proof.contentType, uploadedAt: tsToLocal(d.proof.uploadedAt) } : null,
    courierTracking: d.courierTracking || undefined,
  };
}
