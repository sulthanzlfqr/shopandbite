"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "./firebase/client";
import { firestoreErrorMessage } from "./data/convert";
import { orderFromDoc, type OrderDoc } from "./data/order-doc";
import { useBaseStore } from "./store";
import { OrdersContext } from "./store-context";
import type { Order } from "./types";

export function CustomerOrdersProvider({ children }: { children: React.ReactNode }) {
  const { customer, authReady, notify } = useBaseStore();
  const uid = customer?.id ?? null;
  const key = !authReady ? null : uid ? `customer:${uid}` : "guest";
  const [state, setState] = useState<{ key: string; orders: Order[] } | null>(null);

  useEffect(() => {
    if (!key || key === "guest" || !uid) return;
    const q = query(collection(firestore(), "orders"), where("customerId", "==", uid), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => setState({ key, orders: snap.docs.map((d) => orderFromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as OrderDoc)) }),
      (err) => {
        setState({ key, orders: [] });
        notify(firestoreErrorMessage(err, "Gagal memuat pesanan"));
      },
    );
  }, [key, uid, notify]);

  const value = useMemo(
    () => ({
      orders: state && state.key === key ? state.orders : [],
      ordersReady: key === "guest" || (key !== null && state?.key === key),
    }),
    [state, key],
  );

  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}
