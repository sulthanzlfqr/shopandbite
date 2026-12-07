"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firestore } from "../firebase/client";
import { INTERNAL_COLLECTION } from "../proof/state";
import { WA_LOG_DOC, type WaLog } from "../wa-templates";

export function useWaLogs(orderId: string | null | undefined) {
  const [state, setState] = useState<{ id: string; logs: WaLog[] }>({ id: "", logs: [] });
  useEffect(() => {
    if (!orderId) return;
    return onSnapshot(
      doc(firestore(), "orders", orderId, INTERNAL_COLLECTION, WA_LOG_DOC),
      (snap) => {
        const logs = snap.data()?.logs;
        setState({ id: orderId, logs: Array.isArray(logs) ? (logs as WaLog[]) : [] });
      },
      () => setState({ id: orderId, logs: [] }),
    );
  }, [orderId]);
  return state.id === orderId ? state.logs : [];
}
