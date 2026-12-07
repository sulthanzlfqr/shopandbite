"use client";

import { useState } from "react";
import { BellRing, Loader2, Megaphone, RotateCcw, X } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { fillTemplate, queueTemplateVars, rejoinDeadlineMs, type QueueNotifyKind } from "@/lib/antri";
import { formatDateTime, waLink } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

const time = (iso: string) => iso.slice(11, 16);

export function AntriNotifyTools({ order }: { order: Order }) {
  const { adminOrderAction, notify, paymentSettings } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const q = order.queue;
  if (!q || order.status === "cancelled") return null;
  const settings = paymentSettings.antri;
  const vars = queueTemplateVars({ customerName: order.customerName, queue: q });

  const record = async (kind: QueueNotifyKind) => {
    try {
      await adminOrderAction(order.id, { action: "queue-notify", kind });
    } catch (err) {
      notify(errorMessage(err, "Gagal mencatat waktu kirim"));
    }
  };

  const decide = async (approve: boolean) => {
    if (!approve && !window.confirm("Tolak permintaan masuk antrian lagi? Antrian tetap hangus.")) return;
    setBusy(approve ? "approve" : "reject");
    try {
      await adminOrderAction(order.id, { action: "rejoin-decision", approve });
      notify(approve ? `${order.id} masuk antrian lagi` : `Permintaan ${order.id} ditolak`);
    } catch (err) {
      notify(errorMessage(err, "Gagal menyimpan keputusan"));
    } finally {
      setBusy(null);
    }
  };

  const req = q.rejoinRequest && q.rejoinRequest.forfeitedAt === q.forfeitedAt ? q.rejoinRequest : null;
  const deadline = rejoinDeadlineMs(q, settings.rejoinMinutes);
  const requestedMs = req ? Date.parse(`${req.requestedAt.slice(0, 16)}:00+07:00`) : null;
  const inTime = deadline !== null && requestedMs !== null && requestedMs <= deadline;

  return (
    <div className="mt-3 space-y-2" data-testid="antri-notify-tools">
      {q.status === "queueing" && (
        <div>
          <a href={waLink(fillTemplate(settings.reminderTemplate, vars), q.whatsapp)} target="_blank" rel="noreferrer" onClick={() => record("reminder")} className="btn-primary btn-sm min-h-11 !bg-green">
            <BellRing className="size-4" /> Kirim pengingat 30 menit
          </a>
          {q.reminderSentAt && <p className="mt-1 text-xs text-ink/60">Pengingat terkirim jam {time(q.reminderSentAt)} (waktu tombol diklik)</p>}
        </div>
      )}
      {q.status === "called" && (
        <div>
          <a href={waLink(fillTemplate(settings.calledTemplate, vars), q.whatsapp)} target="_blank" rel="noreferrer" onClick={() => record("called")} className="btn-primary btn-sm min-h-11 !bg-green">
            <Megaphone className="size-4" /> Kabari giliran dipanggil
          </a>
          {q.calledNotifiedAt && <p className="mt-1 text-xs text-ink/60">Dikabari jam {time(q.calledNotifiedAt)} (waktu tombol diklik)</p>}
        </div>
      )}
      {q.status === "forfeited" && q.forfeitedAt && <p className="text-xs text-ink/60">Hangus {formatDateTime(q.forfeitedAt)}</p>}
      {req && (
        <div data-testid="rejoin-request" data-status={req.status} className="rounded-lg border-2 border-ink bg-yellow p-3 text-sm">
          <p className="font-display font-bold">{req.status === "pending" ? "Customer minta masuk antrian lagi" : req.status === "approved" ? "Udah dimasukin lagi ke antrian" : "Permintaan masuk lagi ditolak"}</p>
          <p className="text-xs">Diminta {formatDateTime(req.requestedAt)} · {inTime ? `masih dalam batas ${settings.rejoinMinutes} menit` : `lewat batas ${settings.rejoinMinutes} menit`}</p>
          {req.status === "pending" && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn-primary btn-sm min-h-11" disabled={!!busy || !inTime} onClick={() => decide(true)}>
                {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Masukin lagi ke antrian
              </button>
              <button type="button" className="btn-ghost btn-sm min-h-11" disabled={!!busy} onClick={() => decide(false)}>
                {busy === "reject" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />} Tolak
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
