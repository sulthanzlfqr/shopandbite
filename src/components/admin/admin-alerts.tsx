"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { Bell, BellOff } from "lucide-react";
import { ADMIN_TITLE, adminTitle, alertMessage, diffAlerts, needsActionCount, readSoundPref, snapshotOrders, writeSoundPref, type AlertSnapshot } from "@/lib/admin-alerts";
import { apiFetch } from "@/lib/api";
import { dadakanExpired } from "@/lib/dadakan";
import { autoCompleteDue } from "@/lib/order-complete";
import { useStore } from "@/lib/store";
import { useNowIso } from "@/lib/use-mounted";

const SOUND_EVENT = "shopandbite-admin-sound";

let memorySound: boolean | null = null;

function soundSnapshot() {
  return memorySound ?? readSoundPref(storage());
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function subscribeSound(callback: () => void) {
  const onStorage = () => {
    memorySound = null;
    callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SOUND_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SOUND_EVENT, callback);
  };
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1320, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.onended = () => void ctx.close().catch(() => {});
    osc.start(t);
    osc.stop(t + 0.32);
  } catch {}
}

export function useAdminAlerts(pathname: string) {
  const { orders, ordersReady, notify, paymentSettings, paymentSettingsReady } = useStore();
  const soundOn = useSyncExternalStore(subscribeSound, soundSnapshot, () => true);
  const baseline = useRef<AlertSnapshot | null>(null);
  const soundRef = useRef(soundOn);
  const titled = useRef(false);
  const nowIso = useNowIso();
  const count = needsActionCount(orders, nowIso, { notify: true });
  const expiredKey = nowIso ? orders.filter((o) => dadakanExpired(o, nowIso)).map((o) => o.id).sort().join(",") : "";
  const sweptKey = useRef("");

  useEffect(() => {
    if (!expiredKey || sweptKey.current === expiredKey) return;
    sweptKey.current = expiredKey;
    apiFetch("/api/admin/dadakan/expire", "POST").catch(() => {
      sweptKey.current = "";
    });
  }, [expiredKey]);

  const nowMs = nowIso ? Date.parse(`${nowIso.slice(0, 16)}:00+07:00`) : 0;
  const dueKey = paymentSettingsReady && nowMs ? orders.filter((o) => autoCompleteDue(o, paymentSettings.autoCompleteDays, nowMs)).map((o) => o.id).sort().join(",") : "";
  const completeSwept = useRef<string | null>(null);

  useEffect(() => {
    if (!ordersReady || !paymentSettingsReady || completeSwept.current === dueKey) return;
    if (completeSwept.current !== null && !dueKey) return;
    completeSwept.current = dueKey;
    apiFetch("/api/admin/orders/auto-complete", "POST").catch(() => {
      completeSwept.current = null;
    });
  }, [dueKey, ordersReady, paymentSettingsReady]);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    if (!ordersReady) return;
    const prev = baseline.current;
    baseline.current = snapshotOrders(orders);
    if (!prev) return;
    const message = alertMessage(diffAlerts(prev, orders));
    if (!message) return;
    notify(message);
    if (soundRef.current) beep();
  }, [orders, ordersReady, notify]);

  useEffect(() => {
    const apply = () => {
      if (count > 0) {
        document.title = adminTitle(count);
        titled.current = true;
      } else if (titled.current) {
        document.title = ADMIN_TITLE;
        titled.current = false;
      }
    };
    apply();
    const timer = setTimeout(apply, 50);
    return () => clearTimeout(timer);
  }, [count, pathname]);

  const toggleSound = useCallback(() => {
    memorySound = !soundOn;
    writeSoundPref(storage(), !soundOn);
    window.dispatchEvent(new Event(SOUND_EVENT));
  }, [soundOn]);

  return { count, soundOn, toggleSound };
}

export function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const Icon = on ? Bell : BellOff;
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-cream/60 hover:text-cream">
      <Icon className="size-4" /> {on ? "Bunyi notif: nyala" : "Bunyi notif: mati"}
    </button>
  );
}
