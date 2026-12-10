"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, onSnapshot, query, Timestamp, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { orderFromDoc, type OrderDoc } from "@/lib/data/order-doc";
import type { Order } from "@/lib/types";
import { mergeOrders } from "./order-merge";

export { mergeOrders };

export const ADMIN_ORDER_WINDOW_DAYS = 60;
export const FINISHED_STATUSES = ["completed", "cancelled"] as const;

const DAY = 24 * 60 * 60 * 1000;

function toOrder(id: string, data: unknown) {
  return orderFromDoc(id, data as OrderDoc);
}

export function useAdminOrders(enabled: boolean, notify: (message: string) => void) {
  const [active, setActive] = useState<Map<string, Order> | null>(null);
  const [history, setHistory] = useState<Map<string, Order>>(() => new Map());
  const [historyState, setHistoryState] = useState<"idle" | "loading" | "ready">("idle");
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  useEffect(() => {
    if (!enabled) return;
    const db = firestore();
    const q = query(collection(db, "orders"), where("status", "not-in", [...FINISHED_STATUSES]));
    return onSnapshot(
      q,
      (snap) => {
        const removed = snap.docChanges().filter((c) => c.type === "removed").map((c) => c.doc.id);
        setActive(new Map(snap.docs.map((d) => [d.id, toOrder(d.id, d.data({ serverTimestamps: "estimate" }))])));
        for (const id of removed) {
          getDoc(doc(db, "orders", id))
            .then((s) => {
              setHistory((h) => {
                const next = new Map(h);
                if (s.exists()) next.set(id, toOrder(id, s.data({ serverTimestamps: "estimate" })));
                else next.delete(id);
                return next;
              });
            })
            .catch(() => null);
        }
      },
      (err) => {
        setActive((a) => a ?? new Map());
        notifyRef.current(firestoreErrorMessage(err, "Gagal memuat pesanan"));
      },
    );
  }, [enabled]);

  const historyRef = useRef<"idle" | "loading" | "ready">("idle");
  const loadHistory = useCallback(() => {
    if (!enabled || historyRef.current !== "idle") return;
    historyRef.current = "loading";
    setHistoryState("loading");
    const since = Timestamp.fromMillis(Date.now() - ADMIN_ORDER_WINDOW_DAYS * DAY);
    const q = query(collection(firestore(), "orders"), where("status", "in", [...FINISHED_STATUSES]), where("createdAt", ">=", since));
    getDocs(q)
      .then((snap) => {
        setHistory((h) => {
          const next = new Map(h);
          for (const d of snap.docs) if (!next.has(d.id)) next.set(d.id, toOrder(d.id, d.data({ serverTimestamps: "estimate" })));
          return next;
        });
        historyRef.current = "ready";
        setHistoryState("ready");
      })
      .catch((err) => {
        historyRef.current = "idle";
        setHistoryState("idle");
        notifyRef.current(firestoreErrorMessage(err, "Gagal memuat riwayat pesanan"));
      });
  }, [enabled]);

  const historyMapRef = useRef(history);
  useEffect(() => {
    historyMapRef.current = history;
  }, [history]);
  const refreshHistory = useCallback(async (id: string) => {
    if (!historyMapRef.current.has(id)) return;
    const s = await getDoc(doc(firestore(), "orders", id));
    setHistory((h) => {
      const next = new Map(h);
      if (s.exists()) next.set(id, toOrder(id, s.data({ serverTimestamps: "estimate" })));
      else next.delete(id);
      return next;
    });
  }, []);

  const orders = useMemo(() => mergeOrders(active ?? new Map(), history), [active, history]);
  if (!enabled) return { orders: [] as Order[], ready: false, historyReady: false, loadHistory, refreshHistory };
  return { orders, ready: active !== null, historyReady: historyState === "ready", loadHistory, refreshHistory };
}
