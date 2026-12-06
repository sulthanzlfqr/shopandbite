"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { statsFromDoc } from "@/lib/review-doc";
import type { ReviewStats } from "@/lib/types";

export function useReviewStats() {
  const [stats, setStats] = useState<ReviewStats | null>(null);
  useEffect(() => {
    return onSnapshot(
      doc(firestore(), "stats", "reviews"),
      (snap) => setStats(statsFromDoc(snap.data())),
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
