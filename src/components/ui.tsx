import { Minus, Plus } from "lucide-react";
import { RollingNumber } from "@/components/motion";
import { AVAILABILITY_LABEL } from "@/lib/availability";
import { cn, PAYMENT_STATUS_ID, paymentMethodLabel } from "@/lib/format";
import { CUSTOM_PLACE_BADGE } from "@/lib/antri";
import { instagramUrl } from "@/lib/config";
import type { StatusTone } from "@/lib/order-status";
import { orderProgress, type ProgressOrder } from "@/lib/order-progress";
import type { Availability, BatchStatus, PaymentMethod, PaymentStatus } from "@/lib/types";

const availabilityTone: Record<Availability, string> = {
  available: "bg-pink text-ink",
  limited: "bg-yellow text-ink",
  next: "bg-paper text-ink border-dashed",
  "sold-out": "bg-ink/10 text-ink/50 line-through decoration-2",
};

export function AvailabilityBadge({ value, className }: { value: Availability; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border-2 border-ink px-2 py-0.5 font-display text-[10px] font-bold tracking-wider whitespace-nowrap uppercase",
        availabilityTone[value],
        className,
      )}
    >
      {value === "available" && <span className="size-1.5 rounded-full bg-pink-deep" />}
      {AVAILABILITY_LABEL[value]}
    </span>
  );
}

const orderTone: Record<StatusTone, string> = {
  neutral: "bg-paper text-ink",
  waiting: "bg-yellow/40 text-ink",
  active: "bg-pink-deep/15 text-pink-dark",
  attention: "bg-yellow text-ink",
  done: "bg-green text-ink",
  off: "bg-ink/10 text-ink/50",
  error: "bg-red-100 text-ink",
};

const paymentTone: Record<PaymentStatus, string> = {
  unpaid: "bg-paper text-ink",
  "proof-submitted": "bg-yellow/40 text-ink",
  verification: "bg-yellow text-ink",
  paid: "bg-green text-ink",
  rejected: "bg-red-600 text-white",
  refunded: "bg-ink/10 text-ink/60",
};

const pill =
  "inline-flex items-center rounded-full border-[1.5px] border-ink/80 px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap";

export function orderBadge(order: ProgressOrder, nowIso?: string | null) {
  return orderProgress(order, { nowIso }).badge;
}

export function OrderStatusBadge({ order, nowIso, className }: { order: ProgressOrder; id?: boolean; nowIso?: string | null; className?: string }) {
  const badge = orderBadge(order, nowIso);
  return <span data-testid="order-status" className={cn(pill, orderTone[badge.tone], className)}>{badge.label}</span>;
}

export function PaymentStatusBadge({ value, className }: { value: PaymentStatus; id?: boolean; className?: string }) {
  return <span data-testid="payment-status" className={cn(pill, paymentTone[value], className)}>{PAYMENT_STATUS_ID[value]}</span>;
}

export function PaymentMethodBadge({ value, label }: { value?: PaymentMethod; label?: string }) {
  return <span className={cn(pill, "border-dashed bg-paper text-ink")}>{label ?? paymentMethodLabel(value)}</span>;
}

const batchTone: Record<BatchStatus, string> = {
  open: "bg-pink-strong text-ink",
  closed: "bg-paper text-ink",
  completed: "bg-pink text-ink",
};

export function BatchStatusBadge({ value }: { value: BatchStatus }) {
  return <span className={cn(pill, "uppercase tracking-wider", batchTone[value])}>{value}</span>;
}

export function Sticker({
  children,
  className,
  tone = "yellow",
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "yellow" | "pink" | "ink" | "cream";
}) {
  const tones = {
    yellow: "bg-yellow text-ink",
    pink: "bg-pink text-ink",
    ink: "bg-pink text-ink",
    cream: "bg-paper text-ink",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border-2 border-ink px-3 py-1.5 font-display text-xs font-bold tracking-wider uppercase shadow-hard-sm",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SectionHeading({
  kicker,
  title,
  action,
  className,
}: {
  kicker?: string;
  title: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div>
        {kicker && <p className="kicker mb-3 text-pink-deep">{kicker}</p>}
        <h2 className="display text-4xl sm:text-5xl lg:text-6xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function QtyStepper({
  value,
  onChange,
  max = 20,
  size = "md",
}: {
  value: number;
  onChange: (v: number) => void;
  max?: number;
  size?: "sm" | "md";
}) {
  const box = size === "sm" ? "size-9" : "size-12";
  return (
    <div className="inline-flex items-stretch overflow-hidden rounded-md border-2 border-ink bg-paper">
      <button
        type="button"
        aria-label="Kurangi jumlah"
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={value <= 1}
        className={cn(box, "grid place-items-center transition hover:bg-cream disabled:opacity-30")}
      >
        <Minus className="size-4" />
      </button>
      <span
        aria-live="polite"
        className={cn(
          "grid min-w-10 place-items-center border-x-2 border-ink font-display font-bold",
          size === "sm" ? "text-sm" : "text-lg",
        )}
      >
        <RollingNumber value={value} />
      </span>
      <button
        type="button"
        aria-label="Tambah jumlah"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className={cn(box, "grid place-items-center transition hover:bg-cream disabled:opacity-30")}
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel grid-pink flex flex-col items-center gap-3 px-6 py-14 text-center">
      <p className="display text-3xl">{title}</p>
      {body && <p className="max-w-sm text-sm text-ink/70">{body}</p>}
      {action}
    </div>
  );
}

export function SummaryRow({
  label,
  value,
  strong,
  muted,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", strong ? "text-lg" : "text-sm", muted && "text-ink/60")}>
      <span className={strong ? "font-display font-bold uppercase" : ""}>{label}</span>
      <span className={cn("tabular-nums", strong ? "font-display text-2xl font-bold" : "font-semibold")}>{value}</span>
    </div>
  );
}

export function CustomPlaceBadge({ queue }: { queue?: { customPlace?: { instagram: string | null } | null } | null }) {
  if (!queue?.customPlace) return null;
  return (
    <span data-testid="custom-place-badge" className="inline-flex items-center rounded-full border-2 border-dashed border-ink bg-paper px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
      {CUSTOM_PLACE_BADGE}
    </span>
  );
}

export function CustomPlaceInstagram({ queue, className }: { queue?: { customPlace?: { instagram: string | null } | null } | null; className?: string }) {
  const ig = queue?.customPlace?.instagram;
  if (!ig) return null;
  return (
    <a href={instagramUrl(ig)} target="_blank" rel="noreferrer" className={cn("inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4", className)}>
      @{ig}
    </a>
  );
}
