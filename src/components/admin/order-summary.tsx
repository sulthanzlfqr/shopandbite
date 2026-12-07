import { Rocket, Zap } from "lucide-react";
import { TestBadge } from "@/components/admin/test-order-tools";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui";
import { orderTypeOf } from "@/lib/dadakan";
import { cn, rupiah } from "@/lib/format";
import type { Order } from "@/lib/types";

export function TypeBadge({ order }: { order: Pick<Order, "orderType"> }) {
  const type = orderTypeOf(order);
  if (type === "prioritas") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-ink px-2 py-0.5 text-[11px] font-black tracking-wide whitespace-nowrap text-yellow uppercase shadow-hard-sm">
        <Rocket className="size-3" /> Prioritas
      </span>
    );
  }
  const style = { batch: "bg-paper", dadakan: "bg-yellow", antri: "bg-green/40" }[type];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap", style)}>
      {type === "dadakan" && <Zap className="size-3" />} {{ batch: "Batch", dadakan: "Dadakan", antri: "Jasa antri" }[type]}
    </span>
  );
}

export function OrderSummary({
  order,
  nowIso,
  meta,
  badges,
  className,
}: {
  order: Order;
  nowIso?: string | null;
  meta?: React.ReactNode;
  badges?: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-testid="order-summary" className={cn("min-w-0", className)}>
      <div className="flex items-center justify-between gap-3">
        <p data-testid="order-id" className="min-w-0 truncate font-mono text-[13px] font-bold tracking-tight">{order.id}</p>
        <p className="shrink-0 font-display font-bold tabular-nums">{rupiah(order.total)}</p>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <p data-testid="order-customer" className="min-w-0 truncate text-sm text-ink/75">{order.customerName}</p>
        <span className="shrink-0"><TypeBadge order={order} /></span>
      </div>
      {meta && <div className="mt-1 min-w-0 truncate text-xs text-ink/60">{meta}</div>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <TestBadge order={order} />
        <OrderStatusBadge order={order} nowIso={nowIso} />
        <PaymentStatusBadge value={order.paymentStatus} />
        {badges}
      </div>
    </div>
  );
}
