"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ExternalLink, ImageIcon, Loader2, MessageCircle, Search, Store, Truck } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { FoodImage } from "@/components/food-image";
import { errorMessage } from "@/lib/api";
import { EmptyState, OrderStatusBadge, PaymentMethodBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, paymentMethodLabel, rupiah, waLink } from "@/lib/format";
import { formatFee } from "@/lib/fees";
import { useStore } from "@/lib/store";
import type { Order, OrderProof, OrderStatus, PaymentStatus, PaymentType } from "@/lib/types";

function ProofImage({ orderId, proof }: { orderId: string; proof: OrderProof }) {
  const { getProofUrl } = useStore();
  const [state, setState] = useState<{ url?: string; error?: string }>({});

  useEffect(() => {
    let alive = true;
    getProofUrl(orderId)
      .then((url) => alive && setState({ url }))
      .catch((err) => alive && setState({ error: errorMessage(err, "Gagal memuat bukti bayar") }));
    return () => {
      alive = false;
    };
  }, [orderId, getProofUrl]);

  if (!state.url) {
    return (
      <div className="mt-2 grid aspect-[4/3] place-items-center rounded-md border-2 border-dashed border-ink bg-cream stripe-bg text-center text-sm">
        {state.error ? <p className="px-4 font-semibold text-red-700">{state.error}</p> : <Loader2 className="size-6 animate-spin" />}
      </div>
    );
  }

  return (
    <div className="mt-2">
      <a href={state.url} target="_blank" rel="noreferrer" className="block">
        <FoodImage src={state.url} alt={`Bukti bayar ${orderId}`} label="" className="aspect-[4/3] w-full rounded-md border-2 border-ink bg-cream" />
      </a>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-ink/60">
        Diupload {formatDateTime(proof.uploadedAt)}
        <a href={state.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-4">
          <ExternalLink className="size-3" /> Buka ukuran penuh
        </a>
      </p>
    </div>
  );
}

const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABEL) as OrderStatus[];
const PAYMENT_STATUSES = Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[];

export function OrdersManager() {
  const params = useSearchParams();
  const { orders, batches, updateOrder, notify } = useStore();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [payment, setPayment] = useState<PaymentStatus | "all">("all");
  const [batchId, setBatchId] = useState("all");
  const [method, setMethod] = useState<PaymentType | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const paramOpen = params.get("open");

  const [lastParam, setLastParam] = useState<string | null>(null);
  if (paramOpen !== lastParam) {
    setLastParam(paramOpen);
    if (paramOpen) setOpenId(paramOpen);
  }

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((o) => status === "all" || o.status === status)
      .filter((o) => payment === "all" || o.paymentStatus === payment)
      .filter((o) => batchId === "all" || o.batchId === batchId)
      .filter((o) => method === "all" || o.paymentMethod?.type === method)
      .filter((o) => !s || `${o.id} ${o.customerName} ${o.whatsapp} ${o.city ?? ""}`.toLowerCase().includes(s));
  }, [orders, q, status, payment, batchId, method]);

  const selected = orders.find((o) => o.id === openId) ?? null;
  const needsAction = orders.filter((o) => ["proof-submitted", "verification"].includes(o.paymentStatus) && o.status !== "cancelled").length;

  return (
    <>
      <PageHeader kicker="Order management" title="Orders" />

      {needsAction > 0 && (
        <button
          type="button"
          onClick={() => { setPayment("proof-submitted"); setStatus("all"); }}
          className="mb-5 flex w-full items-center justify-between gap-3 rounded-lg border-2 border-ink bg-yellow px-4 py-3 text-left text-sm font-semibold"
        >
          <span>{needsAction} pesanan menunggu verifikasi bukti bayar</span>
          <ChevronRight className="size-4" />
        </button>
      )}

      <div className="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div className="relative sm:col-span-2 xl:col-span-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink/50" />
          <input className="input pl-10" placeholder="Cari order ID, nama, WA, kota" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari order" />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | "all")} aria-label="Filter status order">
          <option value="all">Semua status order</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
        </select>
        <select className="input" value={payment} onChange={(e) => setPayment(e.target.value as PaymentStatus | "all")} aria-label="Filter status pembayaran">
          <option value="all">Semua status bayar</option>
          {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
        </select>
        <select className="input" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Filter batch">
          <option value="all">Semua batch</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)}</option>)}
        </select>
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentType | "all")} aria-label="Filter metode bayar">
          <option value="all">Semua metode bayar</option>
          <option value="qris">QRIS</option>
          <option value="ewallet">E-Wallet</option>
          <option value="bank">Transfer Bank</option>
        </select>
      </div>

      <p className="mb-3 text-sm text-ink/60">{filtered.length} dari {orders.length} order</p>

      {filtered.length === 0 ? (
        <EmptyState title="Tidak ada order" body="Coba ubah filter atau kata kunci." />
      ) : (
        <>
          <div className="panel hidden overflow-hidden md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-ink bg-cream text-[11px] tracking-wider uppercase">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="hidden px-4 py-3 lg:table-cell">Batch</th>
                  <th className="px-4 py-3">Order status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15">
                {filtered.map((o) => (
                  <tr key={o.id} onClick={() => setOpenId(o.id)} className="cursor-pointer transition hover:bg-cream">
                    <td className="px-4 py-3">
                      <p className="font-display font-bold">{o.id}</p>
                      <p className="text-xs text-ink/50">{formatDateTime(o.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{o.customerName}</p>
                      <p className="flex items-center gap-1 text-xs text-ink/50">
                        {o.delivery === "courier" ? <Truck className="size-3" /> : <Store className="size-3" />}
                        {o.delivery === "courier" ? o.city : "Pickup"}
                      </p>
                    </td>
                    <td className="hidden px-4 py-3 text-xs lg:table-cell">#{batches.find((b) => b.id === o.batchId)?.number ?? "-"}</td>
                    <td className="px-4 py-3"><OrderStatusBadge value={o.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <PaymentStatusBadge value={o.paymentStatus} />
                        <span className="text-[11px] text-ink/55">{paymentMethodLabel(o.paymentMethod)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-display font-bold tabular-nums">{rupiah(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 md:hidden">
            {filtered.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => setOpenId(o.id)} className="panel w-full p-4 text-left active:bg-cream">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-display font-bold">{o.id}</p>
                      <p className="text-xs text-ink/60">{o.customerName} · {o.delivery === "courier" ? o.city : "Pickup"}</p>
                    </div>
                    <p className="font-display font-bold tabular-nums">{rupiah(o.total)}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <OrderStatusBadge value={o.status} />
                    <PaymentStatusBadge value={o.paymentStatus} />
                    <PaymentMethodBadge value={o.paymentMethod} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <OrderDrawer
        key={selected?.id ?? "none"}
        order={selected}
        onClose={() => setOpenId(null)}
        onUpdate={(patch) => {
          if (!selected) return;
          updateOrder(selected.id, patch);
          notify(`${selected.id} diperbarui`);
        }}
        batchName={selected ? (batches.find((b) => b.id === selected.batchId) ? batchLabel(batches.find((b) => b.id === selected.batchId)!) : "") : ""}
      />
    </>
  );
}

function OrderDrawer({
  order,
  onClose,
  onUpdate,
  batchName,
}: {
  order: Order | null;
  onClose: () => void;
  onUpdate: (patch: Partial<Order>) => void;
  batchName: string;
}) {
  const [tracking, setTracking] = useState(order?.courierTracking ?? "");

  if (!order) return null;

  const customerMsg = `Halo kak ${order.customerName}, update pesanan Shop and Bite ${order.id}: status ${ORDER_STATUS_LABEL[order.status]}, pembayaran ${PAYMENT_STATUS_LABEL[order.paymentStatus]}. Terima kasih!`;

  return (
    <Modal open={!!order} onClose={onClose} title={order.id} side>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <OrderStatusBadge value={order.status} />
          <PaymentStatusBadge value={order.paymentStatus} />
          <PaymentMethodBadge value={order.paymentMethod} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="os">Order status</label>
            <select id="os" className="input" value={order.status} onChange={(e) => onUpdate({ status: e.target.value as OrderStatus })}>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ps">Payment status</label>
            <select id="ps" className="input" value={order.paymentStatus} onChange={(e) => onUpdate({ paymentStatus: e.target.value as PaymentStatus })}>
              {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
            </select>
          </div>
        </div>

        {["proof-submitted", "verification"].includes(order.paymentStatus) && (
          <div className="flex flex-wrap gap-2 rounded-lg border-2 border-ink bg-yellow/40 p-3">
            <p className="w-full text-sm font-semibold">Quick action pembayaran</p>
            <button type="button" className="btn-primary btn-sm min-h-10 !bg-green-deep" onClick={() => onUpdate({ paymentStatus: "paid", status: order.status === "awaiting-payment" || order.status === "pending-confirmation" ? "processing" : order.status })}>
              Verifikasi · Paid
            </button>
            <button type="button" className="btn-ghost btn-sm min-h-10" onClick={() => onUpdate({ paymentStatus: "rejected" })}>
              Tolak bukti
            </button>
          </div>
        )}

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Customer</p>
          <p className="mt-1 font-display text-lg font-bold">{order.customerName}</p>
          <p className="text-sm">+{order.whatsapp}</p>
          <p className="mt-2 text-sm text-ink/70">
            {order.delivery === "courier" ? `Courier · ${order.addressLabel ? `${order.addressLabel} · ` : ""}${order.address ?? ""}, ${order.city ?? ""}` : "Pickup di Bandung"}
          </p>
          <p className="mt-1 text-xs text-ink/50">{formatDateTime(order.createdAt)} · {batchName}</p>
          <a href={waLink(customerMsg, order.whatsapp)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm mt-3 min-h-10">
            <MessageCircle className="size-4" /> Chat customer
          </a>
        </section>

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Ordered products</p>
          <ul className="mt-2 divide-y divide-ink/10 text-sm">
            {order.items.map((i) => (
              <li key={i.productId} className="flex justify-between gap-3 py-2">
                <div>
                  <p className="font-semibold">{i.name} <span className="text-ink/50">×{i.qty}</span></p>
                  <p className="text-xs text-ink/50">{i.restaurantName}{order.boxRestaurantIds?.includes(i.restaurantId) ? " (pakai box)" : ""} · {rupiah(i.price)} + jastip {i.feeUnit ? formatFee(i.jastipFee, i.feeUnit) : rupiah(i.jastipFee)}</p>
                </div>
                <p className="tabular-nums">{rupiah((i.price + i.jastipFee) * i.qty)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1.5 border-t-2 border-dashed border-ink pt-3">
            <SummaryRow label="Product cost" value={rupiah(order.subtotal)} />
            <SummaryRow label="Jastip fee" value={rupiah(order.jastipTotal)} />
            <SummaryRow label="Ongkir" value={rupiah(order.deliveryFee)} />
            <SummaryRow label="Total payment" value={rupiah(order.total)} strong />
          </div>
        </section>

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Payment proof · {paymentMethodLabel(order.paymentMethod)}</p>
          {order.proof ? (
            <ProofImage key={order.proof.key} orderId={order.id} proof={order.proof} />
          ) : order.proofUploaded ? (
            <div className="mt-2 grid aspect-[4/3] place-items-center rounded-md border-2 border-dashed border-ink bg-cream stripe-bg text-center text-sm">
              <div>
                <ImageIcon className="mx-auto size-8" />
                <p className="mt-2 font-semibold">Bukti dikirim via WhatsApp</p>
                <p className="text-xs text-ink/60">Belum ada file yang diupload. Cek chat WhatsApp customer.</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink/60">Belum ada bukti bayar.</p>
          )}
          <button type="button" className="mt-3 text-sm font-semibold underline underline-offset-4" onClick={() => onUpdate({ proofUploaded: !order.proofUploaded })}>
            {order.proofUploaded ? "Tandai belum ada bukti" : "Tandai bukti sudah diterima di WA"}
          </button>
        </section>

        {order.delivery === "courier" && (
          <section className="rounded-lg border-2 border-ink bg-paper p-4">
            <label htmlFor="resi" className="kicker text-[10px] text-pink-deep">Nomor resi</label>
            <div className="mt-2 flex gap-2">
              <input id="resi" className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="JNE-xxxx" />
              <button type="button" className="btn-dark btn-sm min-h-12" onClick={() => onUpdate({ courierTracking: tracking.trim() || undefined })}>Simpan</button>
            </div>
          </section>
        )}

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Order notes</p>
          <p className="mt-2 text-sm">{order.notes || <span className="text-ink/50">Tidak ada catatan.</span>}</p>
        </section>
      </div>
    </Modal>
  );
}
