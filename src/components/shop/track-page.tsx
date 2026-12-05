"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AlertCircle, CreditCard, PackageSearch, ShieldCheck, Truck } from "lucide-react";
import { OrderTimeline } from "@/components/account/order-timeline";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { formatDateTime, paymentMethodLabel, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

export function TrackPage() {
  const params = useSearchParams();
  const { orders, batches, hydrated, customer } = useStore();
  const [orderId, setOrderId] = useState("");
  const [digits, setDigits] = useState("");
  const [resultId, setResultId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paramOrder = params.get("order");
  const [lastParam, setLastParam] = useState<string | null>(null);
  if (paramOrder !== lastParam) {
    setLastParam(paramOrder);
    if (paramOrder) setOrderId(paramOrder);
  }

  const live: Order | undefined = resultId ? orders.find((o) => o.id === resultId) : undefined;

  const lookup = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const found = orders.find((o) => o.id.toLowerCase() === orderId.trim().toLowerCase());
    if (!found) {
      setResultId(null);
      setError("Order ID gak ketemu. Cek lagi formatnya, contoh SNB-14-XXXX.");
      return;
    }
    if (!/^\d{4}$/.test(digits) || !found.whatsapp.endsWith(digits)) {
      setResultId(null);
      setError("4 digit terakhir WhatsApp gak cocok sama pesanan ini.");
      return;
    }
    setResultId(found.id);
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
        <button type="submit" className="btn-primary">
          <PackageSearch className="size-4" /> Cek
        </button>
        <p className="text-xs text-ink/60 sm:col-span-3">
          Di prototype ini verifikasinya cuma nyocokin 4 digit terakhir WA. Coba demo:{" "}
          <button type="button" className="font-semibold underline" onClick={() => { setOrderId("SNB-13-S7PR"); setDigits("0099"); }}>SNB-13-S7PR · 0099</button>
        </p>
      </form>

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 p-4 text-sm font-medium text-red-800">
          <AlertCircle className="size-5 shrink-0" /> {error}
        </p>
      )}

      {hydrated && live && (
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-bold">{live.id}</p>
                <p className="text-sm text-ink/60">{formatDateTime(live.createdAt)} · {batch ? batchLabel(batch) : ""}</p>
              </div>
              <OrderStatusBadge value={live.status} id />
            </div>
            <OrderTimeline order={live} batch={batch} />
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
