"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, MessageCircle, Star } from "lucide-react";
import { Modal } from "@/components/modal";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatDateTime, waLink } from "@/lib/format";
import { autoCompleteDaysLeft, canCompleteOrder, COMPLETED_BY_LABEL } from "@/lib/order-complete";
import type { Order } from "@/lib/types";

export function completeChatMessage(orderId: string) {
  return `Halo admin Shop and Bite, ada masalah sama pesanan #${orderId}.`;
}

export function CompleteOrderCard({ order, autoCompleteDays, nowIso, onReview }: { order: Order; autoCompleteDays: number; nowIso: string | null; onReview: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.status === "completed" && order.completedBy && !done) {
    return (
      <p data-testid="completed-by" className="rounded-lg border-2 border-ink bg-green/25 px-3 py-2 text-sm">
        Pesanan diselesaikan {COMPLETED_BY_LABEL[order.completedBy]}{order.completedAt ? ` · ${formatDateTime(order.completedAt)}` : ""}
      </p>
    );
  }
  if (!canCompleteOrder(order) && !done) return null;

  const left = nowIso ? autoCompleteDaysLeft(order, autoCompleteDays, Date.parse(`${nowIso.slice(0, 16)}:00+07:00`)) : autoCompleteDays;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(order.id)}/complete`, "POST");
      setDone(true);
    } catch (err) {
      setError(errorMessage(err, "Gagal menyelesaikan pesanan. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!done && (
        <section data-testid="complete-order" className="rounded-xl border-2 border-ink bg-green/25 p-4">
          <p className="font-display text-lg font-bold">Pesanannya udah sampai?</p>
          <p className="mt-1 text-sm">Tekan tombol di bawah kalau pesanan udah kamu terima dan sesuai. Otomatis selesai dalam {left} hari kalau gak ada kendala.</p>
          <button type="button" className="btn-primary mt-3 min-h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>
            <CheckCircle2 className="size-4" /> Pesanan selesai
          </button>
        </section>
      )}
      <Modal open={open} onClose={() => !busy && setOpen(false)} title={done ? "Makasih udah konfirmasi!" : "Pesanannya udah sampai dan sesuai?"}>
        {done ? (
          <div className="space-y-3 text-sm">
            <p>Pesanan {order.id} udah selesai. Boleh minta ulasan jujurnya biar kami makin baik?</p>
            <button type="button" className="btn-primary min-h-11 w-full" onClick={() => { setOpen(false); onReview(); }}>
              <Star className="size-4" /> Kasih ulasan
            </button>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p>Setelah ditandai selesai, pesanan gak bisa dibuka lagi. Kalau ada yang kurang atau rusak, chat admin dulu ya.</p>
            {error && <p className="font-medium text-red-700">{error}</p>}
            <button type="button" className="btn-primary min-h-11 w-full" onClick={submit} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Ya, selesai
            </button>
            <a href={waLink(completeChatMessage(order.id))} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-2 font-semibold underline underline-offset-4">
              <MessageCircle className="size-4" /> Ada masalah? Chat admin
            </a>
          </div>
        )}
      </Modal>
    </>
  );
}
