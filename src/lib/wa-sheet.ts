"use client";

import { useSyncExternalStore } from "react";
import type { WaTemplateId } from "./wa-templates";

export type WaSheetRequest = { orderIds: string[]; templateId?: WaTemplateId };

let current: WaSheetRequest | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function openWaSheet(request: WaSheetRequest) {
  current = { orderIds: Array.from(new Set(request.orderIds)), templateId: request.templateId };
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
