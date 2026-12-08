"use client";

import { useSyncExternalStore } from "react";
import { WA_QUEUE_KEY, type BulkChoice } from "./owner-actions";
import type { WaTemplateId } from "./wa-templates";

export type StockAskRequest = { productId: string; shortQty: number };

export type WaSheetRequest = { orderIds: string[]; templateId?: WaTemplateId; choice?: BulkChoice; followUp?: boolean; stockAsk?: StockAskRequest; resume?: boolean };

let current: WaSheetRequest | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function openWaSheet(request: WaSheetRequest) {
  current = { ...request, orderIds: Array.from(new Set(request.orderIds)) };
  emit();
}

export function closeWaSheet() {
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWaSheet() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

const queueListeners = new Set<() => void>();

export function notifyQueueChange() {
  for (const l of queueListeners) l();
}

function subscribeQueue(listener: () => void) {
  queueListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    queueListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readQueueRaw() {
  try {
    return window.localStorage.getItem(WA_QUEUE_KEY);
  } catch {
    return null;
  }
}

export function useSavedQueueRaw() {
  return useSyncExternalStore(subscribeQueue, readQueueRaw, () => null);
}

export function queueStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
