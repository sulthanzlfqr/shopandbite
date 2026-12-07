"use client";

import { useSyncExternalStore } from "react";
import { toLocalIso } from "./data/convert";

const noopSubscribe = () => () => {};

export function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

const MINUTE = 60_000;

function subscribeMinute(callback: () => void) {
  const id = setInterval(callback, 15_000);
  return () => clearInterval(id);
}

const minuteNow = () => Math.floor(Date.now() / MINUTE) * MINUTE;

export function useNowIso() {
  const ms = useSyncExternalStore(subscribeMinute, minuteNow, () => 0);
  return ms ? toLocalIso(new Date(ms)) : null;
}

export function useNowMs() {
  return useSyncExternalStore(subscribeMinute, minuteNow, () => 0);
}
