"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { doc, increment, onSnapshot, setDoc } from "firebase/firestore";
import { apiFetch } from "@/lib/api";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage, tsToLocal } from "@/lib/data/convert";
import { putWithProgress } from "@/lib/image-canvas";
import type { ShoppingItemState, ShoppingRestaurantState, ShoppingState } from "@/lib/types";

type Snapshot = { state: ShoppingState | null; pending: boolean; fromCache: boolean; ready: boolean; error: string | null };

function parseState(batchId: string, raw: Record<string, unknown> | undefined): ShoppingState | null {
  if (!raw) return null;
  const items: Record<string, ShoppingItemState> = {};
  for (const [id, v] of Object.entries((raw.items ?? {}) as Record<string, Partial<ShoppingItemState>>)) {
    items[id] = { bought: typeof v?.bought === "number" ? v.bought : 0, done: v?.done === true, updatedBy: v?.updatedBy };
  }
  const restaurants: Record<string, ShoppingRestaurantState> = {};
  for (const [id, v] of Object.entries((raw.restaurants ?? {}) as Record<string, Partial<ShoppingRestaurantState>>)) {
    restaurants[id] = {
      actualTotal: typeof v?.actualTotal === "number" ? v.actualTotal : null,
      receipt: v?.receipt && typeof v.receipt.key === "string" ? v.receipt : null,
      updatedBy: v?.updatedBy,
      updatedAt: v?.updatedAt,
    };
  }
  return {
    batchId,
    startedAt: raw.startedAt ? tsToLocal(raw.startedAt) : undefined,
    startedBy: typeof raw.startedBy === "string" ? raw.startedBy : undefined,
    finishedAt: raw.finishedAt ? tsToLocal(raw.finishedAt) : undefined,
    finishedBy: typeof raw.finishedBy === "string" ? raw.finishedBy : undefined,
    items,
    restaurants,
  };
}

export function useShoppingState(batchId: string) {
  const [snap, setSnap] = useState<Snapshot & { batchId: string }>({ batchId, state: null, pending: false, fromCache: false, ready: false, error: null });

  useEffect(() => {
    if (!batchId) return;
    return onSnapshot(
      doc(firestore(), "shopping", batchId),
      { includeMetadataChanges: true },
      (s) => {
        const raw = s.exists() ? (s.data({ serverTimestamps: "estimate" }) as Record<string, unknown>) : undefined;
        setSnap({ batchId, state: parseState(batchId, raw), pending: s.metadata.hasPendingWrites, fromCache: s.metadata.fromCache, ready: true, error: null });
      },
      (err) => setSnap((p) => ({ ...p, batchId, ready: true, error: firestoreErrorMessage(err, "Gagal memuat data belanja") })),
    );
  }, [batchId]);

  return snap.batchId === batchId ? snap : { batchId, state: null, pending: false, fromCache: false, ready: false, error: null };
}

function ref(batchId: string) {
  return doc(firestore(), "shopping", batchId);
}

export function changeBought(batchId: string, productId: string, delta: number, by: string) {
  return setDoc(ref(batchId), { batchId, items: { [productId]: { bought: increment(delta), updatedBy: by } } }, { merge: true });
}

export function setItemDone(batchId: string, productId: string, done: boolean, qty: number, by: string) {
  const item: Record<string, unknown> = { done, updatedBy: by };
  if (done) item.bought = qty;
  return setDoc(ref(batchId), { batchId, items: { [productId]: item } }, { merge: true });
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener: (type: "release", cb: () => void) => void };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };

export function useWakeLock(active: boolean) {
  const [held, setHeld] = useState(false);
  const supported = useSyncExternalStore(
    () => () => {},
    () => !!(navigator as WakeLockNavigator).wakeLock,
    () => false,
  );

  useEffect(() => {
    const nav = navigator as WakeLockNavigator;
    if (!active || !nav.wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || sentinel) return;
      try {
        const s = await nav.wakeLock!.request("screen");
        if (cancelled) {
          await s.release();
          return;
        }
        sentinel = s;
        setHeld(true);
        s.addEventListener("release", () => {
          sentinel = null;
          setHeld(false);
        });
      } catch {
        setHeld(false);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release().catch(() => null);
      sentinel = null;
    };
  }, [active]);

  return { supported, held: active && held };
}

const path = (batchId: string) => `/api/admin/shopping/${encodeURIComponent(batchId)}`;

export function startShopping(batchId: string) {
  return apiFetch<{ started: number; unpaid: number; pendingCancel: number }>(path(batchId), "POST", { action: "start" });
}

export function finishShopping(batchId: string) {
  return apiFetch<{ finished: number; status: string }>(path(batchId), "POST", { action: "finish" });
}

export function stockOut(batchId: string, input: { productId: string; orderIds: string[]; stockAction: "replace" | "refund"; replacementId?: string; resolution?: "refund" | "other"; note?: string }) {
  return apiFetch<{ updated: number }>(path(batchId), "POST", { action: "stock-out", ...input });
}

export type AllocationPayload = { orderId: string; qty: number; substitute?: { productId: string; qty: number; resolution?: "refund" | "other"; note?: string } | null };

export function allocateStock(batchId: string, input: { productId: string; bought: number; allocations: AllocationPayload[] }) {
  return apiFetch<{ updated: number }>(path(batchId), "POST", { action: "allocate", ...input });
}

export async function saveActualTotal(batchId: string, restaurantId: string, amount: number | null, receipt?: File | null, onProgress?: (pct: number) => void) {
  let receiptKey: string | null | undefined;
  if (receipt) {
    const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(path(batchId), "POST", {
      action: "receipt-upload",
      restaurantId,
      contentType: receipt.type,
      size: receipt.size,
    });
    await putWithProgress(uploadUrl, receipt, (n) => onProgress?.(Math.round((n / receipt.size) * 100)));
    receiptKey = key;
  } else if (receipt === null) receiptKey = null;
  return apiFetch<{ ok: true; expenseId: string | null }>(path(batchId), "POST", { action: "set-actual", restaurantId, amount, receiptKey });
}

export function receiptPath(batchId: string, restaurantId: string) {
  return `${path(batchId)}?restaurant=${encodeURIComponent(restaurantId)}`;
}

export function markPrinted(orderIds: string[]) {
  return apiFetch<{ marked: number }>("/api/admin/print", "POST", { orderIds });
}
