import { Check, RotateCcw, X } from "lucide-react";
import { cn, formatDate, formatDateTime, formatDay, rupiah } from "@/lib/format";
import { confirmCopy, dadakanStage, isConfirmable, scheduledDateOf, scheduleText } from "@/lib/dadakan";
import { QUEUE_STATUS_LABEL } from "@/lib/antri";
import type { Batch, Order, QueueStatus } from "@/lib/types";

type StepState = "done" | "current" | "todo" | "error";

const RANK: Record<Order["status"], number> = {
  "pending-confirmation": 0,
  "awaiting-payment": 0,
  processing: 1,
  shopping: 2,
  "ready-to-ship": 3,
  shipping: 3,
  completed: 4,
  cancelled: -1,
};

function rejoinNote(q: NonNullable<Order["queue"]>) {
  const req = q.rejoinRequest && q.rejoinRequest.forfeitedAt === q.forfeitedAt ? q.rejoinRequest : null;
  if (req?.status === "pending") return "Antrian hangus. Permintaan masuk lagi lagi dicek admin.";
  if (req?.status === "rejected") return "Antrian hangus. Permintaan masuk lagi ditolak, gak bisa direfund.";
  return "Antrian hangus dan gak bisa direfund.";
}

function queueSteps(order: Order, nowIso?: string | null) {
  const paid = order.paymentStatus === "paid";
  const proof = ["proof-submitted", "verification"].includes(order.paymentStatus);
  const stage = dadakanStage(order, nowIso);
  const q = order.queue!;
  const order5: QueueStatus[] = ["scheduled", "queueing", "called", "done"];
  const at = q.status === "forfeited" ? -1 : order5.indexOf(q.status);
  const step = (i: number): StepState => (!paid ? "todo" : at > i ? "done" : at === i ? (i === 3 ? "done" : "current") : "todo");
  const steps: { title: string; note?: string; state: StepState }[] = [
    { title: "Pesanan dibuat", state: "done" as StepState },
    { title: "Konfirmasi admin", note: stage === "accepted" ? undefined : "Nunggu konfirmasi admin. Kamu baru bayar setelah dikonfirmasi.", state: (stage === "accepted" ? "done" : stage === "pending" ? "current" : "error") as StepState },
    { title: "Pembayaran", note: proof ? "Bukti udah di-upload, menunggu verifikasi admin." : undefined, state: (paid ? "done" : stage === "accepted" ? "current" : "todo") as StepState },
    { title: QUEUE_STATUS_LABEL.scheduled, note: `${formatDay(q.date)} · datang ${q.arrivalTime}`, state: step(0) },
    { title: QUEUE_STATUS_LABEL.queueing, state: step(1) },
    { title: QUEUE_STATUS_LABEL.called, note: at === 2 ? "Segera datang ya, antrian bisa hangus kalau kamu belum ada." : undefined, state: step(2) },
    q.status === "forfeited" ? { title: QUEUE_STATUS_LABEL.forfeited, note: rejoinNote(q), state: "error" as StepState } : { title: QUEUE_STATUS_LABEL.done, state: step(3) },
  ];
  const rejoined = q.rejoinRequest?.status === "approved" && q.status !== "forfeited";
  if (!rejoined) return steps;
  const at2 = steps.findIndex((s) => s.title === QUEUE_STATUS_LABEL.queueing);
  steps.splice(at2 + 1, 0,
    { title: QUEUE_STATUS_LABEL.forfeited, note: q.rejoinRequest?.forfeitedAt ? `Hangus ${formatDateTime(q.rejoinRequest.forfeitedAt)}` : undefined, state: "done" as StepState },
    { title: "Masuk antrian lagi", note: q.rejoinRequest?.decidedAt ? `Dimasukin lagi ${formatDateTime(q.rejoinRequest.decidedAt)}` : undefined, state: (q.status === "queueing" ? "current" : "done") as StepState },
  );
  return steps;
}

export function timelineSteps(order: Order, batch?: Batch, nowIso?: string | null) {
  if (order.queue) return queueSteps(order, nowIso);
  const paid = order.paymentStatus === "paid";
  const rejected = order.paymentStatus === "rejected";
  const proof = ["proof-submitted", "verification"].includes(order.paymentStatus);
  const r = RANK[order.status];
  const pickup = order.delivery === "pickup";
  const stage = dadakanStage(order, nowIso);
  const waiting = stage === "pending" || stage === "expired";
  const shoppingDate = isConfirmable(order) ? scheduledDateOf(order) : batch?.shoppingDate;
  const copy = confirmCopy(order);

  const steps: { title: string; note?: string; state: StepState }[] = [
    { title: "Pesanan dibuat", state: "done" },
    ...(stage
      ? [
          {
            title: "Konfirmasi admin",
            note: stage === "accepted" ? `${copy.acceptedTitle} · ${scheduleText(order)}` : stage === "expired" ? "Batas waktu konfirmasi udah lewat." : "Nunggu konfirmasi admin. Kamu baru bayar setelah dikonfirmasi.",
            state: (stage === "accepted" ? "done" : stage === "pending" ? "current" : stage === "cancelled" ? "todo" : "error") as StepState,
          },
        ]
      : []),
    {
      title: "Menunggu pembayaran",
      note: rejected ? "Bukti bayar ditolak. Upload ulang bukti bayar di halaman pesanan ya." : proof ? "Bukti udah di-upload, menunggu verifikasi admin." : !paid ? "Bayar, terus upload bukti bayar di halaman pesanan." : undefined,
      state: waiting ? "todo" : rejected ? "error" : paid || r > 0 ? "done" : "current",
    },
    { title: "Pembayaran diverifikasi", state: paid ? "done" : proof ? "current" : "todo" },
    { title: "Pesanan diproses", state: paid && r >= 1 ? (r === 1 ? "current" : "done") : "todo" },
    { title: "Sedang dibelanjakan", note: order.deliverBy ? `Sampai paling lambat ${formatDay(order.deliverBy.slice(0, 10))} ${order.deliverBy.slice(11, 16)}` : shoppingDate ? `Hari belanja ${formatDay(shoppingDate)}` : undefined, state: r >= 2 ? (r === 2 ? "current" : "done") : "todo" },
    {
      title: pickup ? "Siap diambil" : "Siap dikirim",
      note: !pickup && order.status === "shipping" ? `Lagi di jalan${order.courierTracking ? ` · resi ${order.courierTracking}` : ""}` : undefined,
      state: r >= 3 ? (r === 3 ? "current" : "done") : "todo",
    },
    { title: "Pesanan selesai", state: r === 4 ? "done" : "todo" },
  ];
  return steps;
}

const CANCEL_LABEL = { pending: "Pengajuan pembatalan lagi dicek admin", approved: "Pembatalan disetujui admin", rejected: "Pengajuan pembatalan ditolak admin" } as const;

export function CancelRefundStatus({ order }: { order: Order }) {
  const req = order.cancelRequest;
  const refund = order.refund;
  if (!req && !refund) return null;
  return (
    <div className="space-y-3">
      {req && (
        <div className={cn("rounded-xl border-2 border-ink p-4 text-sm", req.status === "pending" ? "bg-yellow" : req.status === "approved" ? "bg-pink-soft" : "bg-paper")}>
          <p className="font-display font-bold">{CANCEL_LABEL[req.status]}</p>
          <p className="mt-1 text-ink/70">Diajukan {formatDateTime(req.requestedAt)} · alasan: {req.reason}</p>
          {req.decidedAt && <p className="mt-1 text-ink/70">Diputuskan {formatDateTime(req.decidedAt)}{req.note ? ` · catatan admin: ${req.note}` : ""}</p>}
        </div>
      )}
      {refund && (
        <div className={cn("flex items-start gap-3 rounded-xl border-2 border-ink p-4 text-sm", refund.status === "refunded" ? "bg-green/25" : "bg-paper")}>
          <RotateCcw className="mt-0.5 size-4 shrink-0 text-pink-deep" />
          <div>
            <p className="font-display font-bold">{refund.status === "refunded" ? "Refund udah ditransfer" : "Refund lagi diproses admin"} · {rupiah(refund.amount)}</p>
            {refund.refundedAt && <p className="mt-0.5 text-ink/70">Tanggal refund {formatDate(refund.refundedAt)}</p>}
            {refund.note && <p className="mt-0.5 text-ink/70">Catatan: {refund.note}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function OrderTimeline({ order, batch, nowIso }: { order: Order; batch?: Batch; nowIso?: string | null }) {
  const stage = dadakanStage(order, nowIso);
  if (order.status === "cancelled" && (stage === "rejected" || stage === "expired")) {
    return (
      <div className="flex items-start gap-3 rounded-xl border-2 border-ink bg-ink/5 p-4 text-sm">
        <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink text-ink">
          <X className="size-4" />
        </span>
        <div>
          <p className="font-display font-bold">{stage === "expired" ? confirmCopy(order).expiredTitle : `${confirmCopy(order).rejectedTitle} admin`}</p>
          {order.confirmation?.note && <p className="mt-0.5 text-ink/70">{stage === "expired" ? order.confirmation.note : `Alasan: ${order.confirmation.note}`}</p>}
        </div>
      </div>
    );
  }
  if (order.status === "cancelled") {
    return (
      <div className="flex items-start gap-3 rounded-xl border-2 border-ink bg-ink/5 p-4 text-sm">
        <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink text-ink">
          <X className="size-4" />
        </span>
        <div>
          <p className="font-display font-bold">Pesanan dibatalkan</p>
          <p className="mt-0.5 text-ink/70">{order.paymentStatus === "refunded" ? "Dana kamu udah dikembalikan." : "Hubungi admin kalau ada pertanyaan."}</p>
        </div>
      </div>
    );
  }
  const steps = timelineSteps(order, batch, nowIso);
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
          {i < steps.length - 1 && <span className={cn("absolute top-8 left-[15px] h-[calc(100%-2rem)] w-0.5", s.state === "done" ? "bg-ink" : "bg-ink/20")} />}
          <span
            className={cn(
              "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 font-display text-xs font-bold",
              s.state === "done" && "border-ink bg-green text-ink",
              s.state === "current" && "border-ink bg-pink-strong text-ink shadow-hard-sm",
              s.state === "error" && "border-ink bg-red-600 text-white",
              s.state === "todo" && "border-ink/25 bg-cream text-ink/40",
            )}
          >
            {s.state === "done" ? <Check className="size-4" strokeWidth={3} /> : s.state === "error" ? <X className="size-4" strokeWidth={3} /> : i + 1}
          </span>
          <div className={cn("pt-1", s.state === "todo" && "text-ink/40")}>
            <p className="font-display font-bold">{s.title}</p>
            {s.state === "current" && <p className="text-xs font-semibold text-pink-deep">Sekarang di sini</p>}
            {s.note && s.state !== "todo" && <p className={cn("text-sm", s.state === "error" ? "font-medium text-red-700" : "text-ink/65")}>{s.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
