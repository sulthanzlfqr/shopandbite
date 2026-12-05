"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { orderFromDoc, type OrderDoc } from "@/lib/data/order-doc";
import type { Order } from "@/lib/types";

export function useOrders(uid: string | null, admin: boolean, authReady: boolean, notify: (message: string) => void) {
  const key = !authReady ? null : admin ? "admin" : uid ? `customer:${uid}` : "guest";
  const [state, setState] = useState<{ key: string; orders: Order[] } | null>(null);

  useEffect(() => {
    if (!key || key === "guest") return;
    const col = collection(firestore(), "orders");
    const q = key === "admin" ? query(col, orderBy("createdAt", "desc")) : query(col, where("customerId", "==", uid), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => setState({ key, orders: snap.docs.map((d) => orderFromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as OrderDoc)) }),
      (err) => {
        setState({ key, orders: [] });
        notify(firestoreErrorMessage(err, "Gagal memuat pesanan"));
      },
    );
  }, [key, uid, notify]);

  return {
    orders: state && state.key === key ? state.orders : [],
    ordersReady: key === "guest" || (key !== null && state?.key === key),
  };
}
