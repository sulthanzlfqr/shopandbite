"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage, tsToLocal } from "@/lib/data/convert";
import { isLegacyInvite } from "@/lib/invite-admin";
import { reviewFromDoc } from "@/lib/review-doc";
import type { Review, ReviewInvite, ReviewNameStyle, Voucher } from "@/lib/types";

function useCollectionState<T>(name: string, enabled: boolean, map: (id: string, d: Record<string, unknown>) => T) {
  const [state, setState] = useState<{ list: T[] | null; error: string | null }>({ list: null, error: null });
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      collection(firestore(), name),
      (snap) => setState({ list: snap.docs.map((d) => map(d.id, d.data())), error: null }),
      (err) => setState({ list: [], error: firestoreErrorMessage(err, "Gagal memuat data. Muat ulang halaman ya.") }),
    );
  }, [name, enabled, map]);
  return enabled ? state : { list: null, error: null };
}

function useCollection<T>(name: string, enabled: boolean, map: (id: string, d: Record<string, unknown>) => T) {
  return useCollectionState(name, enabled, map).list;
}

const toVoucher = (id: string, d: Record<string, unknown>): Voucher => ({
  code: id,
  type: d.type === "amount" || d.type === "free-fee" ? d.type : "percent",
  value: Number(d.value ?? 0),
  maxDiscount: typeof d.maxDiscount === "number" ? d.maxDiscount : null,
  minSubtotal: Number(d.minSubtotal ?? 0),
  startsAt: String(d.startsAt ?? ""),
  endsAt: String(d.endsAt ?? ""),
  quota: typeof d.quota === "number" ? d.quota : null,
  perUserLimit: Number(d.perUserLimit ?? 1),
  firstOrderOnly: d.firstOrderOnly === true,
  restaurantIds: Array.isArray(d.restaurantIds) ? (d.restaurantIds as string[]) : [],
  batchIds: Array.isArray(d.batchIds) ? (d.batchIds as string[]) : [],
  active: d.active === true,
  usedCount: Number(d.usedCount ?? 0),
  totalDiscount: Number(d.totalDiscount ?? 0),
});

export type ReviewMeta = { id: string; uid: string; orderId: string | null; inviteId: string | null; nameStyle: ReviewNameStyle; fullName: string; hasPrivatePhoto: boolean };

const toMeta = (id: string, d: Record<string, unknown>): ReviewMeta => ({
  id,
  uid: String(d.uid ?? ""),
  orderId: typeof d.orderId === "string" ? d.orderId : null,
  inviteId: typeof d.inviteId === "string" ? d.inviteId : null,
  nameStyle: (d.nameStyle as ReviewNameStyle) ?? "full",
  fullName: String(d.fullName ?? ""),
  hasPrivatePhoto: typeof d.photoKey === "string",
});

const toInvite = (id: string, d: Record<string, unknown>): ReviewInvite => {
  const exp = d.expiresAt as { toMillis?: () => number } | undefined;
  const ms = typeof exp?.toMillis === "function" ? exp.toMillis() : 0;
  const status = d.status === "used" || d.status === "revoked" ? d.status : ms <= Date.now() ? "expired" : "active";
  return { id, label: String(d.label ?? ""), status, createdAt: tsToLocal(d.createdAt), expiresAt: tsToLocal(d.expiresAt), usedAt: d.usedAt ? tsToLocal(d.usedAt) : undefined, legacy: isLegacyInvite(d) };
};

export const useAdminVouchers = (enabled: boolean) => useCollection("vouchers", enabled, toVoucher);
export const useAdminReviews = (enabled: boolean) => useCollection<Review>("reviews", enabled, reviewFromDoc);
export const useAdminReviewMeta = (enabled: boolean) => useCollection("reviewMeta", enabled, toMeta);
export const useAdminInvites = (enabled: boolean) => useCollectionState("reviewInvites", enabled, toInvite);
