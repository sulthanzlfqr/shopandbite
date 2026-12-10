"use client";

import { useEffect, useState } from "react";
import { Ban, Check, Clock, RotateCcw, X } from "lucide-react";
import { DrawnCheck } from "@/components/motion";
import { useLoopPause } from "@/lib/motion";
import { localStore, newlyDone, readSeenSteps, writeSeenSteps } from "@/lib/motion-utils";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDate, formatDateTime, rupiah } from "@/lib/format";
import { orderProgress, type EndKind } from "@/lib/order-progress";
import type { Batch, Order } from "@/lib/types";

const CANCEL_LABEL = { pending: "Pengajuan pembatalan lagi dicek admin", approved: "Pembatalan disetujui admin", rejected: "Pengajuan pembatalan ditolak admin" } as const;

export function CancelRefundStatus({ order, nowIso }: { order: Order; nowIso?: string | null }) {
  const req = order.cancelRequest;
  const refund = order.refund;
  if (orderProgress(order, { nowIso }).end) return null;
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

const END_STYLE: Record<EndKind, { dot: string; box: string; icon: typeof X }> = {
  cancelled: { dot: "bg-ink text-cream", box: "bg-ink/5", icon: Ban },
  rejected: { dot: "bg-red-600 text-white", box: "bg-red-50", icon: X },
  expired: { dot: "bg-ink/60 text-cream", box: "bg-ink/5", icon: Clock },
  forfeited: { dot: "bg-red-600 text-white", box: "bg-red-50", icon: X },
};

export function OrderTimeline({ order, batch, nowIso, proofAnchor, compact, animated }: { order: Order; batch?: Pick<Batch, "shoppingDate">; nowIso?: string | null; proofAnchor?: string; compact?: boolean; animated?: boolean }) {
  const progress = orderProgress(order, { shoppingDate: batch?.shoppingDate, nowIso });
  const { steps, end } = progress;
  const total = steps.length + (end ? 1 : 0);
  const mounted = useMounted();
  const loopRef = useLoopPause<HTMLOListElement>();
  const [seen] = useState(() => (animated ? readSeenSteps(localStore(), order.id) : null));
  const doneKey = steps.filter((s) => s.state === "done").map((s) => s.key).join(",");
  useEffect(() => {
    if (animated) writeSeenSteps(localStore(), order.id, doneKey ? doneKey.split(",") : []);
  }, [animated, order.id, doneKey]);
  const fresh = animated && mounted ? newlyDone(seen, doneKey ? doneKey.split(",") : []) : new Set<string>();
  return (
    <ol ref={loopRef} data-testid="order-timeline" data-current={progress.current ?? ""} data-end={end?.kind ?? ""} className="relative">
      {steps.map((s, i) => (
        <li key={s.key} data-testid="timeline-step" data-step={s.key} data-state={s.state} className={cn("relative flex gap-4", compact ? "pb-4" : "pb-6", i === total - 1 && "!pb-0")}>
          {i < total - 1 && <span className={cn("absolute top-8 left-[15px] h-[calc(100%-2rem)] w-0.5", s.state === "done" ? "bg-ink" : "bg-ink/20", fresh.has(s.key) && "anim-draw-y")} />}
          <span
            className={cn(
              "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 font-display text-xs font-bold",
              s.state === "done" && "border-ink bg-green text-ink",
              s.state === "current" && "border-ink bg-pink-strong text-ink shadow-hard-sm",
              s.state === "current" && animated && "loop loop-pulse",
              s.state === "todo" && "border-ink/25 bg-cream text-ink/40",
            )}
          >
            {s.state === "done" ? fresh.has(s.key) ? <DrawnCheck className="size-4" /> : <Check className="size-4" strokeWidth={3} /> : i + 1}
          </span>
          <div className={cn("min-w-0 pt-1", s.state === "todo" && "text-ink/40")}>
            <p className="font-display font-bold">{s.title}</p>
            {s.state === "current" && <p data-testid="timeline-current" className="text-xs font-semibold text-pink-deep">Sekarang di sini</p>}
            {s.note && <p className={cn("text-sm", s.state === "current" && progress.payment === "proof-rejected" && s.key === "payment" ? "font-medium text-red-700" : "text-ink/65")}>{s.note}</p>}
            {s.action === "proof" && proofAnchor && (
              <a href={`#${proofAnchor}`} className="btn-primary btn-sm mt-2 min-h-11">Kirim bukti bayar</a>
            )}
          </div>
        </li>
      ))}
      {end && (
        <li data-testid="timeline-end" data-kind={end.kind} className="relative flex gap-4">
          <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink", END_STYLE[end.kind].dot)}>
            {(() => {
              const Icon = END_STYLE[end.kind].icon;
              return <Icon className="size-4" strokeWidth={3} />;
            })()}
          </span>
          <div className={cn("min-w-0 flex-1 rounded-lg border-2 border-ink px-3 py-2", END_STYLE[end.kind].box)}>
            <p className="font-display font-bold">{end.title}</p>
            {end.reason && <p className="text-sm text-ink/75">{end.reason}</p>}
            {end.refund && <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold"><RotateCcw className="mt-0.5 size-3.5 shrink-0 text-pink-deep" /> {end.refund}</p>}
          </div>
        </li>
      )}
    </ol>
  );
}
