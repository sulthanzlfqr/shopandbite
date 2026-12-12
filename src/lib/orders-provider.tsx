"use client";

import { useEffect, useMemo, useState } from "react";
import { firestoreErrorMessage } from "./data/convert";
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
    let off: (() => void) | undefined;
    let cancelled = false;
    const fail = (err: unknown) => {
      setState({ key, orders: [] });
      notify(firestoreErrorMessage(err, "Gagal memuat pesanan"));
    };
    import("./data/customer-orders")
      .then(({ watchCustomerOrders }) => {
        if (!cancelled) off = watchCustomerOrders(uid, (orders) => setState({ key, orders }), fail);
      })
      .catch((err) => {
        if (!cancelled) fail(err);
      });
    return () => {
      cancelled = true;
      off?.();
    };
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
