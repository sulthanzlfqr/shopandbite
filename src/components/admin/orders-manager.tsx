"use client";

import { TaxRows } from "@/components/tax-rows";
import { OrderRestaurantNote } from "@/components/order-restaurant-note";
import { orderRestaurantNotes } from "@/lib/restaurant-notes";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BellOff, Check, ChevronRight, Copy, ImageIcon, Loader2, MessageCircle, Phone, Printer, RefreshCw, Rocket, Search, ShoppingBasket, SlidersHorizontal, Store, Truck, Upload, X, Zap } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { PrivateImage } from "@/components/admin/private-image";
import { OrderTimeline } from "@/components/account/order-timeline";
import { DrawerTestSection, SelectionBar, TestBadge } from "@/components/admin/test-order-tools";
import { OrderSummary, TypeBadge } from "@/components/admin/order-summary";
import { realOrders, visibleOrders } from "@/lib/test-orders";
import { errorMessage } from "@/lib/api";
import { CustomPlaceBadge, CustomPlaceInstagram, EmptyState, OrderStatusBadge, PaymentMethodBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { useArrivals } from "@/lib/motion";
import { cn, formatDate, formatDateTime, formatDay, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, paymentMethodLabel, rupiah } from "@/lib/format";
import { formatFee } from "@/lib/fees";
import { toLocalIso } from "@/lib/data/convert";
import { cancelRefundPlan, hasPendingCancel, itemRefundTotal, LOCKED_MESSAGE, orderLocked, REFUND_NEEDS_CHECK_MESSAGE } from "@/lib/order-rules";
import { useStore, type AdminOrderAction } from "@/lib/store";
import { chargeTotals, completionNeedsConfirm, fulfilledQtyOf, moneySummary, OUTSTANDING_COMPLETE_MESSAGE, outstandingCharges, pendingItemRefunds, shortageRefundAmount } from "@/lib/price-adjust";
import { EMPTY_REPLACEMENT, ReplacementPicker, replacementDraftError, type ReplacementDraft } from "@/components/admin/replacement-picker";
import { ExtraChargesSection } from "@/components/admin/extra-charges-admin";
import { AntriNotifyTools } from "@/components/admin/antri-tools";
import { WaSendButton } from "@/components/admin/wa-sheet";
import { openWaSheet } from "@/lib/wa-sheet";
import { AWAITING_VERIFICATION, MAX_PROOF_UPLOADS } from "@/lib/proof/rules";
import { adminProofBlock } from "@/lib/proof/admin-upload";
import { dadakanStage, isDadakan, needsDadakanConfirmation, ORDER_TYPE_LABEL, orderTypeOf, scheduledDateOf } from "@/lib/dadakan";
import { acceptDeliverByError, formatDeliverBy } from "@/lib/prioritas";
import { useNowIso } from "@/lib/use-mounted";
import { antriActions, orderStatusLabel, statusFilterOptions, statusKey, type AntriAction, type StatusKey } from "@/lib/order-status";
import { QUEUE_STATUS_LABEL } from "@/lib/antri";
import { COMPLETED_BY_LABEL, completionReminders } from "@/lib/order-complete";
import { allUnfulfilled, shortageHandling, shortageWarnings } from "@/lib/shortage";
import { modifierLabel } from "@/lib/modifiers";
import { unnotified } from "@/lib/admin-alerts";
import { nextStep, stockAskLabel, stockAskOf, stockAskStatus, type NextStep } from "@/lib/owner-actions";
import { hubHref } from "@/lib/shopping-hub";
import { shoppingKeyOf } from "@/lib/dadakan";
import { useNowMs } from "@/lib/use-mounted";
import type { Order, OrderItem, OrderProof, OrderStatus, PaymentStatus, PaymentType, ProofCheck, ProofCheckStatus, QueueStatus } from "@/lib/types";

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

function PrintedBadge({ order }: { order: Order }) {
  if (!order.printedAt) return null;
  return (
    <span title={`Dicetak ${formatDateTime(order.printedAt)}`} className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-green/40 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
      <Printer className="size-3" /> Sudah dicetak
    </span>
  );
}

function orderWhen(order: Order, batches: { id: string; number: number }[]) {
  const type = orderTypeOf(order);
  if (type === "prioritas") return `Antar ≤ ${formatDeliverBy(order.deliverBy)}`;
  if (type === "antri") return order.queue ? `${formatDay(order.queue.date)} · ${order.queue.arrivalTime}` : "-";
  if (type === "dadakan") return formatDay(scheduledDateOf(order));
  return `#${batches.find((b) => b.id === order.batchId)?.number ?? "-"}`;
}

type TypeFilter = "all" | "batch" | "dadakan" | "prioritas" | "antri" | "needs-confirm";

function ConfirmBadge({ order, nowIso }: { order: Order; nowIso: string | null }) {
  const stage = dadakanStage(order, nowIso);
  if (stage === "pending") return <span className="inline-flex rounded-full border-2 border-ink bg-red-100 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">Perlu konfirmasi</span>;
  if (stage === "expired") return <span className="inline-flex rounded-full border-2 border-ink bg-ink/10 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">Kedaluwarsa</span>;
  return null;
}

function UnnotifiedBadge({ order, nowIso }: { order: Order; nowIso: string | null }) {
  if (!unnotified(order, nowIso)) return null;
  return <span data-testid="unnotified-badge" className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-yellow px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"><BellOff className="size-3" /> Belum dikabari</span>;
}

function CancelBadge({ order }: { order: Order }) {
  if (!hasPendingCancel(order)) return null;
  return <span className="inline-flex rounded-full border-2 border-ink bg-red-100 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">Minta batal</span>;
}

function RefundBadge({ order }: { order: Order }) {
  const refund = order.refund;
  if (!refund || refund.status !== "pending") return null;
  return (
    <span className={cn("inline-flex rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap", refund.needsCheck ? "bg-yellow" : "bg-pink-soft")}>
      {refund.needsCheck ? "⚠️ Refund · cek uang masuk" : "Refund pending"}
    </span>
  );
}

function ChargeBadge({ order }: { order: Order }) {
  const outstanding = outstandingCharges(order);
  const itemRefunds = pendingItemRefunds(order);
  return (
    <>
      {outstanding.length > 0 && (
        <span className="inline-flex rounded-full border-2 border-ink bg-yellow px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
          {outstanding.some((c) => c.status === "submitted") ? "Cek bukti kekurangan" : "Kurang bayar"}
        </span>
      )}
      {itemRefunds.length > 0 && order.status !== "cancelled" && <span className="inline-flex rounded-full border-2 border-ink bg-pink-soft px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">Refund item pending</span>}
    </>
  );
}

export function MoneySummaryRows({ order }: { order: Order }) {
  const m = moneySummary(order);
  if (!m.hasChanges) return null;
  return (
    <div className="mt-3 space-y-1 rounded-md border-2 border-dashed border-ink/50 bg-cream p-3 text-sm">
      <SummaryRow label="Total awal" value={rupiah(m.total)} />
      {m.diff !== 0 && <SummaryRow label="Selisih ganti varian" value={`${m.diff > 0 ? "+" : "−"}${rupiah(Math.abs(m.diff))}`} />}
      {m.extraBilled + m.extraWaived > 0 && <SummaryRow label={`Tagihan tambahan${m.extraOutstanding ? ` (belum lunas ${rupiah(m.extraOutstanding)})` : ""}`} value={rupiah(m.extraBilled)} />}
      {m.extraWaived > 0 && <SummaryRow label="Tagihan dibebaskan" value={rupiah(m.extraWaived)} />}
      {m.refunds > 0 && <SummaryRow label="Refund ke customer" value={`−${rupiah(m.refunds)}`} />}
    </div>
  );
}

function RefundBreakdown({ total, itemRefunds, amount, extraPaid = 0 }: { total: number; itemRefunds: number; amount: number; extraPaid?: number }) {
  return (
    <dl className="mt-2 space-y-0.5 text-xs">
      <div className="flex justify-between gap-3"><dt>Total pesanan</dt><dd className="tabular-nums">{rupiah(total)}</dd></div>
      {extraPaid > 0 && <div className="flex justify-between gap-3"><dt>Tagihan tambahan yang udah dibayar</dt><dd className="tabular-nums">+{rupiah(extraPaid)}</dd></div>}
      <div className="flex justify-between gap-3"><dt>Refund item yang udah dicatat</dt><dd className="tabular-nums">−{rupiah(itemRefunds)}</dd></div>
      <div className="flex justify-between gap-3 border-t border-ink/20 pt-0.5 font-bold"><dt>Refund pembatalan</dt><dd className="tabular-nums">{rupiah(amount)}</dd></div>
    </dl>
  );
}

const isAwaiting = (o: Order) => AWAITING_VERIFICATION.includes(o.paymentStatus) && o.status !== "cancelled";

function ProofImage({ orderId, proof }: { orderId: string; proof: OrderProof }) {
  return (
    <div className="mt-2">
      <PrivateImage path={`/api/orders/${encodeURIComponent(orderId)}/proof-url`} alt={`Bukti bayar ${orderId}`} testId="proof-image" className="aspect-[4/3] w-full" />
      <p className="mt-1 text-xs text-ink/60">Diupload {formatDateTime(proof.uploadedAt)}{proof.uploadedBy === "admin" ? ` · dari ${proof.source ?? "WhatsApp"}` : ""}</p>
    </div>
  );
}

const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABEL) as OrderStatus[];
const JASTIP_STATUSES = ORDER_STATUSES;
const STATUS_FILTERS = statusFilterOptions();
const PAYMENT_STATUSES = Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[];

export function OrdersManager() {
  const params = useSearchParams();
  const { orders, ordersReady, batches, updateOrder, notify, paymentSettings, lookupOrder, orderWindowDays, focusProofCheck } = useStore();
  const isArrival = useArrivals(orders.map((o) => o.id), ordersReady);
  const banks = paymentSettings.bankAccounts;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusKey | "all" | "cancel-request" | "unnotified">(() => (params.get("filter") === "belum-dikabari" ? "unnotified" : "all"));
  const [payment, setPayment] = useState<PaymentStatus | "all" | "awaiting">("all");
  const [batchId, setBatchId] = useState("all");
  const [method, setMethod] = useState<PaymentType | "all">("all");
  const [orderType, setOrderType] = useState<TypeFilter>("all");
  const [filterSheet, setFilterSheet] = useState(false);
  const activeFilters = [status !== "all", payment !== "all", orderType !== "all", batchId !== "all", method !== "all"].filter(Boolean).length;
  const resetFilters = () => { setStatus("all"); setPayment("all"); setOrderType("all"); setBatchId("all"); setMethod("all"); };
  const nowIso = useNowIso();
  const [openId, setOpenId] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [hideTest, setHideTest] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const base = useMemo(() => visibleOrders(orders, hideTest), [orders, hideTest]);
  const togglePick = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const openOrPick = (id: string) => (selecting ? togglePick(id) : setOpenId(id));
  const stopSelecting = () => { setSelecting(false); setPicked([]); };
  const paramOpen = params.get("open");

  const [lastParam, setLastParam] = useState<string | null>(null);
  if (paramOpen !== lastParam) {
    setLastParam(paramOpen);
    if (paramOpen) setOpenId(paramOpen);
  }

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const rank = (o: Order) => (o.proofCheck ? CHECK_RANK[o.proofCheck.status] : 5);
    const deliverRank = (o: Order) => (o.status === "cancelled" || o.status === "completed" ? "9" : "0") + (o.deliverBy ?? "9999");
    return [...base]
      .sort((a, b) => (orderType === "prioritas" ? deliverRank(a).localeCompare(deliverRank(b)) : 0) || (payment === "awaiting" ? rank(a) - rank(b) : 0) || b.createdAt.localeCompare(a.createdAt))
      .filter((o) => status === "all" || (status === "cancel-request" ? hasPendingCancel(o) : status === "unnotified" ? unnotified(o, nowIso) : statusKey(o, nowIso) === status))
      .filter((o) => payment === "all" || (payment === "awaiting" ? isAwaiting(o) : o.paymentStatus === payment))
      .filter((o) => batchId === "all" || o.batchId === batchId)
      .filter((o) => method === "all" || o.paymentMethod?.type === method)
      .filter((o) => orderType === "all" || (orderType === "needs-confirm" ? needsDadakanConfirmation(o, nowIso) : orderTypeOf(o) === orderType))
      .filter((o) => !s || `${o.id} ${o.customerName} ${o.whatsapp} ${o.city ?? ""}`.toLowerCase().includes(s));
  }, [base, q, status, payment, batchId, method, orderType, nowIso]);

  const selected = orders.find((o) => o.id === openId) ?? null;
  const missingOpen = openId && !selected ? openId : null;
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    focusProofCheck(selectedId);
    return () => focusProofCheck(null);
  }, [selectedId, focusProofCheck]);

  useEffect(() => {
    if (!missingOpen) return;
    let alive = true;
    lookupOrder(missingOpen).then((o) => {
      if (alive && !o) notify(`Order ${missingOpen} gak ketemu`);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [missingOpen, lookupOrder, notify]);

  const searchOld = async () => {
    setLooking(true);
    try {
      const found = await lookupOrder(q);
      if (found) setOpenId(found.id);
      else notify("Order ID itu gak ketemu. Cek lagi formatnya, contoh SNB-12-ABCD.");
    } catch (err) {
      notify(errorMessage(err, "Gagal cari order"));
    } finally {
      setLooking(false);
    }
  };
  const needsAction = base.filter(isAwaiting).length;
  const cancelRequests = base.filter(hasPendingCancel).length;
  const confirmRequests = base.filter((o) => needsDadakanConfirmation(o, nowIso)).length;
  const unnotifiedCount = base.filter((o) => unnotified(o, nowIso)).length;
  const testCount = orders.length - realOrders(orders).length;
  const visibleIds = filtered.map((o) => o.id);
  const pickedVisible = picked.filter((id) => orders.some((o) => o.id === id));

  const filterControls = (
    <>
      <select className="input min-h-11" value={status} onChange={(e) => setStatus(e.target.value as StatusKey | "all" | "cancel-request" | "unnotified")} aria-label="Filter status order">
        <option value="all">Semua status order</option>
        <option value="unnotified">Belum dikabari</option>
        <option value="cancel-request">Minta batal</option>
        {["Jastip", "Jasa antri"].map((group) => (
          <optgroup key={group} label={group}>
            {STATUS_FILTERS.filter((f) => f.group === group).map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </optgroup>
        ))}
      </select>
      <select className="input min-h-11" value={payment} onChange={(e) => setPayment(e.target.value as PaymentStatus | "all" | "awaiting")} aria-label="Filter status pembayaran">
        <option value="all">Semua status bayar</option>
        <option value="awaiting">Menunggu verifikasi</option>
        {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
      </select>
      <select className="input min-h-11" value={orderType} onChange={(e) => setOrderType(e.target.value as TypeFilter)} aria-label="Filter tipe order">
        <option value="all">Semua tipe order</option>
        <option value="batch">Batch</option>
        <option value="dadakan">Dadakan</option>
        <option value="prioritas">Prioritas (urut jam antar)</option>
        <option value="antri">Jasa antri</option>
        <option value="needs-confirm">Perlu konfirmasi</option>
      </select>
      <select className="input min-h-11" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Filter batch">
        <option value="all">Semua batch</option>
        {batches.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)}</option>)}
      </select>
      <select className="input min-h-11" value={method} onChange={(e) => setMethod(e.target.value as PaymentType | "all")} aria-label="Filter metode bayar">
        <option value="all">Semua metode bayar</option>
        <option value="qris">QRIS</option>
        <option value="ewallet">E-Wallet (lama)</option>
        <option value="bank">Transfer Bank</option>
      </select>
    </>
  );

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

      {confirmRequests > 0 && (
        <button
          type="button"
          onClick={() => { setOrderType("needs-confirm"); setStatus("all"); setPayment("all"); }}
          className="mb-5 flex w-full items-center justify-between gap-3 rounded-lg border-2 border-ink bg-yellow px-4 py-3 text-left text-sm font-semibold"
        >
          <span className="flex items-center gap-2"><Zap className="size-4" /> {confirmRequests} order (dadakan/prioritas/antri) perlu konfirmasi</span>
          <ChevronRight className="size-4" />
        </button>
      )}

      {unnotifiedCount > 0 && (
        <div className="mb-5 flex flex-wrap items-stretch gap-2">
          <button
            type="button"
            data-testid="unnotified-banner"
            onClick={() => { setStatus("unnotified"); setPayment("all"); setOrderType("all"); }}
            className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg border-2 border-ink bg-yellow px-4 py-3 text-left text-sm font-semibold"
          >
            <span className="flex items-center gap-2"><BellOff className="size-4" /> {unnotifiedCount} order belum dikabari</span>
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}

      {cancelRequests > 0 && (
        <button
          type="button"
          onClick={() => { setStatus("cancel-request"); setPayment("all"); }}
          className="mb-5 flex w-full items-center justify-between gap-3 rounded-lg border-2 border-ink bg-red-100 px-4 py-3 text-left text-sm font-semibold"
        >
          <span>{cancelRequests} pesanan minta batal</span>
          <ChevronRight className="size-4" />
        </button>
      )}

      <div className="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1fr]">
        <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink/50" />
            <input className="input min-h-11 pl-10" placeholder="Cari order ID, nama, WA, kota" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari order" />
          </div>
          <button type="button" className="btn-ghost btn-sm relative min-h-11 shrink-0 sm:hidden" onClick={() => setFilterSheet(true)} aria-label={`Filter order${activeFilters ? `, ${activeFilters} aktif` : ""}`}>
            <SlidersHorizontal className="size-4" /> Filter
            {activeFilters > 0 && <span className="rounded-full border border-ink bg-yellow px-1.5 text-[11px] leading-4 font-bold">{activeFilters}</span>}
          </button>
        </div>
        <div className="hidden sm:contents">{filterControls}</div>
      </div>

      <Modal
        open={filterSheet}
        onClose={() => setFilterSheet(false)}
        title="Filter order"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost min-h-11" onClick={resetFilters} disabled={!activeFilters}>Reset</button>
            <button type="button" className="btn-primary min-h-11" onClick={() => setFilterSheet(false)}>Lihat {filtered.length} order</button>
          </div>
        }
      >
        <div className="grid gap-3">{filterControls}</div>
      </Modal>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" data-testid="hide-test" className="size-4 accent-pink-deep" checked={hideTest} onChange={(e) => setHideTest(e.target.checked)} />
          Sembunyikan order tes{testCount ? ` (${testCount})` : ""}
        </label>
        <div className="flex flex-wrap gap-2">
          {selecting && <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setPicked(pickedVisible.length === visibleIds.length ? [] : visibleIds)}>{pickedVisible.length === visibleIds.length && visibleIds.length ? "Kosongkan pilihan" : "Pilih semua"}</button>}
          <button type="button" data-testid="toggle-select" className={cn(selecting ? "btn-dark" : "btn-ghost", "btn-sm min-h-11")} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>{selecting ? "Selesai pilih" : "Pilih order"}</button>
        </div>
      </div>
      <p className="mb-3 text-sm text-ink/60">{filtered.length} dari {base.length} order · {orderWindowDays} hari terakhir. Order lebih lama? Ketik Order ID lengkap lalu klik Cari order lama.</p>

      {/^SNB-\d{1,6}-[A-Z0-9]{4}$/i.test(q.trim()) && !orders.some((o) => o.id === q.trim().toUpperCase()) && (
        <button type="button" onClick={searchOld} disabled={looking} className="btn-ghost mb-4">
          {looking ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Cari order lama {q.trim().toUpperCase()}
        </button>
      )}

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
                  <th className="hidden px-4 py-3 lg:table-cell">Jadwal</th>
                  <th className="px-4 py-3">Status order</th>
                  <th className="px-4 py-3">Pembayaran</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15">
                {filtered.map((o) => (
                  <tr key={o.id} data-testid="order-row" data-order={o.id} onClick={() => openOrPick(o.id)} className={cn("cursor-pointer transition hover:bg-cream", picked.includes(o.id) && "bg-pink-soft", isArrival(o.id) && "anim-flash")}>
                    <td className="px-4 py-3">
                      <p className="flex items-center gap-2 font-display font-bold">{selecting && <input type="checkbox" readOnly tabIndex={-1} aria-label={`Pilih ${o.id}`} checked={picked.includes(o.id)} className="pointer-events-none size-4 accent-pink-deep" />}{o.id} <TestBadge order={o} /></p>
                      <p className="text-xs text-ink/50">{formatDateTime(o.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{o.customerName}</p>
                      <p className="flex items-center gap-1 text-xs text-ink/50">
                        {o.delivery === "courier" ? <Truck className="size-3" /> : <Store className="size-3" />}
                        {o.delivery === "courier" ? o.city : "Pickup"}
                      </p>
                    </td>
                    <td className="hidden px-4 py-3 text-xs lg:table-cell"><div className="flex flex-col items-start gap-1"><TypeBadge order={o} /><CustomPlaceBadge queue={o.queue} /><span>{orderWhen(o, batches)}</span></div></td>
                    <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><ConfirmBadge order={o} nowIso={nowIso} /><OrderStatusBadge order={o} nowIso={nowIso} /><UnnotifiedBadge order={o} nowIso={nowIso} /><CancelBadge order={o} /><RefundBadge order={o} /><ChargeBadge order={o} /><PrintedBadge order={o} /></div></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <PaymentStatusBadge value={o.paymentStatus} />
                        <ProofCheckBadge check={o.proofCheck} />
                        <span className="text-[11px] text-ink/55">{paymentMethodLabel(o.paymentMethod, banks)}</span>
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
                <button type="button" data-testid="order-card" data-order={o.id} aria-pressed={selecting ? picked.includes(o.id) : undefined} onClick={() => openOrPick(o.id)} className={cn("panel w-full p-4 text-left active:bg-cream", picked.includes(o.id) && "!bg-pink-soft", isArrival(o.id) && "anim-flash")}>
                  <OrderSummary
                    order={o}
                    nowIso={nowIso}
                    meta={<>{formatDateTime(o.createdAt)} · {o.delivery === "courier" ? o.city : "Pickup"}{orderTypeOf(o) !== "batch" ? <> · <strong className="text-ink">{orderWhen(o, batches)}</strong></> : null}</>}
                    badges={<>
                      <CustomPlaceBadge queue={o.queue} />
                      <ConfirmBadge order={o} nowIso={nowIso} />
                      <UnnotifiedBadge order={o} nowIso={nowIso} />
                      <CancelBadge order={o} />
                      <RefundBadge order={o} />
                      <ChargeBadge order={o} />
                      <PrintedBadge order={o} />
                      <ProofCheckBadge check={o.proofCheck} />
                    </>}
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {selecting && <SelectionBar ids={pickedVisible} onClear={() => setPicked([])} onDone={stopSelecting} />}

      <OrderDrawer
        key={selected?.id ?? "none"}
        order={selected}
        onClose={() => setOpenId(null)}
        onUpdate={(patch, options) => {
          if (!selected) return;
          updateOrder(selected.id, patch, options);
          notify(`${selected.id} diperbarui`);
        }}
        batchName={selected ? (isDadakan(selected) ? `Order dadakan · belanja ${formatDay(scheduledDateOf(selected))}` : orderTypeOf(selected) !== "batch" ? `${ORDER_TYPE_LABEL[orderTypeOf(selected)]} · ${orderWhen(selected, batches)}` : batches.find((b) => b.id === selected.batchId) ? batchLabel(batches.find((b) => b.id === selected.batchId)!) : "") : ""}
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
  onUpdate: (patch: Partial<Order>, options?: { confirmOutstanding?: boolean }) => void;
  batchName: string;
}) {
  const [tracking, setTracking] = useState(order?.courierTracking ?? "");
  const [courierName, setCourierName] = useState(order?.courierName ?? "");
  const [trackingUrl, setTrackingUrl] = useState(order?.trackingUrl ?? "");
  const { paymentSettings, batches } = useStore();
  const banks = paymentSettings.bankAccounts;
  const drawerNow = useNowIso();

  if (!order) return null;

  const isQueue = orderTypeOf(order) === "antri";

  return (
    <Modal open={!!order} onClose={onClose} title={order.id} side>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <TestBadge order={order} />
          <TypeBadge order={order} />
          <OrderStatusBadge order={order} nowIso={drawerNow} />
          <UnnotifiedBadge order={order} nowIso={drawerNow} />
          <CancelBadge order={order} />
          <ChargeBadge order={order} />
          <PrintedBadge order={order} />
          <PaymentStatusBadge value={order.paymentStatus} />
          <PaymentMethodBadge value={order.paymentMethod} label={paymentMethodLabel(order.paymentMethod, banks)} />
        </div>

        <NextStepCard order={order} onUpdate={onUpdate} />

        {!isQueue && (
          <Link href={`/admin/print?order=${encodeURIComponent(order.id)}`} className="btn-ghost btn-sm min-h-11 w-full sm:w-auto">
            <Printer className="size-4" /> Cetak label
          </Link>
        )}

        <details className="rounded-lg border-2 border-ink bg-paper p-4" data-testid="admin-timeline">
          <summary className="cursor-pointer font-display font-bold">Progres pesanan</summary>
          <div className="mt-4"><OrderTimeline order={order} batch={batches.find((b) => b.id === order.batchId)} nowIso={drawerNow} compact /></div>
        </details>

        <div id="step-dadakan" className="scroll-mt-4 empty:hidden"><DadakanSection order={order} /></div>
        <div id="step-cancel" className="scroll-mt-4 empty:hidden"><CancelSection order={order} /></div>
        <div id="step-refund" className="scroll-mt-4 empty:hidden"><RefundSection order={order} /></div>
        <ExtraChargesSection order={order} />
        <CompletionInfo order={order} />
        <ShortageSection order={order} onCancel={() => onUpdate({ status: "cancelled" })} />

        <div className="grid gap-3 sm:grid-cols-2">
          {isQueue ? <AntriStatusControls order={order} onCancel={() => onUpdate({ status: "cancelled" })} /> : (
          <div>
            <label className="label" htmlFor="os">Status order</label>
            <select
              id="os"
              className="input"
              value={order.status}
              onChange={(e) => {
                const next = e.target.value as OrderStatus;
                const needsConfirm = completionNeedsConfirm(order, next);
                if (needsConfirm && !window.confirm(`${OUTSTANDING_COMPLETE_MESSAGE}\n\nBelum lunas: ${rupiah(chargeTotals(order).outstanding)}`)) return;
                onUpdate({ status: next }, needsConfirm ? { confirmOutstanding: true } : undefined);
              }}
            >
              {JASTIP_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          )}
          <div>
            <label className="label" htmlFor="ps">Status pembayaran</label>
            <select id="ps" className="input" value={order.paymentStatus} onChange={(e) => onUpdate({ paymentStatus: e.target.value as PaymentStatus })}>
              {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
            </select>
          </div>
        </div>

        <div id="step-proof" className="scroll-mt-4 empty:hidden"><ProofReview order={order} /></div>

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Customer</p>
          <p className="mt-1 font-display text-lg font-bold">{order.customerName}</p>
          <PhoneTools phone={order.queue?.whatsapp || order.whatsapp} />
          <p className="mt-2 text-sm text-ink/70">
            {order.delivery === "courier" ? `Courier · ${order.addressLabel ? `${order.addressLabel} · ` : ""}${order.address ?? ""}, ${order.city ?? ""}` : "Pickup di Bandung"}
          </p>
          <p className="mt-1 text-xs text-ink/50">{formatDateTime(order.createdAt)} · {batchName}</p>
          <WaSendButton order={order} />
        </section>

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Ordered products</p>
          <ul className="mt-2 divide-y divide-ink/10 text-sm">
            {order.items.map((i) => (
              <li key={i.productId} className="flex justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={cn("font-semibold", i.stockOut?.action === "refund" && "line-through")}>{i.name} <span className="text-ink/50">×{i.qty}</span></p>
                  {i.modifiers?.length ? <p className="text-xs font-semibold">{modifierLabel(i.modifiers)}</p> : null}
                  <p className="text-xs text-ink/50">{i.restaurantName}{order.boxRestaurantIds?.includes(i.restaurantId) ? " (pakai box)" : ""} · {rupiah(i.price)} + biaya jasa {i.feeUnit ? formatFee(i.jastipFee, i.feeUnit) : rupiah(i.jastipFee)}{i.feeGroupName ? ` · grup ${i.feeGroupName}${i.feeTierMinQty && i.feeTierMinQty > 1 ? ` (tarif mulai ${i.feeTierMinQty} ${i.feeUnit ?? "pcs"})` : ""}` : ""}</p>

                  <ItemStockOutControls order={order} item={i} />
                </div>
                <p className="tabular-nums">{rupiah((i.price + i.jastipFee) * i.qty)}</p>
              </li>
            ))}
          </ul>
          {orderRestaurantNotes(order).length > 0 && (
            <div data-testid="admin-restaurant-notes" className="mt-2 space-y-1.5">
              {orderRestaurantNotes(order).map((r) => (
                <div key={r.restaurantId}>
                  <p className="text-[11px] font-bold tracking-wider text-pink-deep uppercase">Catatan untuk {r.restaurant}</p>
                  <OrderRestaurantNote note={r.note} restaurant={r.restaurant} className="mt-0.5" />
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 space-y-1.5 border-t-2 border-dashed border-ink pt-3">
            {orderTypeOf(order) !== "antri" && <SummaryRow label="Product cost" value={rupiah(order.subtotal)} />}
            <TaxRows order={order} fallbackName={order.queue?.placeName} />
            {orderTypeOf(order) !== "antri" && <SummaryRow label="Biaya jasa" value={rupiah(order.jastipTotal)} />}
            {!!order.priorityFee && <SummaryRow label="Biaya prioritas" value={rupiah(order.priorityFee)} />}
            {order.queue && <SummaryRow label={`Jasa antri (${order.queue.weekend ? "weekend/tanggal merah" : "weekday"}, ${order.queue.people} orang)`} value={rupiah(order.queueFee ?? 0)} />}
            {order.queue && order.queue.preOrderTotal > 0 && <SummaryRow label="Pre-order makanan" value={rupiah(order.queue.preOrderTotal)} />}
            {order.voucher && <SummaryRow label={`Voucher ${order.voucher.code}${order.voucher.released ? " (kuota dikembalikan)" : ""}`} value={`-${rupiah(order.voucher.discount)}`} />}
            {order.deliveryFee > 0 && <SummaryRow label="Ongkir (order lama)" value={rupiah(order.deliveryFee)} />}
            <SummaryRow label="Total payment" value={rupiah(order.total)} strong />
          </div>
          <MoneySummaryRows order={order} />
        </section>

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Payment proof · {paymentMethodLabel(order.paymentMethod, banks)}</p>
          {order.proof ? (
            <p className="mt-2 text-sm text-ink/60">
              Bukti terupload, lihat panel verifikasi di atas.{" "}
              {order.proof.uploadedBy === "admin" ? `Dimasukin admin dari ${order.proof.source ?? "WhatsApp"}${order.proof.addedBy ? ` (${order.proof.addedBy})` : ""}.` : `Upload customer ke-${order.proofUploads ?? 1} dari ${MAX_PROOF_UPLOADS}.`}
            </p>
          ) : order.proofUploaded ? (
            <div className="mt-2 grid aspect-[4/3] place-items-center rounded-md border-2 border-dashed border-ink bg-cream stripe-bg text-center text-sm">
              <div>
                <ImageIcon className="mx-auto size-8" />
                <p className="mt-2 font-semibold">Bukti dikirim via WhatsApp (cadangan)</p>
                <p className="text-xs text-ink/60">Customer gagal upload di website. Cek chat WhatsApp customer.</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink/60">Belum ada bukti bayar.</p>
          )}
          <button type="button" className="mt-3 text-sm font-semibold underline underline-offset-4" onClick={() => onUpdate({ proofUploaded: !order.proofUploaded })}>
            {order.proofUploaded ? "Tandai belum ada bukti" : "Tandai bukti sudah diterima di WA"}
          </button>
          <AdminProofTools order={order} />
        </section>

        {order.delivery === "courier" && (
          <section data-testid="shipping-info" className="rounded-lg border-2 border-ink bg-paper p-4">
            <p className="kicker text-[10px] text-pink-deep">Pengiriman (opsional, dipakai di template WA)</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="kurir" className="label">Kurir</label>
                <input id="kurir" className="input" value={courierName} maxLength={60} onChange={(e) => setCourierName(e.target.value)} placeholder="GoSend / JNE" />
              </div>
              <div>
                <label htmlFor="resi" className="label">Nomor resi</label>
                <input id="resi" className="input" value={tracking} maxLength={100} onChange={(e) => setTracking(e.target.value)} placeholder="JNE-xxxx" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="lacak" className="label">Link lacak</label>
                <input id="lacak" className="input" type="url" value={trackingUrl} maxLength={300} onChange={(e) => setTrackingUrl(e.target.value)} placeholder="https://" />
              </div>
            </div>
            <button type="button" className="btn-dark btn-sm mt-3 min-h-12" onClick={() => onUpdate({ courierTracking: tracking.trim() || undefined, courierName: courierName.trim() || undefined, trackingUrl: trackingUrl.trim() || undefined })}>Simpan</button>
          </section>
        )}

        <section className="rounded-lg border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Order notes</p>
          <p className="mt-2 text-sm">{order.notes || <span className="text-ink/50">Tidak ada catatan.</span>}</p>
        </section>

        <DrawerTestSection order={order} onDeleted={onClose} />
      </div>
    </Modal>
  );
}

function PhoneTools({ phone }: { phone: string }) {
  const { notify } = useStore();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`+${phone}`);
      notify("Nomor disalin");
    } catch {
      notify("Gagal menyalin nomor");
    }
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <p className="text-sm font-semibold tabular-nums">+{phone}</p>
      <a href={`tel:+${phone}`} data-testid="phone-call" className="btn-ghost btn-sm min-h-11"><Phone className="size-4" /> Telepon</a>
      <button type="button" data-testid="phone-copy" className="btn-ghost btn-sm min-h-11" onClick={copy}><Copy className="size-4" /> Salin nomor</button>
    </div>
  );
}

function ShipForm({ order, onSubmit }: { order: Order; onSubmit: (patch: Partial<Order>) => void }) {
  const [courierName, setCourierName] = useState(order.courierName ?? "");
  const [tracking, setTracking] = useState(order.courierTracking ?? "");
  const [url, setUrl] = useState(order.trackingUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const link = url.trim();
    if (link && !/^https:\/\/\S+$/i.test(link)) return setError("Link lacak harus diawali https://");
    setError(null);
    onSubmit({ status: "shipping", courierName: courierName.trim() || undefined, courierTracking: tracking.trim() || undefined, trackingUrl: link || undefined });
  };
  return (
    <div className="mt-3 grid gap-2" data-testid="next-step-ship">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label" htmlFor="ns-kurir">Kurir</label>
          <input id="ns-kurir" className="input min-h-12" value={courierName} maxLength={60} onChange={(e) => setCourierName(e.target.value)} placeholder="GoSend / JNE" />
        </div>
        <div>
          <label className="label" htmlFor="ns-resi">Nomor resi</label>
          <input id="ns-resi" className="input min-h-12" value={tracking} maxLength={100} onChange={(e) => setTracking(e.target.value)} placeholder="Opsional" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="ns-lacak">Link lacak</label>
        <input id="ns-lacak" className="input min-h-12" type="url" inputMode="url" value={url} maxLength={300} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      </div>
      {error && <p className="text-xs font-bold text-red-700">{error}</p>}
      <button type="button" data-testid="next-step-action" className="btn-primary min-h-14 w-full text-base" onClick={submit}>
        <Truck className="size-5" /> Tandai dikirim
      </button>
    </div>
  );
}

function NextStepCard({ order, onUpdate }: { order: Order; onUpdate: (patch: Partial<Order>, options?: { confirmOutstanding?: boolean }) => void }) {
  const nowIso = useNowIso();
  const { busy, run } = useAdminAction(order.id);
  const step = nextStep(order, nowIso);
  if (!step) return null;
  const key = shoppingKeyOf(order);
  const act = (s: NextStep) => {
    if (s.kind === "scroll") document.getElementById(`step-${s.target}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else if (s.kind === "wa") openWaSheet({ orderIds: [order.id], templateId: s.templateId });
    else if (s.kind === "queue") run("queue", { action: "queue-status", queueStatus: s.queueStatus }, `${order.id} diperbarui`);
    else if (s.kind === "status") {
      const needsConfirm = completionNeedsConfirm(order, s.status);
      if (needsConfirm && !window.confirm(`${OUTSTANDING_COMPLETE_MESSAGE}\n\nBelum lunas: ${rupiah(chargeTotals(order).outstanding)}`)) return;
      onUpdate({ status: s.status }, needsConfirm ? { confirmOutstanding: true } : undefined);
    }
  };
  return (
    <section data-testid="next-step" data-kind={step.kind} className="rounded-xl border-2 border-ink bg-green/25 p-4">
      <p className="kicker text-[10px] text-pink-deep">Langkah berikutnya</p>
      <p data-testid="next-step-title" className="mt-1 font-display text-xl leading-tight font-bold">{step.title}</p>
      <p className="mt-1 text-sm text-ink/70">{step.hint}</p>
      {step.kind === "ship" ? (
        <ShipForm order={order} onSubmit={(patch) => onUpdate(patch)} />
      ) : (
        <button type="button" data-testid="next-step-action" disabled={!!busy} className={cn("mt-3 min-h-14 w-full text-base", step.kind === "wa" ? "btn-primary !bg-green" : "btn-primary")} onClick={() => act(step)}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : step.kind === "wa" ? <MessageCircle className="size-5" /> : <ChevronRight className="size-5" />} {step.label}
        </button>
      )}
      {key && (order.status === "processing" || order.status === "shopping") && order.paymentStatus === "paid" && (
        <Link href={hubHref({ group: key })} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
          <ShoppingBasket className="size-4" /> Buka di Shopping List
        </Link>
      )}
    </section>
  );
}

function StockAskControl({ order, item }: { order: Order; item: OrderItem }) {
  const nowMs = useNowMs();
  const status = stockAskStatus(order, item, nowMs);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" data-testid="stock-ask" className="btn-primary btn-sm min-h-11 !bg-green" onClick={() => openWaSheet({ orderIds: [order.id], templateId: "a-stock-ask", stockAsk: { productId: item.productId, shortQty: item.qty } })}>
        <MessageCircle className="size-4" /> Chat customer soal stok
      </button>
      <span data-testid="stock-ask-status" data-state={status.state} className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold", status.state === "waiting" ? "bg-yellow" : status.state === "overdue" ? "bg-red-100" : "bg-paper")}>{stockAskLabel(status)}</span>
    </div>
  );
}

function ShortageSection({ order, onCancel }: { order: Order; onCancel: () => void }) {
  const { restaurants, products } = useStore();
  if (!order.items.some((i) => i.shortage)) return null;
  const warnings = shortageWarnings(order, restaurants, new Set(products.filter((p) => p.isDrink).map((p) => p.id)));
  const fullCancel = allUnfulfilled(order) && order.status !== "cancelled" && order.status !== "completed";
  return (
    <section data-testid="shortage-section" className="rounded-lg border-2 border-ink bg-pink-soft p-4 text-sm">
      <p className="kicker text-[10px] text-pink-deep">Stok kurang</p>
      <ul className="mt-1 space-y-1">
        {order.items.filter((i) => i.shortage).map((i) => <li key={i.productId}>{i.name}: dapat {fulfilledQtyOf(i)} dari {i.qty} · {shortageHandling(i)}</li>)}
      </ul>
      {warnings.map((w) => <p key={w} className="mt-1 text-xs font-semibold">⚠️ {w}</p>)}
      <button type="button" className="btn-primary btn-sm mt-3 min-h-11 !bg-green" onClick={() => openWaSheet({ orderIds: [order.id], templateId: "a-shortage" })}>
        <MessageCircle className="size-4" /> Kirim info ke customer
      </button>
      {fullCancel && (
        <div className="mt-3 rounded-md border-2 border-ink bg-paper p-3">
          <p className="font-semibold">Semua item gak terpenuhi.</p>
          <p className="text-xs text-ink/65">Batalkan pesanan, refund penuh dihitung dari total bayar dikurangi refund item yang udah tercatat, jadi gak dobel.</p>
          <button type="button" className="btn-ghost btn-sm mt-2 min-h-11 hover:!bg-red-100" onClick={() => { if (window.confirm("Batalkan pesanan ini dan refund penuh?")) onCancel(); }}>
            Batalkan & refund penuh
          </button>
        </div>
      )}
    </section>
  );
}

function CompletionInfo({ order }: { order: Order }) {
  if (order.status !== "completed") return null;
  const reminders = completionReminders(order);
  return (
    <section data-testid="completion-info" className={cn("rounded-lg border-2 border-ink p-4 text-sm", reminders.length ? "bg-yellow" : "bg-green/25")}>
      <p className="kicker text-[10px] text-pink-deep">Pesanan selesai</p>
      <p className="mt-1 font-semibold">Diselesaikan {order.completedBy ? COMPLETED_BY_LABEL[order.completedBy] : "(data lama)"}{order.completedAt ? ` · ${formatDateTime(order.completedAt)}` : ""}</p>
      {reminders.map((r) => <p key={r} className="mt-1 font-bold text-red-700">{r}</p>)}
    </section>
  );
}

function useAdminAction(orderId: string) {
  const { adminOrderAction, notify } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, action: AdminOrderAction, done: string) => {
    setBusy(key);
    try {
      await adminOrderAction(orderId, action);
      notify(done);
      return true;
    } catch (err) {
      notify(errorMessage(err, "Gagal, coba lagi ya"));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

const today = () => toLocalIso(new Date()).slice(0, 10);

function DadakanSection({ order }: { order: Order }) {
  const { busy, run } = useAdminAction(order.id);
  const nowIso = useNowIso();
  const [date, setDate] = useState(order.requestedDate ?? "");
  const [deliverBy, setDeliverBy] = useState(order.deliverBy ?? "");
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const stage = dadakanStage(order, nowIso);
  if (!stage) return null;
  const c = order.confirmation;
  const type = orderTypeOf(order);
  const label = { pending: "menunggu konfirmasi", expired: "kedaluwarsa", accepted: "diterima", rejected: "ditolak", cancelled: "dibatalkan sebelum dikonfirmasi" }[stage];
  const soonError = type === "prioritas" && nowIso ? acceptDeliverByError(deliverBy, nowIso) : null;
  const accept = () => {
    if (type === "prioritas") return run("accept", { action: "accept-dadakan", deliverBy }, `${order.id} diterima`);
    if (type === "antri") return run("accept", { action: "accept-dadakan" }, `${order.id} diterima`);
    return run("accept", { action: "accept-dadakan", scheduledDate: date }, `${order.id} diterima`);
  };

  return (
    <section className={cn("rounded-lg border-2 border-ink p-4", stage === "pending" ? "bg-yellow" : "bg-paper")}>
      <p className="kicker flex items-center gap-1 text-[10px] text-pink-deep">{type === "prioritas" ? <Rocket className="size-3" /> : <Zap className="size-3" />} {ORDER_TYPE_LABEL[type]} · {label}</p>
      {type === "dadakan" && <p className="mt-2 text-sm"><strong>Tanggal diminta:</strong> {order.requestedDate ? formatDay(order.requestedDate) : "-"}</p>}
      {type === "prioritas" && (
        <>
          <p className="mt-2 text-sm"><strong>Sampai paling lambat:</strong> <span className="font-display text-lg font-bold">{formatDeliverBy(order.deliverBy)}</span></p>
          {!!order.priorityFee && <p className="text-xs text-ink/70">Biaya prioritas {rupiah(order.priorityFee)}</p>}
          {order.hoursUnknown && (
            <p className="mt-2 rounded-md border-2 border-ink bg-paper px-3 py-2 text-xs font-bold text-red-700">
              Jam buka {order.hoursUnknownRestaurants?.length ? order.hoursUnknownRestaurants.join(", ") : "resto"} belum diisi. Cek dulu restonya buka sebelum jam antar.
            </p>
          )}
        </>
      )}
      {type === "antri" && order.queue && (
        <>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm"><strong>{order.queue.placeName}</strong> <CustomPlaceBadge queue={order.queue} /> · {formatDay(order.queue.date)} · datang {order.queue.arrivalTime} · {order.queue.people} orang</p>
          <CustomPlaceInstagram queue={order.queue} />
        </>
      )}
      {c?.scheduledDate && type === "dadakan" && <p className="text-sm"><strong>Dijadwalkan:</strong> {formatDay(c.scheduledDate)}</p>}
      {c?.expiresAt && stage === "pending" && <p className="text-xs text-ink/70">Konfirmasi sebelum {formatDateTime(c.expiresAt)}</p>}
      {c?.decidedAt && <p className="mt-1 text-xs text-ink/60">Diputuskan {formatDateTime(c.decidedAt)}{c.note ? ` · ${c.note}` : ""}</p>}
      {stage === "pending" && (
        <div className="mt-3 space-y-2">
          {type === "dadakan" && (
            <>
              <label className="label" htmlFor="dadakan-date">Tanggal belanja</label>
              <input id="dadakan-date" type="date" className="input" min={nowIso?.slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} />
            </>
          )}
          {type === "prioritas" && (
            <>
              <label className="label" htmlFor="prioritas-deliver">Jam antar (bisa diganti)</label>
              <input id="prioritas-deliver" type="datetime-local" className="input" min={nowIso?.slice(0, 16)} value={deliverBy} onChange={(e) => setDeliverBy(e.target.value)} />
              {soonError && <p className="text-xs font-bold text-red-700">{soonError}</p>}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy || (type === "dadakan" && !date) || !!soonError} className="btn-primary btn-sm min-h-11" onClick={accept}>
              {busy === "accept" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Terima
            </button>
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => setRejecting((v) => !v)}>
              <X className="size-4" /> Tolak
            </button>
          </div>
          {rejecting && (
            <>
              <textarea rows={2} maxLength={300} className="input py-2" aria-label="Alasan penolakan" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan penolakan (wajib, dilihat customer)" />
              <button type="button" disabled={!!busy || reason.trim().length < 3} className="btn-dark btn-sm min-h-11" onClick={async () => { if (await run("reject", { action: "reject-dadakan", note: reason.trim() }, `${order.id} ditolak`)) setRejecting(false); }}>
                {busy === "reject" && <Loader2 className="size-4 animate-spin" />} Kirim penolakan
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function CancelSection({ order }: { order: Order }) {
  const { busy, run } = useAdminAction(order.id);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const req = order.cancelRequest;
  if (!req) return null;
  const pending = req.status === "pending" && order.status !== "cancelled";
  const plan = pending ? cancelRefundPlan(order) : null;

  return (
    <section className={cn("rounded-lg border-2 border-ink p-4", pending ? "bg-red-100" : "bg-paper")}>
      <p className="kicker text-[10px] text-pink-deep">Pengajuan pembatalan · {req.status === "pending" ? "menunggu" : req.status === "approved" ? "disetujui" : "ditolak"}</p>
      <p className="mt-2 text-sm"><strong>Alasan:</strong> {req.reason}</p>
      <p className="text-xs text-ink/60">Diajukan {formatDateTime(req.requestedAt)}</p>
      {req.decidedAt && <p className="mt-1 text-xs text-ink/60">Diputuskan {req.decidedBy} · {formatDateTime(req.decidedAt)}{req.note ? ` · ${req.note}` : ""}</p>}
      {pending && orderLocked(order) && <p className="mt-2 text-xs font-semibold text-red-700">{LOCKED_MESSAGE} Tolak pengajuannya dengan catatan.</p>}
      {pending && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {!orderLocked(order) && (
              <button type="button" disabled={!!busy} className="btn-primary btn-sm min-h-11 !bg-red-600 !text-white" onClick={() => run("approve", { action: "approve-cancel", note: note.trim() || undefined }, `${order.id} dibatalkan`)}>
                {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Setujui pembatalan
              </button>
            )}
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => setRejecting((v) => !v)}>
              <X className="size-4" /> Tolak
            </button>
          </div>
          {plan && !orderLocked(order) && (
            <div className="rounded-md border-2 border-ink bg-paper p-3 text-ink">
              <p className="text-xs font-semibold">{plan.needsCheck ? "Bukti bayar masih nunggu verifikasi. Refund ini bakal dicatat pending setelah disetujui:" : "Pesanan udah lunas. Refund ini bakal dicatat pending setelah disetujui:"}</p>
              <RefundBreakdown total={plan.total} itemRefunds={plan.itemRefunds} extraPaid={plan.extraPaid} amount={plan.amount} />
              {plan.needsCheck && <p className="mt-2 text-xs font-bold text-red-700">{REFUND_NEEDS_CHECK_MESSAGE}</p>}
            </div>
          )}
          <textarea rows={2} maxLength={300} className="input py-2" aria-label="Catatan keputusan" value={note} onChange={(e) => setNote(e.target.value)} placeholder={rejecting ? "Catatan penolakan (wajib, dilihat customer)" : "Catatan (opsional)"} />
          {rejecting && (
            <button type="button" disabled={!!busy || note.trim().length < 3} className="btn-dark btn-sm min-h-11" onClick={async () => { if (await run("reject", { action: "reject-cancel", note: note.trim() }, "Pengajuan pembatalan ditolak")) setRejecting(false); }}>
              {busy === "reject" && <Loader2 className="size-4 animate-spin" />} Kirim penolakan
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function RefundForm({ busy, onSubmit }: { busy: boolean; onSubmit: (note: string, date: string) => void }) {
  const [note, setNote] = useState("");
  const [date, setDate] = useState(today);
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_160px_auto] sm:items-end">
      <input className="input" aria-label="Catatan refund" placeholder="Catatan, mis. transfer BCA" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
      <input type="date" className="input" aria-label="Tanggal refund" value={date} onChange={(e) => setDate(e.target.value)} />
      <button type="button" disabled={busy || !date} className="btn-dark btn-sm min-h-12" onClick={() => onSubmit(note.trim(), date)}>
        {busy && <Loader2 className="size-4 animate-spin" />} Sudah direfund
      </button>
    </div>
  );
}

function RefundSection({ order }: { order: Order }) {
  const { busy, run } = useAdminAction(order.id);
  const refund = order.refund;
  if (!refund) return null;
  const itemRefunds = itemRefundTotal(order);
  return (
    <section className={cn("rounded-lg border-2 border-ink p-4", refund.status === "pending" ? "bg-yellow" : "bg-green/25")}>
      <p className="kicker text-[10px] text-pink-deep">Refund pesanan · {refund.status === "pending" ? "pending" : "sudah direfund"}</p>
      <p className="mt-1 font-display text-xl font-bold tabular-nums">{rupiah(refund.amount)}</p>
      {itemRefunds > 0 && <RefundBreakdown total={order.total} itemRefunds={itemRefunds} amount={refund.amount} />}
      {refund.status === "pending" && refund.needsCheck && <p className="mt-2 rounded-md border-2 border-ink bg-paper px-3 py-2 text-xs font-bold text-red-700">{REFUND_NEEDS_CHECK_MESSAGE}</p>}
      {refund.refundedAt && <p className="text-xs text-ink/60">Direfund {formatDate(refund.refundedAt)}{refund.refundedBy ? ` oleh ${refund.refundedBy}` : ""}{refund.note ? ` · ${refund.note}` : ""}</p>}
      {refund.status === "pending" && <RefundForm busy={busy === "refund"} onSubmit={(note, refundedAt) => run("refund", { action: "mark-refunded", note: note || undefined, refundedAt }, "Refund ditandai selesai")} />}
    </section>
  );
}

function ItemStockOutControls({ order, item }: { order: Order; item: OrderItem }) {
  const { products } = useStore();
  const { busy, run } = useAdminAction(order.id);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReplacementDraft>(EMPTY_REPLACEMENT);
  const [error, setError] = useState<string | null>(null);
  const so = item.stockOut;
  const closed = order.status === "cancelled" || order.status === "completed";
  const sh = item.shortage;

  if (!so && sh && sh.qty > 0) {
    const owed = shortageRefundAmount(item);
    return (
      <div className="mt-1" data-testid="admin-item-shortage">
        <p className="text-xs font-semibold text-pink-deep">Dapat {fulfilledQtyOf(item)} dari {item.qty} · {shortageHandling(item)}</p>
        {owed > 0 && <p className="text-xs font-semibold text-red-700">Refund kekurangan {rupiah(owed)} · {sh.status === "refunded" ? `sudah direfund${sh.refundedAt ? ` ${formatDate(sh.refundedAt)}` : ""}${sh.refundNote ? ` · ${sh.refundNote}` : ""}` : "pending"}</p>}
        {owed > 0 && sh.status === "pending" && <RefundForm busy={busy === "item-refunded"} onSubmit={(note, refundedAt) => run("item-refunded", { action: "mark-item-refunded", productId: item.productId, note: note || undefined, refundedAt }, "Refund kekurangan ditandai selesai")} />}
      </div>
    );
  }

  if (so?.action === "replace") {
    const adj = so.priceAdjustment;
    return (
      <div className="mt-1">
        <p className="text-xs font-semibold text-pink-deep">Habis · diganti dari {so.from.name}{so.from.price !== undefined && so.from.price !== item.price ? ` (${rupiah(so.from.price)} → ${rupiah(item.price)})` : ""}</p>
        {adj?.type === "pricier" && <p className="text-xs font-semibold">Lebih mahal {rupiah(adj.amount)} · jadi tagihan tambahan</p>}
        {adj?.type === "cheaper" && adj.resolution === "other" && <p className="text-xs font-semibold">Lebih murah {rupiah(adj.amount)} · sesuai kesepakatan: {adj.note}</p>}
        {adj?.type === "cheaper" && adj.resolution === "refund" && (
          <>
            <p className="text-xs font-semibold text-red-700">Lebih murah · refund selisih {rupiah(adj.amount)} · {adj.status === "refunded" ? `sudah direfund${adj.refundedAt ? ` ${formatDate(adj.refundedAt)}` : ""}${adj.refundNote ? ` · ${adj.refundNote}` : ""}` : "pending"}</p>
            {adj.status === "pending" && <RefundForm busy={busy === "item-refunded"} onSubmit={(note, refundedAt) => run("item-refunded", { action: "mark-item-refunded", productId: item.productId, note: note || undefined, refundedAt }, "Refund selisih ditandai selesai")} />}
          </>
        )}
      </div>
    );
  }
  if (so?.action === "refund") {
    return (
      <div className="mt-1">
        <p className="text-xs font-semibold text-red-700">Habis · refund item {rupiah(so.amount)} · {so.status === "refunded" ? `sudah direfund${so.refundedAt ? ` ${formatDate(so.refundedAt)}` : ""}${so.note ? ` · ${so.note}` : ""}` : "pending"}</p>
        {so.status === "pending" && <RefundForm busy={busy === "item-refunded"} onSubmit={(note, refundedAt) => run("item-refunded", { action: "mark-item-refunded", productId: item.productId, note: note || undefined, refundedAt }, "Refund item ditandai selesai")} />}
      </div>
    );
  }
  if (closed || typeof item.fulfilledQty === "number") return null;

  const options = products.filter((p) => p.restaurantId === item.restaurantId && p.id !== item.productId && !order.items.some((i) => i.productId === p.id));
  const replace = async () => {
    const draftError = replacementDraftError(draft, item.price, options);
    setError(draftError);
    if (draftError) return;
    const ok = await run("replace", { action: "replace-item", productId: item.productId, replacementId: draft.replacementId, resolution: draft.resolution || undefined, note: draft.note.trim() || undefined }, "Item diganti");
    if (ok) setOpen(false);
  };

  return (
    <div className="mt-1">
      <button type="button" className="text-xs font-semibold underline underline-offset-4" onClick={() => setOpen((v) => !v)}>
        {open ? "Batal" : "Tandai habis"}
      </button>
      {(open || stockAskOf(order, item.productId)) && order.status !== "pending-confirmation" && <StockAskControl order={order} item={item} />}
      {open && (
        <div className="mt-2 space-y-2 rounded-md border-2 border-dashed border-ink p-3">
          <p className="text-xs font-semibold">Ganti varian (harga awal {rupiah(item.price)} × {item.qty})</p>
          <ReplacementPicker candidates={options} itemPrice={item.price} qty={item.qty} value={draft} onChange={(next) => { setDraft(next); setError(null); }} />
          {error && <p className="text-xs font-medium text-red-700">{error}</p>}
          <button type="button" disabled={!draft.replacementId || !!busy} className="btn-dark btn-sm min-h-11" onClick={replace}>
            {busy === "replace" && <Loader2 className="size-4 animate-spin" />} Ganti varian
          </button>
          <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={async () => { if (await run("refund-item", { action: "refund-item", productId: item.productId }, "Refund item dicatat")) setOpen(false); }}>
            {busy === "refund-item" && <Loader2 className="size-4 animate-spin" />} Refund item {rupiah((item.price + item.jastipFee) * item.qty)}
          </button>
        </div>
      )}
    </div>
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

function AdminProofTools({ order }: { order: Order }) {
  const { adminUploadProof, notify } = useStore();
  const { busy: resetBusy, run } = useAdminAction(order.id);
  const [uploading, setUploading] = useState(false);
  if (adminProofBlock(order)) return null;
  const used = order.proofUploads ?? 0;
  const presigns = order.proofPresigns ?? 0;

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const status = await adminUploadProof(order.id, file);
      notify(status ? `Bukti dari WA dimasukin · pra-cek: ${status}` : "Bukti dari WA dimasukin. Pra-cek belum jalan, klik Cek ulang.");
    } catch (err) {
      notify(errorMessage(err, "Gagal upload bukti"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-4 space-y-2 border-t-2 border-dashed border-ink/30 pt-3">
      <div className="flex flex-wrap gap-2">
        <label className={cn("btn-dark btn-sm min-h-10 cursor-pointer", uploading && "pointer-events-none opacity-60")}>
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload bukti dari WA
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
        </label>
        <button type="button" disabled={!!resetBusy || (used === 0 && presigns === 0)} className="btn-ghost btn-sm min-h-11" onClick={() => run("reset-uploads", { action: "reset-proof-uploads" }, "Batas upload customer direset")}>
          {resetBusy === "reset-uploads" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Reset batas upload
        </button>
      </div>
      <p className="text-xs text-ink/55">Upload dari WA gak dihitung ke batas {MAX_PROOF_UPLOADS}x customer dan tetap dipra-cek Gemini. Customer udah upload {used}/{MAX_PROOF_UPLOADS} kali.</p>
    </div>
  );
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
          <button type="button" disabled={!!busy} className="btn-primary btn-sm min-h-11 !bg-green-deep" onClick={() => run("approve")}>
            {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Setujui, tandai lunas
          </button>
          <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => setRejecting((v) => !v)}>
            <X className="size-4" /> Tolak bukti
          </button>
          {order.proof && (
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => run("recheck")}>
              {busy === "recheck" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Cek ulang
            </button>
          )}
        </div>
      )}
      {awaiting && rejecting && (
        <div className="mt-3 space-y-2">
          <label htmlFor="reject-reason" className="label">Alasan penolakan (dilihat customer)</label>
          <textarea id="reject-reason" rows={2} maxLength={200} className="input py-2" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Nominal kurang Rp5.000, mohon transfer kekurangannya" />
          <button type="button" disabled={!!busy || reason.trim().length < 3} className="btn-dark btn-sm min-h-11" onClick={() => run("reject")}>
            {busy === "reject" && <Loader2 className="size-4 animate-spin" />} Kirim penolakan
          </button>
        </div>
      )}
    </section>
  );
}

const ANTRI_ACTION_LABEL: Partial<Record<AntriAction, string>> = { queueing: "Mulai antri", called: "Giliran dipanggil", done: "Selesai", forfeited: "Hangus", cancel: "Batalkan" };

function AntriStatusControls({ order, onCancel }: { order: Order; onCancel: () => void }) {
  const { adminOrderAction, notify } = useStore();
  const nowIso = useNowIso();
  const [busy, setBusy] = useState<AntriAction | null>(null);
  const actions = antriActions(order, nowIso).filter((a) => a !== "accept" && a !== "reject");
  const paid = order.paymentStatus === "paid";
  const run = async (action: AntriAction) => {
    if (action === "cancel") {
      if (window.confirm("Batalkan pesanan jasa antri ini?")) onCancel();
      return;
    }
    if (action === "forfeited" && !window.confirm("Tandai antrian hangus? Customer gak dapat refund.")) return;
    setBusy(action);
    try {
      await adminOrderAction(order.id, { action: "queue-status", queueStatus: action as QueueStatus });
      notify(`${order.id}: ${QUEUE_STATUS_LABEL[action as keyof typeof QUEUE_STATUS_LABEL]}`);
    } catch (err) {
      notify(errorMessage(err, "Gagal ganti status antri"));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div data-testid="antri-status-controls">
      <p className="label">Status jasa antri</p>
      <p className="font-display text-lg font-bold">{orderStatusLabel(order, nowIso)}</p>
      {actions.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {actions.map((a) => (
            <button key={a} type="button" disabled={!!busy || (a !== "forfeited" && a !== "cancel" && !paid)} className={cn("btn-sm min-h-11", a === "forfeited" || a === "cancel" ? "btn-ghost" : "btn-primary")} onClick={() => run(a)}>
              {busy === a && <Loader2 className="size-4 animate-spin" />} {ANTRI_ACTION_LABEL[a]}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-ink/60">Gak ada aksi status lagi buat tahap ini.</p>
      )}
      <AntriNotifyTools order={order} />
    </div>
  );
}
