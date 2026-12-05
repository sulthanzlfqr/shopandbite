"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, ExternalLink, ImageIcon, Loader2, MessageCircle, RefreshCw, Search, Store, Truck, X } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { FoodImage } from "@/components/food-image";
import { errorMessage } from "@/lib/api";
import { EmptyState, OrderStatusBadge, PaymentMethodBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, paymentMethodLabel, rupiah, waLink } from "@/lib/format";
import { formatFee } from "@/lib/fees";
import { useStore } from "@/lib/store";
import { AWAITING_VERIFICATION } from "@/lib/proof/rules";
import type { Order, OrderProof, OrderStatus, PaymentStatus, PaymentType, ProofCheck, ProofCheckStatus } from "@/lib/types";

const CHECK_BADGE: Record<ProofCheckStatus, { label: string; className: string }> = {
  match: { label: "✅ Cocok", className: "bg-green/40" },
  mismatch: { label: "⚠️ Perlu dicek", className: "bg-yellow" },
  needs_review: { label: "⚠️ Perlu dicek", className: "bg-yellow" },
  unreadable: { label: "❌ Gak kebaca", className: "bg-red-100" },
  duplicate: { label: "🔁 Duplikat", className: "bg-pink-soft" },
};

const CHECK_RANK: Record<ProofCheckStatus, number> = { match: 0, mismatch: 1, needs_review: 2, duplicate: 3, unreadable: 4 };

function ProofCheckBadge({ check }: { check?: ProofCheck | null }) {
  if (!check) return null;
  const b = CHECK_BADGE[check.status];
  return <span className={`inline-flex rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${b.className}`}>{b.label}</span>;
}

const isAwaiting = (o: Order) => AWAITING_VERIFICATION.includes(o.paymentStatus) && o.status !== "cancelled";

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
  const [payment, setPayment] = useState<PaymentStatus | "all" | "awaiting">("all");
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
    const rank = (o: Order) => (o.proofCheck ? CHECK_RANK[o.proofCheck.status] : 5);
    return [...orders]
      .sort((a, b) => (payment === "awaiting" ? rank(a) - rank(b) : 0) || b.createdAt.localeCompare(a.createdAt))
      .filter((o) => status === "all" || o.status === status)
      .filter((o) => payment === "all" || (payment === "awaiting" ? isAwaiting(o) : o.paymentStatus === payment))
      .filter((o) => batchId === "all" || o.batchId === batchId)
      .filter((o) => method === "all" || o.paymentMethod?.type === method)
      .filter((o) => !s || `${o.id} ${o.customerName} ${o.whatsapp} ${o.city ?? ""}`.toLowerCase().includes(s));
  }, [orders, q, status, payment, batchId, method]);

  const selected = orders.find((o) => o.id === openId) ?? null;
  const needsAction = orders.filter(isAwaiting).length;

  return (
    <>
      <PageHeader kicker="Order management" title="Orders" />

      {needsAction > 0 && (
        <button
          type="button"
          onClick={() => { setPayment("awaiting"); setStatus("all"); }}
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
        <select className="input" value={payment} onChange={(e) => setPayment(e.target.value as PaymentStatus | "all" | "awaiting")} aria-label="Filter status pembayaran">
          <option value="all">Semua status bayar</option>
          <option value="awaiting">Menunggu verifikasi</option>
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
                        <ProofCheckBadge check={o.proofCheck} />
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
                    <ProofCheckBadge check={o.proofCheck} />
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

        <ProofReview order={order} />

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
            <p className="mt-2 text-sm text-ink/60">Bukti terupload, lihat panel verifikasi di atas. Upload ke-{order.proofUploads ?? 1} dari 3.</p>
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

const FIELD_LABELS: [keyof NonNullable<ProofCheck["extracted"]>, string][] = [
  ["amount", "Nominal"],
  ["recipientName", "Penerima"],
  ["paidAt", "Waktu bayar"],
  ["reference", "Referensi"],
  ["app", "Aplikasi"],
  ["confidence", "Keyakinan"],
];

function fieldValue(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "-";
  if (key === "amount" && typeof value === "number") return rupiah(value);
  if (key === "confidence" && typeof value === "number") return `${Math.round(value * 100)}%`;
  return String(value);
}

function ProofReview({ order }: { order: Order }) {
  const { recheckProof, reviewProof, notify } = useStore();
  const [busy, setBusy] = useState<"approve" | "reject" | "recheck" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const check = order.proofCheck;
  const awaiting = isAwaiting(order);
  if (!order.proof && !awaiting) return null;

  const run = async (kind: "approve" | "reject" | "recheck") => {
    setBusy(kind);
    try {
      if (kind === "recheck") notify(`Pra-cek: ${await recheckProof(order.id)}`);
      else {
        await reviewProof(order.id, kind, kind === "reject" ? reason.trim() : undefined);
        notify(kind === "approve" ? `${order.id} ditandai lunas` : `Bukti ${order.id} ditolak`);
        setRejecting(false);
        setReason("");
      }
    } catch (err) {
      notify(errorMessage(err, "Gagal, coba lagi ya"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-lg border-2 border-ink bg-yellow/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker text-[10px] text-pink-deep">Verifikasi bukti bayar</p>
        {check ? <ProofCheckBadge check={check} /> : order.proof ? <span className="text-xs font-semibold text-ink/60">Belum dipra-cek</span> : null}
      </div>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <div>{order.proof ? <ProofImage key={order.proof.key} orderId={order.id} proof={order.proof} /> : <p className="text-sm text-ink/60">Belum ada file bukti. Cek WhatsApp customer.</p>}</div>
        <div className="text-sm">
          {check?.extracted ? (
            <dl className="divide-y divide-ink/10">
              {FIELD_LABELS.map(([k, label]) => (
                <div key={k} className="flex justify-between gap-3 py-1.5">
                  <dt className="text-ink/60">{label}</dt>
                  <dd className="text-right font-semibold break-all">{fieldValue(k, check.extracted?.[k])}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 py-1.5">
                <dt className="text-ink/60">Total order</dt>
                <dd className="text-right font-semibold">{rupiah(order.total)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-ink/60">{check ? "Gak ada data yang kebaca." : "Pra-cek belum jalan."}</p>
          )}
          {check && check.reasons.length > 0 && (
            <ul className="mt-3 space-y-1">
              {check.reasons.map((r) => (
                <li key={r} className="rounded-md bg-paper px-2 py-1 text-xs font-medium">{r}</li>
              ))}
            </ul>
          )}
          {check && <p className="mt-2 text-[11px] text-ink/50">Dicek {formatDateTime(check.checkedAt)}{check.model ? ` · ${check.model}` : ""}</p>}
          {order.proofRejection && <p className="mt-2 text-xs font-semibold text-red-700">Ditolak: {order.proofRejection.reason}</p>}
          {order.verifiedBy && <p className="mt-1 text-[11px] text-ink/50">Terakhir diverifikasi {order.verifiedBy}{order.verifiedAt ? ` · ${formatDateTime(order.verifiedAt)}` : ""}</p>}
        </div>
      </div>
      {awaiting && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} className="btn-primary btn-sm min-h-10 !bg-green-deep" onClick={() => run("approve")}>
            {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Setujui, tandai lunas
          </button>
          <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-10" onClick={() => setRejecting((v) => !v)}>
            <X className="size-4" /> Tolak bukti
          </button>
          {order.proof && (
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-10" onClick={() => run("recheck")}>
              {busy === "recheck" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Cek ulang
            </button>
          )}
        </div>
      )}
      {awaiting && rejecting && (
        <div className="mt-3 space-y-2">
          <label htmlFor="reject-reason" className="label">Alasan penolakan (dilihat customer)</label>
          <textarea id="reject-reason" rows={2} maxLength={200} className="input py-2" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Nominal kurang Rp5.000, mohon transfer kekurangannya" />
          <button type="button" disabled={!!busy || reason.trim().length < 3} className="btn-dark btn-sm min-h-10" onClick={() => run("reject")}>
            {busy === "reject" && <Loader2 className="size-4 animate-spin" />} Kirim penolakan
          </button>
        </div>
      )}
    </section>
  );
}
