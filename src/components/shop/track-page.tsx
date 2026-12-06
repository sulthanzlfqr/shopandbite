"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AlertCircle, CreditCard, Loader2, PackageSearch, ShieldCheck, Truck } from "lucide-react";
import { OrderTimeline } from "@/components/account/order-timeline";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { batchLabel } from "@/lib/availability";
import { isDadakan, scheduledDateOf } from "@/lib/dadakan";
import { useNowIso } from "@/lib/use-mounted";
import { formatDateTime, formatDay, paymentMethodLabel, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

type TrackResult = Pick<Order, "id" | "status" | "paymentStatus" | "paymentMethod" | "total" | "createdAt" | "delivery" | "batchId" | "city"> & Partial<Pick<Order, "orderType" | "requestedDate" | "confirmation">> & {
  items: { productId: string; restaurantName: string; name: string; qty: number }[];
};

function toOrder(r: TrackResult): Order {
  return {
    ...r,
    items: r.items.map((i) => ({ ...i, restaurantId: "", price: 0, jastipFee: 0 })),
    customerName: "",
    whatsapp: "",
    restaurantIds: [],
    subtotal: 0,
    jastipTotal: 0,
    deliveryFee: 0,
  };
}

export function TrackPage() {
  const params = useSearchParams();
  const { batches, customer } = useStore();
  const nowIso = useNowIso();
  const [orderId, setOrderId] = useState("");
  const [digits, setDigits] = useState("");
  const [live, setLive] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paramOrder = params.get("order");
  const [lastParam, setLastParam] = useState<string | null>(null);
  if (paramOrder !== lastParam) {
    setLastParam(paramOrder);
    if (paramOrder) setOrderId(paramOrder);
  }

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}$/.test(digits)) {
      setLive(null);
      setError("4 digit terakhir WhatsApp gak cocok sama pesanan ini.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiFetch<TrackResult>("/api/track", "POST", { orderId: orderId.trim(), digits }, false);
      setLive(toOrder(result));
    } catch (err) {
      setLive(null);
      setError(errorMessage(err, "Order ID gak ketemu. Cek lagi formatnya, contoh SNB-14-XXXX."));
    } finally {
      setBusy(false);
    }
  };

  const batch = live ? batches.find((b) => b.id === live.batchId) : undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 pt-10 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Cek pesanan</p>
      <h1 className="display mt-3 text-6xl sm:text-7xl">
        Pesananku <span className="text-pink-deep">di mana?</span>
      </h1>
      {customer ? (
        <p className="mt-4 text-sm text-ink/70">
          Kamu udah masuk. Semua pesananmu ada di <Link href="/account/orders" className="font-semibold underline underline-offset-4">Pesanan Saya</Link>.
        </p>
      ) : (
        <p className="mt-4 text-sm text-ink/70">
          Punya akun? <Link href="/login?next=/account/orders" className="font-semibold underline underline-offset-4">Masuk</Link> biar semua pesanan kelihatan tanpa ngetik Order ID.
        </p>
      )}

      <form onSubmit={lookup} className="mt-8 grid gap-4 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard sm:grid-cols-[1fr_200px_auto] sm:items-end sm:p-6">
        <div>
          <label htmlFor="oid" className="label">Order ID</label>
          <input id="oid" className="input font-display uppercase" value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="SNB-14-XXXX" />
        </div>
        <div>
          <label htmlFor="digits" className="label flex items-center gap-1"><ShieldCheck className="size-3.5" /> 4 digit akhir WA</label>
          <input id="digits" className="input tracking-[0.3em]" inputMode="numeric" maxLength={4} value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, ""))} placeholder="••••" />
        </div>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <PackageSearch className="size-4" />} Cek
        </button>
        <p className="text-xs text-ink/60 sm:col-span-3">
          Verifikasinya pakai 4 digit terakhir nomor WhatsApp yang kamu isi waktu checkout.
        </p>
      </form>

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 p-4 text-sm font-medium text-red-800">
          <AlertCircle className="size-5 shrink-0" /> {error}
        </p>
      )}

      {live && (
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-bold">{live.id}</p>
                <p className="text-sm text-ink/60">{formatDateTime(live.createdAt)} · {isDadakan(live) ? `Order dadakan · belanja ${formatDay(scheduledDateOf(live))}` : batch ? batchLabel(batch) : ""}</p>
              </div>
              <OrderStatusBadge value={live.status} id />
            </div>
            <OrderTimeline order={live} batch={batch} nowIso={nowIso} />
          </div>
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-ink bg-paper p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-display font-bold"><CreditCard className="size-4" /> Pembayaran</p>
                <PaymentStatusBadge value={live.paymentStatus} id />
              </div>
              <p className="mt-2 text-sm text-ink/70">{paymentMethodLabel(live.paymentMethod)}</p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums">{rupiah(live.total)}</p>
              {(live.paymentStatus === "unpaid" || live.paymentStatus === "rejected") && (
                <Link href={`/payment?order=${live.id}`} className="btn-primary btn-sm mt-4 w-full">Ke halaman pembayaran</Link>
              )}
            </div>
            <div className="rounded-xl border-2 border-ink bg-yellow-soft p-5 text-ink">
              <p className="flex items-center gap-2 font-display font-bold"><Truck className="size-4 text-pink-deep" /> {live.delivery === "courier" ? "Dikirim" : "Ambil sendiri"}</p>
              <p className="mt-2 text-sm text-ink/80">{live.delivery === "courier" ? `Ke ${live.city ?? "-"}` : "Titik ambil di Bandung dikonfirmasi admin via WhatsApp."}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
