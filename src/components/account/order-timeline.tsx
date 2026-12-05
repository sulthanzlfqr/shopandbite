import { Check, X } from "lucide-react";
import { cn, formatDay } from "@/lib/format";
import type { Batch, Order } from "@/lib/types";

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

export function timelineSteps(order: Order, batch?: Batch) {
  const paid = order.paymentStatus === "paid";
  const rejected = order.paymentStatus === "rejected";
  const proof = ["proof-submitted", "verification"].includes(order.paymentStatus);
  const r = RANK[order.status];
  const pickup = order.delivery === "pickup";

  const steps: { title: string; note?: string; state: StepState }[] = [
    { title: "Pesanan dibuat", state: "done" },
    {
      title: "Menunggu pembayaran",
      note: rejected ? "Bukti bayar ditolak. Kirim ulang lewat WhatsApp ya." : proof ? "Bukti udah dikirim, lagi dicek admin." : !paid ? "Bayar dan kirim bukti lewat WhatsApp." : undefined,
      state: rejected ? "error" : paid || r > 0 ? "done" : "current",
    },
    { title: "Pembayaran diverifikasi", state: paid ? "done" : proof ? "current" : "todo" },
    { title: "Pesanan diproses", state: paid && r >= 1 ? (r === 1 ? "current" : "done") : "todo" },
    { title: "Sedang dibelanjakan", note: batch ? `Hari belanja ${formatDay(batch.shoppingDate)}` : undefined, state: r >= 2 ? (r === 2 ? "current" : "done") : "todo" },
    {
      title: pickup ? "Siap diambil" : "Siap dikirim",
      note: !pickup && order.status === "shipping" ? `Lagi di jalan${order.courierTracking ? ` · resi ${order.courierTracking}` : ""}` : undefined,
      state: r >= 3 ? (r === 3 ? "current" : "done") : "todo",
    },
    { title: "Pesanan selesai", state: r === 4 ? "done" : "todo" },
  ];
  return steps;
}

export function OrderTimeline({ order, batch }: { order: Order; batch?: Batch }) {
  if (order.status === "cancelled") {
    return (
      <div className="flex items-start gap-3 rounded-xl border-2 border-ink bg-ink/5 p-4 text-sm">
        <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink text-ink">
          <X className="size-4" />
        </span>
        <div>
          <p className="font-display font-bold">Pesanan dibatalkan</p>
          <p className="mt-0.5 text-ink/70">{order.paymentStatus === "refunded" ? "Dana kamu udah dikembalikan." : "Hubungi admin kalau ada pertanyaan."} {order.notes}</p>
        </div>
      </div>
    );
  }
  const steps = timelineSteps(order, batch);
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
