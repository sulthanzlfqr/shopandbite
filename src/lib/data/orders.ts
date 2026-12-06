"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, Timestamp, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { orderFromDoc, type OrderDoc } from "@/lib/data/order-doc";
import type { Order } from "@/lib/types";

export const ADMIN_ORDER_WINDOW_DAYS = 60;

export function useAdminOrders(enabled: boolean, notify: (message: string) => void) {
  const [state, setState] = useState<{ orders: Order[]; ready: boolean }>({ orders: [], ready: false });

  useEffect(() => {
    if (!enabled) return;
    const since = Timestamp.fromMillis(Date.now() - ADMIN_ORDER_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const q = query(collection(firestore(), "orders"), where("createdAt", ">=", since), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => setState({ orders: snap.docs.map((d) => orderFromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as OrderDoc)), ready: true }),
      (err) => {
        setState({ orders: [], ready: true });
        notify(firestoreErrorMessage(err, "Gagal memuat pesanan"));
      },
    );
  }, [enabled, notify]);

  return enabled ? state : { orders: [], ready: false };
}
