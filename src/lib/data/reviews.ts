"use client";

import { useEffect, useState } from "react";
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { tsToLocal } from "@/lib/data/convert";
import type { Review, ReviewStats } from "@/lib/types";

export function reviewFromDoc(id: string, d: Record<string, unknown>): Review {
  const reply = d.reply as { text?: string; at?: string } | null | undefined;
  return {
    id,
    source: d.source === "invite" ? "invite" : "order",
    displayName: String(d.displayName ?? "Pelanggan"),
    rating: Number(d.rating ?? 0),
    text: String(d.text ?? ""),
    favoriteRestaurantId: typeof d.favoriteRestaurantId === "string" ? d.favoriteRestaurantId : undefined,
    favoriteRestaurantName: typeof d.favoriteRestaurantName === "string" ? d.favoriteRestaurantName : undefined,
    photoUrl: typeof d.photoUrl === "string" ? d.photoUrl : undefined,
    hasPhoto: d.hasPhoto === true,
    status: d.status === "published" || d.status === "hidden" ? d.status : "pending",
    hiddenReason: (d.hiddenReason as Review["hiddenReason"]) ?? undefined,
    reply: reply?.text ? { text: reply.text, at: String(reply.at ?? "") } : null,
    createdAt: tsToLocal(d.createdAt),
    publishedAt: d.publishedAt ? tsToLocal(d.publishedAt) : undefined,
  };
}

export function usePublishedReviews(max = 200) {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  useEffect(() => {
    const q = query(collection(firestore(), "reviews"), where("status", "==", "published"), orderBy("publishedAt", "desc"), limit(max));
    return onSnapshot(
      q,
      (snap) => setReviews(snap.docs.map((d) => reviewFromDoc(d.id, d.data()))),
      () => setReviews([]),
    );
  }, [max]);
  return reviews;
}

export function useReviewStats() {
  const [stats, setStats] = useState<ReviewStats | null>(null);
  useEffect(() => {
    return onSnapshot(
      doc(firestore(), "stats", "reviews"),
      (snap) => {
        const d = snap.data();
        setStats({ count: Number(d?.count ?? 0), sum: Number(d?.sum ?? 0), byRating: (d?.byRating as Record<string, number>) ?? {} });
      },
      () => setStats({ count: 0, sum: 0, byRating: {} }),
    );
  }, []);
  return stats;
}

export function useOrderReviewed(orderId: string, enabled: boolean) {
  const [state, setState] = useState<{ id: string; reviewed: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    getDoc(doc(firestore(), "reviewMeta", `order_${orderId}`))
      .then((snap) => alive && setState({ id: orderId, reviewed: snap.exists() }))
      .catch(() => alive && setState({ id: orderId, reviewed: false }));
    return () => {
      alive = false;
    };
  }, [orderId, enabled]);
  return {
    loading: enabled && state?.id !== orderId,
    reviewed: state?.id === orderId && state.reviewed,
    markReviewed: () => setState({ id: orderId, reviewed: true }),
  };
}
