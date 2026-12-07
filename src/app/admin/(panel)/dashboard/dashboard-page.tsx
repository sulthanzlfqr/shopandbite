"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Hourglass, PackageCheck, ReceiptText, Wallet } from "lucide-react";
import { PageHeader, StatCard } from "@/components/admin/admin-shell";
import { BatchStatusBadge, OrderStatusBadge, PaymentStatusBadge } from "@/components/ui";
import { batchLabel, openBatches } from "@/lib/availability";
import { cn, compactRupiah, formatDateTime, formatDay, ORDER_STATUS_LABEL, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { realOrders } from "@/lib/test-orders";
import type { Order, OrderStatus } from "@/lib/types";

const DAY = 86_400_000;

function weekStart(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
}

function isoWeek(start: number) {
  const thursday = new Date(start + 3 * DAY);
  const firstThursday = Date.UTC(thursday.getUTCFullYear(), 0, 4);
  const firstStart = firstThursday - ((new Date(firstThursday).getUTCDay() + 6) % 7) * DAY;
  return Math.round((start - firstStart) / (7 * DAY)) + 1;
}

function weeklyRevenue(orders: Order[], paid: Order[]) {
  const latest = orders.reduce<string | null>((m, o) => (!m || o.createdAt > m ? o.createdAt : m), null);
  if (!latest) return [{ label: "Now", value: 0 }];
  const current = weekStart(latest);
  return Array.from({ length: 9 }, (_, i) => {
    const start = current - (8 - i) * 7 * DAY;
    const value = paid.filter((o) => weekStart(o.createdAt) === start).reduce((s, o) => s + o.total, 0);
    return { label: i === 8 ? "Now" : `W${isoWeek(start)}`, value };
  });
}

const statusColor: Record<OrderStatus, string> = {
  "pending-confirmation": "#d9c7a6",
  "awaiting-payment": "#FFE08A",
  processing: "#f7a184",
  shopping: "#F28AB8",
  "ready-to-ship": "#b5852a",
  shipping: "#3D2E36",
  completed: "#047857",
  cancelled: "#9a948d",
};

export default function DashboardPage() {
  const { orders: allOrders, batches } = useStore();
  const orders = realOrders(allOrders);
  const live = orders.filter((o) => o.status !== "cancelled");
  const paid = orders.filter((o) => o.paymentStatus === "paid");
  const pendingPay = live.filter((o) => ["unpaid", "proof-submitted", "verification", "rejected"].includes(o.paymentStatus));
  const inProgress = live.filter((o) => ["processing", "shopping", "ready-to-ship", "shipping"].includes(o.status));
  const completed = orders.filter((o) => o.status === "completed");
  const revenue = paid.reduce((s, o) => s + o.jastipTotal, 0);
  const gmv = paid.reduce((s, o) => s + o.total, 0);

  const weeks = weeklyRevenue(orders, paid);
  const max = Math.max(1, ...weeks.map((w) => w.value));

  const statusCounts = (Object.keys(ORDER_STATUS_LABEL) as OrderStatus[])
    .map((s) => ({ s, n: orders.filter((o) => o.orderType !== "antri" && o.status === s).length }))
    .filter((x) => x.n > 0);

  const antriCount = orders.filter((o) => o.orderType === "antri").length;
  const active = openBatches(batches)[0];
  const activeOrders = active ? orders.filter((o) => o.batchId === active.id && o.status !== "cancelled") : [];
  const activePaid = activeOrders.filter((o) => o.paymentStatus === "paid");
  const topItems = active
    ? Object.values(
        activeOrders.flatMap((o) => o.items).reduce<Record<string, { name: string; qty: number }>>((acc, i) => {
          acc[i.productId] = { name: i.name, qty: (acc[i.productId]?.qty ?? 0) + i.qty };
          return acc;
        }, {}),
      )
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 4)
    : [];
  const recent = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);

  return (
    <>
      <PageHeader
        kicker="Overview"
        title="Halo, Owner 👋"
        actions={
          <Link href="/admin/orders" className="btn-primary btn-sm min-h-11">
            Kelola orders <ArrowRight className="size-4" />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5 [&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
        <StatCard label="Total orders" value={String(orders.length)} hint={`${live.length} aktif`} icon={ReceiptText} />
        <StatCard label="Pending payments" value={String(pendingPay.length)} hint="perlu dicek / ditagih" tone="yellow" icon={Hourglass} />
        <StatCard label="Being processed" value={String(inProgress.length)} hint="processing → shipping" icon={PackageCheck} />
        <StatCard label="Completed" value={String(completed.length)} hint="sudah diterima" icon={CheckCircle2} />
        <StatCard label="Revenue" value={compactRupiah(revenue)} hint={`biaya jasa · GMV ${compactRupiah(gmv)}`} tone="pink" icon={Wallet} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <section className="panel p-5 xl:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase">Revenue overview</h2>
            <p className="text-xs text-ink/60">Gross order value (paid) per minggu</p>
          </div>
          <div className="mt-6 flex h-56 items-end gap-2 sm:gap-3">
            {weeks.map((w, i) => {
              const last = i === weeks.length - 1;
              return (
                <div key={w.label} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                  <span className={cn("text-[10px] font-semibold tabular-nums transition sm:text-xs", last ? "text-pink-deep" : "text-ink/50 opacity-0 group-hover:opacity-100")}>
                    {compactRupiah(w.value)}
                  </span>
                  <div
                    className={cn("w-full rounded-t-md border-2 border-ink transition-all", last ? "bg-pink-deep" : "bg-yellow group-hover:bg-ink")}
                    style={{ height: `${Math.max(4, (w.value / max) * 100)}%` }}
                  />
                  <span className="text-[10px] font-bold text-ink/60 sm:text-xs">{w.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel p-5">
          <h2 className="font-display text-lg font-bold uppercase">Order status</h2>
          <div className="mt-5 flex h-4 overflow-hidden rounded-full border-2 border-ink">
            {statusCounts.map(({ s, n }) => (
              <div key={s} style={{ width: `${(n / orders.length) * 100}%`, background: statusColor[s] }} title={`${ORDER_STATUS_LABEL[s]}: ${n}`} />
            ))}
          </div>
          <ul className="mt-5 space-y-2.5">
            {statusCounts.map(({ s, n }) => (
              <li key={s} className="flex items-center gap-3 text-sm">
                <span className="size-3 rounded-sm border border-ink" style={{ background: statusColor[s] }} />
                <span className="flex-1">{ORDER_STATUS_LABEL[s]}</span>
                <span className="font-display font-bold tabular-nums">{n}</span>
                <span className="w-10 text-right text-xs text-ink/50">{Math.round((n / orders.length) * 100)}%</span>
              </li>
            ))}
            {antriCount > 0 && (
              <li className="flex items-center gap-3 border-t border-ink/15 pt-2.5 text-sm">
                <span className="size-3 rounded-sm border border-ink bg-green/40" />
                <span className="flex-1">Jasa antri (status di menu Antri)</span>
                <span className="font-display font-bold tabular-nums">{antriCount}</span>
                <span className="w-10 text-right text-xs text-ink/50">{Math.round((antriCount / orders.length) * 100)}%</span>
              </li>
            )}
          </ul>
        </section>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <section className="panel overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between border-b-2 border-ink px-5 py-4">
            <h2 className="font-display text-lg font-bold uppercase">Recent orders</h2>
            <Link href="/admin/orders" className="text-sm font-semibold underline underline-offset-4">Semua</Link>
          </div>
          <ul className="divide-y divide-ink/15">
            {recent.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders?open=${o.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition hover:bg-cream">
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold">{o.id}</p>
                    <p className="truncate text-xs text-ink/60">{o.customerName} · {formatDateTime(o.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <OrderStatusBadge order={o} />
                    <PaymentStatusBadge value={o.paymentStatus} />
                  </div>
                  <p className="w-28 text-right font-display font-bold tabular-nums">{rupiah(o.total)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border-2 border-ink bg-ink p-5 text-cream">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase">Active batch</h2>
            {active && <BatchStatusBadge value={active.status} />}
          </div>
          {active ? (
            <>
              <p className="mt-3 font-display text-2xl font-bold">{batchLabel(active)}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-cream/10 p-3">
                  <p className="flex items-center gap-1 text-[11px] text-cream/60 uppercase"><Clock className="size-3" /> Deadline</p>
                  <p className="font-semibold">{formatDay(active.deadline)}</p>
                </div>
                <div className="rounded-lg bg-cream/10 p-3">
                  <p className="text-[11px] text-cream/60 uppercase">Belanja</p>
                  <p className="font-semibold">{formatDay(active.shoppingDate)}</p>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex justify-between text-xs">
                  <span>{activeOrders.length} / {active.capacity} slot terisi</span>
                  <span className="text-yellow">{activePaid.length} paid</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-cream/15">
                  <div className="h-full bg-pink-deep" style={{ width: `${Math.min(100, (activeOrders.length / active.capacity) * 100)}%` }} />
                </div>
              </div>
              <p className="kicker mt-6 text-[10px] text-yellow">Top items</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {topItems.map((t) => (
                  <li key={t.name} className="flex justify-between gap-2"><span className="truncate">{t.name}</span><span className="font-bold">×{t.qty}</span></li>
                ))}
              </ul>
              <Link href="/admin/shopping-list" className="btn-primary btn-sm mt-6 min-h-11 w-full">Lihat shopping list</Link>
            </>
          ) : (
            <p className="mt-3 text-sm text-cream/70">Tidak ada batch open. <Link href="/admin/batches" className="underline">Buat batch</Link></p>
          )}
        </section>
      </div>
    </>
  );
}
