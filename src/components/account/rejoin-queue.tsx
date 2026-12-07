"use client";

import { useState, useSyncExternalStore } from "react";
import { Loader2, MessageCircle, RotateCcw } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/api";
import { rejoinSecondsLeft } from "@/lib/antri";
import type { Order } from "@/lib/types";
import { useWaLink } from "@/lib/use-wa";

const subscribeSecond = (cb: () => void) => {
  const t = window.setInterval(cb, 1000);
  return () => window.clearInterval(t);
};
const secondNow = () => Math.floor(Date.now() / 1000);

export function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function RejoinQueue({ order, minutes }: { order: Order; minutes: number }) {
  const nowSec = useSyncExternalStore(subscribeSecond, secondNow, () => 0);
  const waHref = useWaLink();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = order.queue;
  if (!q || q.status !== "forfeited") return null;
  const req = q.rejoinRequest && q.rejoinRequest.forfeitedAt === q.forfeitedAt ? q.rejoinRequest : null;
  if (req) {
    return (
      <p data-testid="rejoin-status" data-status={req.status} className="mt-2 rounded-md bg-yellow px-3 py-2 text-sm font-semibold">
        {req.status === "pending" ? "Permintaan masuk antrian lagi udah dikirim. Tunggu kabar admin ya." : req.status === "rejected" ? "Maaf, antrian gak bisa dimasukin lagi. Antrian tetap hangus." : "Kamu udah dimasukin lagi ke antrian."}
        {req.status === "pending" && (
          <a href={waHref("c-rejoin", order)} target="_blank" rel="noreferrer" data-testid="rejoin-wa" className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-ink bg-green px-3 font-bold">
            <MessageCircle className="size-4" /> Kabari admin via WhatsApp
          </a>
        )}
      </p>
    );
  }
  const left = nowSec ? rejoinSecondsLeft(order, minutes, nowSec * 1000) : 0;
  if (left <= 0) return null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(order.id)}/rejoin`, "POST");
    } catch (err) {
      setError(errorMessage(err, "Gagal mengirim permintaan. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="rejoin-queue" className="mt-3 rounded-lg border-2 border-ink bg-yellow p-3 text-sm">
      <p className="font-semibold">Udah hampir sampai? Kamu bisa minta masuk antrian lagi, tergantung kondisi di resto.</p>
      <button type="button" className="btn-primary btn-sm mt-2 min-h-11" onClick={submit} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Aku udah mau sampai, masukin lagi
      </button>
      <p className="mt-1 text-xs font-semibold tabular-nums">Sisa waktu {formatCountdown(left)}</p>
      {error && <p className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}
