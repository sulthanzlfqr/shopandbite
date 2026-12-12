"use client";

import { TaxRows } from "@/components/tax-rows";
import { OrderRestaurantNote } from "@/components/order-restaurant-note";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ChevronRight, Loader2, LogOut, MapPin, MessageCircle, Pencil, Plus, ReceiptText, RotateCcw, Settings, Star, Store, Truck, XCircle } from "lucide-react";
import { AddressCard, AddressForm, blankAddress } from "@/components/account/address-form";
import { CancelRefundStatus, OrderTimeline } from "@/components/account/order-timeline";
import { ProofUpload } from "@/components/shop/proof-upload";
import { ProofReminderInline } from "@/components/shop/proof-reminder";
import { needsProofReminder } from "@/lib/proof/upload-flow";
import { ExtraChargePay } from "@/components/shop/extra-charge-pay";
import { fulfilledQtyOf, moneySummary, shortageRefundAmount } from "@/lib/price-adjust";
import { SHORTAGE_STATUS_LABEL, shortageHandling } from "@/lib/shortage";
import { antriStage, paymentNotice } from "@/lib/order-status";
import { modifierLabel } from "@/lib/modifiers";
import { ReorderModal } from "@/components/account/reorder-modal";
import { ReviewForm } from "@/components/shop/review-form";
import { CompleteOrderCard } from "@/components/account/complete-order";
import { RejoinQueue } from "@/components/account/rejoin-queue";
import { useOrderReviewed } from "@/lib/data/reviews";
import { canReorder } from "@/lib/reorder";
import { Modal } from "@/components/modal";
import { Avatar } from "@/components/shop/navbar";
import { CustomPlaceBadge, CustomPlaceInstagram, EmptyState, orderBadge, OrderStatusBadge, PaymentMethodBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { errorMessage } from "@/lib/api";
import { SHIPPING_NOTE } from "@/lib/config";
import { NAV } from "@/lib/navigation";
import { cn, formatDate, formatDateTime, normalizePhone, paymentMethodLabel, rupiah } from "@/lib/format";
import { confirmCopy, dadakanPaymentOpen, dadakanStage, scheduleText } from "@/lib/dadakan";
import { useNowIso } from "@/lib/use-mounted";
import { canEditOrder, canRequestCancel, lockedMessage, orderLocked } from "@/lib/order-rules";
import { useStore } from "@/lib/store";
import type { Address, Order } from "@/lib/types";
import { useWaLink } from "@/lib/use-wa";
import { customerTemplateFor } from "@/lib/wa-templates";
import { Celebrate, PageSkeleton } from "@/components/motion";

function LoginGate({ next }: { next: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20">
      <EmptyState
        title="Masuk dulu yuk"
        body="Halaman ini butuh akun. Masuk pakai Google cuma sekali klik."
        action={<Link href={`/login?next=${encodeURIComponent(next)}`} className="btn-primary mt-2">Masuk dengan Google</Link>}
      />
    </div>
  );
}

function OrderCard({ order, onReorder }: { order: Order; onReorder?: () => void }) {
  const restaurants = order.queue ? [order.queue.placeName] : Array.from(new Set(order.items.map((i) => i.restaurantName)));
  const count = order.items.reduce((s, i) => s + i.qty, 0);
  const lines = order.queue
    ? [`Jasa antri ${formatDate(order.queue.date)} · ${order.queue.people} orang`, ...order.queue.preOrder.map((l) => `${l.qty}× ${l.name}`)].join(", ")
    : order.items.map((i) => `${i.qty}× ${i.name}`).join(", ");
  const card = (
    <Link href={`/account/orders/${order.id}`} className="group block rounded-xl border-2 border-ink bg-paper p-4 transition hover:-translate-y-0.5 hover:shadow-hard sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-bold">{order.id}</p>
          <p className="text-xs text-ink/60">{formatDateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge order={order} />
          <PaymentStatusBadge value={order.paymentStatus} />
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold">
        <Store className="size-4 text-pink-deep" /> {restaurants.join(" · ")}
      </p>
      <p className="mt-1 line-clamp-1 text-sm text-ink/65">
        {lines}
      </p>
      <div className="mt-3 flex items-end justify-between gap-3 border-t-2 border-dashed border-ink/20 pt-3">
        <div className="text-xs text-ink/60">
          <p>{order.queue ? `${order.queue.people} orang · datang ${order.queue.arrivalTime}` : `${count} item`} · {paymentMethodLabel(order.paymentMethod)}</p>
        </div>
        <p className="flex items-center gap-1 font-display text-lg font-bold tabular-nums">
          {rupiah(order.total)} <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
        </p>
      </div>
    </Link>
  );
  const reorder = !!onReorder && canReorder(order);
  const remind = needsProofReminder(order);
  if (!reorder && !remind) return card;
  return (
    <div className="space-y-2">
      {card}
      <ProofReminderInline order={order} />
      {reorder && (
        <button type="button" onClick={onReorder} className="btn-ghost btn-sm min-h-11 w-full">
          <RotateCcw className="size-4" /> Pesan lagi
        </button>
      )}
    </div>
  );
}

export function AccountPage() {
  const router = useRouter();
  const { customer, hydrated, ordersReady, orders, saveAddress, deleteAddress, setDefaultAddress, updateProfile, signOut, notify } = useStore();
  const [editing, setEditing] = useState<Address | null>(null);
  const [confirmDel, setConfirmDel] = useState<Address | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  if (!hydrated || !ordersReady) return <PageSkeleton />;
  if (!customer) return <LoginGate next="/account" />;

  const mine = orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ongoing = mine.filter((o) => !["completed", "cancelled"].includes(o.status));
  const nameValue = name ?? customer.name;
  const phoneValue = phone ?? (customer.phone ? `0${customer.phone.slice(2)}` : "");
  const dirty = nameValue !== customer.name || phoneValue !== (customer.phone ? `0${customer.phone.slice(2)}` : "");

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameValue.trim().length < 2) return setProfileError("Nama minimal 2 karakter");
    if (phoneValue && !/^628\d{8,12}$/.test(normalizePhone(phoneValue))) return setProfileError("Nomor WhatsApp belum valid");
    setProfileError(null);
    updateProfile({ name: nameValue.trim(), phone: phoneValue ? normalizePhone(phoneValue) : undefined });
    setName(null);
    setPhone(null);
    notify("Profil disimpan");
  };

  const logout = async () => {
    await signOut();
    router.push("/");
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <section className="grid-pink flex flex-col gap-5 rounded-2xl border-2 border-ink p-5 shadow-hard sm:flex-row sm:items-center sm:p-7">
        <Avatar name={customer.name} className="size-20 text-2xl" />
        <div className="min-w-0 flex-1">
          <p className="kicker text-pink-deep">Akun saya</p>
          <h1 className="display mt-1 truncate text-4xl sm:text-5xl">Halo, {customer.name.split(" ")[0]}!</h1>
          <p className="mt-1 truncate text-sm text-ink/70">{customer.email} · masuk via Google</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            [String(mine.length), "Pesanan"],
            [String(ongoing.length), "Berjalan"],
            [String(customer.addresses.length), "Alamat"],
          ].map(([n, l]) => (
            <div key={l} className="rounded-lg border-2 border-ink bg-cream px-3 py-2">
              <p className="font-display text-2xl font-bold">{n}</p>
              <p className="text-[10px] font-bold uppercase">{l}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-8">
          <section>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-2xl font-bold"><ReceiptText className="size-5 text-pink-deep" /> Pesanan terakhir</h2>
              <Link href="/account/orders" className="text-sm font-semibold underline underline-offset-4">Lihat semua</Link>
            </div>
            {mine.length === 0 ? (
              <EmptyState title="Belum ada pesanan" body="Yuk mulai jajan dari tempat favorit." action={<Link href="/restaurants" className="btn-primary mt-2">Jelajahi resto</Link>} />
            ) : (
              <div className="space-y-3">
                {mine.slice(0, 3).map((o) => <OrderCard key={o.id} order={o} />)}
              </div>
            )}
          </section>

          <section id="alamat" className="scroll-mt-28">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-2xl font-bold"><MapPin className="size-5 text-pink-deep" /> Alamat tersimpan</h2>
              <button type="button" onClick={() => setEditing(blankAddress(customer.name, customer.phone ?? ""))} className="btn-primary btn-sm min-h-11">
                <Plus className="size-4" /> Tambah
              </button>
            </div>
            {customer.addresses.length === 0 ? (
              <EmptyState title="Belum ada alamat" body="Simpan alamat rumah, kantor, atau kos biar checkout makin cepat." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {customer.addresses.map((a) => (
                  <AddressCard key={a.id} address={a} onEdit={() => setEditing(a)} onDelete={() => setConfirmDel(a)} onDefault={() => setDefaultAddress(a.id)} />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border-2 border-ink bg-paper p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold"><Settings className="size-5 text-pink-deep" /> Pengaturan akun</h2>
            <form onSubmit={saveProfile} className="mt-4 space-y-4">
              <div>
                <label className="label" htmlFor="pf-name">Nama</label>
                <input id="pf-name" className="input" value={nameValue} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="pf-email">Email</label>
                <input id="pf-email" className="input bg-cream text-ink/60" value={customer.email} readOnly />
                <p className="mt-1 text-xs text-ink/50">Email ikut akun Google, gak bisa diubah di sini.</p>
              </div>
              <div>
                <label className="label" htmlFor="pf-phone">Nomor WhatsApp</label>
                <input id="pf-phone" className="input" inputMode="tel" value={phoneValue} onChange={(e) => setPhone(e.target.value)} placeholder="0812 3456 7890" />
              </div>
              {profileError && <p className="text-sm font-medium text-red-700">{profileError}</p>}
              <button type="submit" disabled={!dirty} className="btn-dark w-full">Simpan perubahan</button>
            </form>
          </section>
          <button type="button" onClick={logout} className="btn-ghost w-full">
            <LogOut className="size-4" /> Keluar
          </button>
        </aside>
      </div>

      {editing && (
        <AddressForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(a) => {
            saveAddress(a);
            notify(a.id ? "Alamat diperbarui" : "Alamat ditambahkan");
            setEditing(null);
          }}
        />
      )}
      <Modal
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        title="Hapus alamat?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirmDel(null)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600" onClick={() => { if (confirmDel) { deleteAddress(confirmDel.id); notify("Alamat dihapus"); } setConfirmDel(null); }}>Ya, hapus</button>
          </div>
        }
      >
        <p className="text-sm">Alamat <strong>{confirmDel?.label}</strong> bakal dihapus dari akunmu. Pesanan lama tetap aman.</p>
      </Modal>
    </div>
  );
}

const TABS = [
  { key: "all", label: "Semua" },
  { key: "ongoing", label: "Berjalan" },
  { key: "done", label: "Selesai" },
  { key: "cancelled", label: "Dibatalkan" },
] as const;

export function AccountOrdersPage() {
  const { customer, hydrated, ordersReady, orders } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [reorder, setReorder] = useState<Order | null>(null);
  if (!hydrated || !ordersReady) return <PageSkeleton />;
  if (!customer) return <LoginGate next="/account/orders" />;

  const mine = orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = mine.filter((o) =>
    tab === "all" ? true : tab === "ongoing" ? !["completed", "cancelled"].includes(o.status) : tab === "done" ? o.status === "completed" : o.status === "cancelled",
  );

  return (
    <div className="mx-auto max-w-4xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Link href="/account" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
        <ArrowLeft className="size-4" /> {NAV.account.label}
      </Link>
      <h1 className="display mt-2 text-5xl sm:text-6xl">{NAV.orders.label}</h1>
      <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto">
        {TABS.map((t) => {
          const n = mine.filter((o) => (t.key === "all" ? true : t.key === "ongoing" ? !["completed", "cancelled"].includes(o.status) : t.key === "done" ? o.status === "completed" : o.status === "cancelled")).length;
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={cn("min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold", tab === t.key ? "bg-pink text-ink" : "bg-paper hover:bg-pink-soft")}>
              {t.label} <span className="opacity-60">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-6 space-y-3">
        {list.length === 0 ? (
          <EmptyState title="Belum ada di sini" body={tab === "all" ? "Kamu belum pernah pesan. Yuk mulai jajan!" : "Gak ada pesanan di kategori ini."} action={tab === "all" ? <Link href="/restaurants" className="btn-primary mt-2">Jelajahi resto</Link> : undefined} />
        ) : (
          list.map((o) => <OrderCard key={o.id} order={o} onReorder={() => setReorder(o)} />)
        )}
      </div>
      {reorder && <ReorderModal order={reorder} onClose={() => setReorder(null)} />}
    </div>
  );
}

function ItemChange({ item }: { item: Order["items"][number] }) {
  const so = item.stockOut;
  const sh = item.shortage;
  if (!so && sh && sh.qty > 0) {
    return (
      <span data-testid="item-shortage" className="block text-xs font-semibold text-pink-deep">
        Dapat {fulfilledQtyOf(item)} dari {item.qty} · {shortageHandling(item)}
        {shortageRefundAmount(item) > 0 && ` · ${SHORTAGE_STATUS_LABEL[sh.status]}${sh.refundedAt ? ` ${formatDate(sh.refundedAt)}` : ""}`}
      </span>
    );
  }
  if (!so) return null;
  if (so.action === "replace") {
    const adj = so.priceAdjustment;
    return (
      <span className="block text-xs font-semibold text-pink-deep">
        Stok habis, diganti dari {so.from.name}
        {!adj && " (harga sama)"}
        {adj?.type === "pricier" && ` · lebih mahal ${rupiah(adj.amount)}, jadi kekurangan bayar`}
        {adj?.type === "cheaper" && adj.resolution === "refund" && ` · lebih murah, selisih ${rupiah(adj.amount)} ${adj.status === "refunded" ? `udah direfund${adj.refundedAt ? ` ${formatDate(adj.refundedAt)}` : ""}` : "direfund"}`}
        {adj?.type === "cheaper" && adj.resolution === "other" && ` · lebih murah ${rupiah(adj.amount)}, ${adj.note}`}
      </span>
    );
  }
  return (
    <span className="block text-xs font-semibold text-red-700">
      Stok habis · refund {rupiah(so.amount)} {so.status === "refunded" ? `udah ditransfer${so.refundedAt ? ` ${formatDate(so.refundedAt)}` : ""}` : "lagi diproses"}
    </span>
  );
}

function CustomerMoneySummary({ order }: { order: Order }) {
  const m = moneySummary(order);
  if (!m.hasChanges) return null;
  return (
    <div className="mt-3 space-y-1.5 rounded-lg border-2 border-dashed border-ink/50 bg-cream p-3 text-sm">
      <SummaryRow label="Total awal" value={rupiah(m.total)} />
      {m.diff !== 0 && <SummaryRow label="Selisih ganti varian" value={`${m.diff > 0 ? "+" : "−"}${rupiah(Math.abs(m.diff))}`} />}
      {m.extraBilled > 0 && <SummaryRow label={m.extraOutstanding ? `Tagihan tambahan (kurang ${rupiah(m.extraOutstanding)})` : "Tagihan tambahan (lunas)"} value={rupiah(m.extraBilled)} />}
      {m.extraWaived > 0 && <SummaryRow label="Dibebaskan admin" value={rupiah(m.extraWaived)} />}
      {m.refunds > 0 && <SummaryRow label="Refund ke kamu" value={`−${rupiah(m.refunds)}`} />}
    </div>
  );
}

function CancelRequestModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const waHref = useWaLink();
  const { requestCancel, notify } = useStore();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (reason.trim().length < 5) return setError("Tulis alasan pembatalan minimal 5 karakter ya.");
    setBusy(true);
    try {
      await requestCancel(order.id, reason.trim());
      notify("Pengajuan pembatalan terkirim");
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal mengirim pengajuan. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Ajukan pembatalan"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={busy} onClick={submit}>
            {busy && <Loader2 className="size-4 animate-spin" />} Kirim pengajuan
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="font-semibold">Chat admin dulu ya buat konfirmasi pembatalan</p>
        <a href={waHref("c-cancel-request", order, reason.trim() ? { alasan: reason.trim() } : undefined)} target="_blank" rel="noreferrer" className="btn-primary btn-sm min-h-11 !bg-green">
          <MessageCircle className="size-4" /> Chat admin via WhatsApp
        </a>
        <div>
          <label htmlFor="cancel-reason" className="label">Alasan pembatalan</label>
          <textarea id="cancel-reason" rows={3} maxLength={300} className="input py-3" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: salah pilih menu" />
        </div>
        <p className="text-xs text-ink/60">Status pesanan belum berubah sampai admin setuju. Kalau udah bayar, refund diproses manual setelah disetujui.</p>
        {error && <p className="font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

function EditOrderModal({ order, addresses, onClose }: { order: Order; addresses: Address[]; onClose: () => void }) {
  const { editOrder, notify } = useStore();
  const [notes, setNotes] = useState(order.notes ?? "");
  const [addressId, setAddressId] = useState(order.addressId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const patch: { notes?: string; addressId?: string } = {};
    if (notes.trim() !== (order.notes ?? "")) patch.notes = notes.trim();
    if (order.delivery === "courier" && addressId && addressId !== order.addressId) patch.addressId = addressId;
    if (!Object.keys(patch).length) return onClose();
    setBusy(true);
    try {
      await editOrder(order.id, patch);
      notify("Pesanan diperbarui");
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan perubahan. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Ubah pesanan"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={busy} onClick={submit}>
            {busy && <Loader2 className="size-4 animate-spin" />} Simpan
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {order.delivery === "courier" && (
          <div>
            <label htmlFor="edit-address" className="label">Alamat pengiriman</label>
            <select id="edit-address" className="input" value={addressId} onChange={(e) => setAddressId(e.target.value)}>
              {!addresses.some((a) => a.id === addressId) && <option value={addressId}>{order.addressLabel ?? "Alamat saat ini"}</option>}
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>{a.label} · {a.address}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="edit-notes" className="label">Catatan</label>
          <textarea id="edit-notes" rows={3} maxLength={300} className="input py-3" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <p className="text-xs text-ink/60">Mau nambah menu? Buat pesanan baru terpisah, terus konfirmasi ke admin ya. Setelah pesanan masuk tahap belanja, pesanan gak bisa diubah lagi.</p>
        {error && <p className="font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

export function AccountOrderDetail({ id }: { id: string }) {
  const waHref = useWaLink();
  const { customer, hydrated, ordersReady, orders, batches, paymentSettings, restaurants, notify } = useStore();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const found = customer ? orders.find((o) => o.id === id && o.customerId === customer.id) : undefined;
  const review = useOrderReviewed(id, found?.status === "completed");
  const nowIso = useNowIso();
  if (!hydrated || !ordersReady) return <PageSkeleton />;
  if (!customer) return <LoginGate next={`/account/orders/${id}`} />;
  const order = found;
  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Pesanan gak ketemu" body="Pesanan ini gak ada di akunmu." action={<Link href="/account/orders" className="btn-primary mt-2">{NAV.orders.label}</Link>} />
      </div>
    );
  }
  const batch = batches.find((b) => b.id === order.batchId);
  const groups = Array.from(order.items.reduce((m, i) => m.set(i.restaurantName, [...(m.get(i.restaurantName) ?? []), i]), new Map<string, Order["items"]>()));
  const stage = dadakanStage(order, nowIso);
  const copy = confirmCopy(order);
  const payable = dadakanPaymentOpen(order);
  const unpaid = payable && (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected");
  const notice = paymentNotice(order, copy.acceptedTitle, copy.accepted, nowIso);
  const queueStage = order.queue ? antriStage(order, nowIso) : null;
  const editable = canEditOrder(order);
  const cancellable = canRequestCancel(order);

  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Celebrate orderId={order.id} />
      <Link href="/account/orders" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
        <ArrowLeft className="size-4" /> {NAV.orders.label}
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl sm:text-5xl">{order.id}</h1>
          <p className="mt-1 text-sm text-ink/60">Dibuat {formatDateTime(order.createdAt)} · {scheduleText(order) || (batch ? batchLabel(batch) : "")}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge order={order} nowIso={nowIso} />
          <PaymentStatusBadge value={order.paymentStatus} />
        </div>
      </div>

      {unpaid && order.status !== "cancelled" && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border-2 border-ink bg-yellow p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold">{order.paymentStatus === "rejected" ? "Bukti bayar kamu ditolak. Cek lagi dan upload ulang ya." : "Pesanan ini belum dibayar."}</p>
          <Link href={`/payment?order=${order.id}`} className="btn-primary btn-sm min-h-11">Bayar sekarang</Link>
        </div>
      )}
      {order.status !== "cancelled" && payable && <div id="kirim-bukti" className="scroll-mt-24"><ProofUpload order={order} className="mt-6" /></div>}

      {stage === "pending" && (
        <div className="mt-6 rounded-xl border-2 border-ink bg-yellow p-4">
          <p className="font-display text-lg font-bold">Nunggu konfirmasi admin</p>
          <p className="mt-1 text-sm">
            {copy.pending}
            {order.confirmation?.expiresAt ? ` Batas konfirmasi ${formatDateTime(order.confirmation.expiresAt)}.` : ""}
          </p>
          <a href={waHref("c-ask-flex", order)} target="_blank" rel="noreferrer" className="btn-primary btn-sm mt-3 min-h-11 !bg-green">
            <MessageCircle className="size-4" /> Chat admin di WhatsApp
          </a>
        </div>
      )}
      {notice && (
        <div data-testid="payment-notice" data-kind={notice.kind} className={cn("mt-6 rounded-xl border-2 border-ink p-4 text-sm", notice.kind === "pay" ? "bg-green/30" : notice.kind === "verifying" ? "bg-yellow/50" : "bg-paper")}>
          <p className="font-display text-lg font-bold">{notice.title}</p>
          <p className="mt-1">{notice.body}</p>
        </div>
      )}
      {(stage === "rejected" || stage === "expired") && (
        <div className="mt-6 rounded-xl border-2 border-ink bg-pink-soft p-4 text-sm">
          <p className="font-display text-lg font-bold">{stage === "expired" ? copy.expiredTitle : copy.rejectedTitle}</p>
          <p className="mt-1">{stage === "expired" ? "Admin belum sempat konfirmasi sampai batas waktunya, jadi order ini dibatalkan." : `Alasan: ${order.confirmation?.note ?? "-"}`}</p>
          <button type="button" onClick={() => setReorderOpen(true)} className="btn-primary btn-sm mt-3 min-h-11">
            <RotateCcw className="size-4" /> Pesan lagi
          </button>
        </div>
      )}

      {order.queue && order.status !== "cancelled" && (
        <section className="mt-6 rounded-xl border-2 border-ink bg-paper p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">{order.queue.placeName} <CustomPlaceBadge queue={order.queue} /></p>
            <span data-testid="queue-status" className={cn("rounded-full border-2 border-ink px-3 py-1 text-xs font-bold", queueStage === "called" ? "bg-yellow" : queueStage === "forfeited" ? "bg-red-100" : queueStage === "done" ? "bg-green/40" : "bg-pink-soft")}>{orderBadge(order, nowIso).label}</span>
          </div>
          <CustomPlaceInstagram queue={order.queue} />
          <p className="mt-1 text-sm">{formatDate(order.queue.date)} · datang {order.queue.arrivalTime} · {order.queue.people} orang · atas nama <strong>{order.queue.queueName}</strong></p>
          {order.queue.preOrder.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {order.queue.preOrder.map((l, i) => (
                <li key={i}>{l.qty}× {l.name}{l.modifiers.length ? <span className="text-ink/60"> · {modifierLabel(l.modifiers)}</span> : null}</li>
              ))}
            </ul>
          )}
          {order.queue.status === "called" && <p className="mt-2 rounded-md bg-yellow px-3 py-2 text-sm font-semibold">Giliranmu dipanggil! Segera datang ya, antrian bisa hangus kalau kamu belum ada.</p>}
          <RejoinQueue order={order} minutes={paymentSettings.antri.rejoinMinutes} />
          <a href={waHref("c-antri", order)} target="_blank" rel="noreferrer" className="btn-primary btn-sm mt-3 min-h-11 !bg-green">
            <MessageCircle className="size-4" /> Chat admin di WhatsApp
          </a>
        </section>
      )}
      <ExtraChargePay order={order} className="mt-6" />
      <div className="mt-6 empty:hidden"><CompleteOrderCard order={order} autoCompleteDays={paymentSettings.autoCompleteDays} nowIso={nowIso} onReview={() => setReviewOpen(true)} /></div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="space-y-5 rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold">Status pesanan</h2>
          <CancelRefundStatus order={order} nowIso={nowIso} />
          <OrderTimeline order={order} batch={batch} nowIso={nowIso} proofAnchor="kirim-bukti" animated />
        </section>

        <div className="space-y-6">
          <section className="rounded-xl border-2 border-ink bg-paper p-5">
            <h2 className="font-display text-xl font-bold">Rincian</h2>
            <div className="mt-3 space-y-4">
              {groups.map(([rest, items]) => (
                <div key={rest}>
                  <p className="text-xs font-bold tracking-wider text-pink-deep uppercase">{rest}</p>
                  <ul className="mt-1 space-y-1.5 text-sm">
                    {items.map((i) => (
                      <li key={i.productId} className="flex justify-between gap-3">
                        <span className="min-w-0">
                          <span className={cn(i.stockOut?.action === "refund" && "line-through")}>{i.qty}× {i.name}</span>
                          {i.modifiers?.length ? <span className="block text-xs text-ink/60">{modifierLabel(i.modifiers)}</span> : null}
                          <ItemChange item={i} />
                        </span>
                        <span className="shrink-0 tabular-nums">{rupiah((i.price + i.jastipFee) * i.qty)}</span>
                      </li>
                    ))}
                  </ul>
                  <OrderRestaurantNote note={order.restaurantNotes?.[items[0]?.restaurantId ?? ""]} restaurant={rest} />
                </div>
              ))}
            </div>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2">
              {!order.queue && <SummaryRow label="Subtotal produk" value={rupiah(order.subtotal)} />}
              <TaxRows order={order} fallbackName={order.queue?.placeName} />
              {!order.queue && <SummaryRow label="Biaya jasa" value={rupiah(order.jastipTotal)} />}
              {!!order.priorityFee && <SummaryRow label="Biaya prioritas" value={rupiah(order.priorityFee)} />}
              {order.queue && <SummaryRow label={`Jasa antri (${order.queue.people} orang, ${order.queue.weekend ? "weekend/tanggal merah" : "weekday"})`} value={rupiah(order.queueFee ?? 0)} />}
              {order.queue && order.queue.preOrderTotal > 0 && <SummaryRow label="Pre-order makanan" value={rupiah(order.queue.preOrderTotal)} />}

              {order.voucher && <SummaryRow label={`Voucher ${order.voucher.code}`} value={`−${rupiah(order.voucher.discount)}`} />}
              {order.deliveryFee > 0 && <SummaryRow label="Ongkir (pesanan lama)" value={rupiah(order.deliveryFee)} />}
              <SummaryRow label="Total bayar" value={rupiah(order.total)} strong />
            </div>
            <CustomerMoneySummary order={order} />
            <div className="mt-4 flex items-center justify-between gap-2 text-sm">
              <span className="text-ink/60">Metode bayar</span>
              <PaymentMethodBadge value={order.paymentMethod} label={paymentMethodLabel(order.paymentMethod, paymentSettings.bankAccounts)} />
            </div>
          </section>

          {!order.queue && (
          <section className="rounded-xl border-2 border-ink bg-yellow-soft p-5 text-ink">
            <p className="flex items-center gap-2 font-display font-bold"><Truck className="size-4 text-pink-deep" /> {order.delivery === "courier" ? "Dikirim" : "Ambil sendiri"}</p>
            {order.delivery === "courier" ? (
              <>
                <p className="mt-2 text-sm text-ink/80">
                  {order.addressLabel && <strong className="text-ink">{order.addressLabel} · </strong>}
                  {order.address}, {order.city}
                </p>
                <p className="mt-2 text-xs text-ink/70">{SHIPPING_NOTE}</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink/80">Titik dan jam ambil di Bandung dikonfirmasi admin via WhatsApp.</p>
            )}
            {order.notes && <p className="mt-2 text-sm text-ink/80">Catatan: {order.notes}</p>}
            {order.courierTracking && <p className="mt-2 text-xs text-ink/60">Resi: {order.courierTracking}</p>}
          </section>
          )}

          <div className="space-y-2">
            {order.status === "completed" && !review.loading && (
              review.reviewed ? (
                <p className="rounded-lg border-2 border-dashed border-ink px-3 py-2 text-center text-sm">Makasih udah kasih ulasan buat pesanan ini!</p>
              ) : (
                <button type="button" onClick={() => setReviewOpen(true)} className="btn-primary w-full">
                  <Star className="size-4" /> Kasih ulasan
                </button>
              )
            )}
            {!order.queue && canReorder(order) && stage !== "rejected" && stage !== "expired" && (
              <button type="button" onClick={() => setReorderOpen(true)} className="btn-ghost w-full">
                <RotateCcw className="size-4" /> Pesan lagi
              </button>
            )}
            {editable && !order.queue && (
              <button type="button" onClick={() => setEditOpen(true)} className="btn-ghost w-full">
                <Pencil className="size-4" /> Ubah alamat atau catatan
              </button>
            )}
            {cancellable && (
              <button type="button" onClick={() => setCancelOpen(true)} className="btn-ghost w-full hover:!bg-red-100">
                <XCircle className="size-4" /> Ajukan pembatalan
              </button>
            )}
            {orderLocked(order) && <p className="text-center text-xs text-ink/55">{lockedMessage(order)}</p>}
            <a href={waHref(customerTemplateFor(order), order)} target="_blank" rel="noreferrer" className="btn-ghost w-full">
              <MessageCircle className="size-4" /> Tanya admin
            </a>
          </div>
          <p className="text-center text-xs text-ink/50">Dipesan {formatDate(order.createdAt)}</p>
        </div>
      </div>

      {cancelOpen && <CancelRequestModal order={order} onClose={() => setCancelOpen(false)} />}
      {editOpen && <EditOrderModal order={order} addresses={customer.addresses} onClose={() => setEditOpen(false)} />}
      {reorderOpen && <ReorderModal order={order} onClose={() => setReorderOpen(false)} />}
      {reviewOpen && (
        <Modal open onClose={() => setReviewOpen(false)} title="Kasih ulasan">
          <ReviewForm
            target={{ source: "order", orderId: order.id }}
            fullName={customer.name}
            restaurants={restaurants.filter((r) => order.restaurantIds.includes(r.id))}
            defaultRestaurantId={order.restaurantIds.length === 1 ? order.restaurantIds[0] : undefined}
            onDone={() => {
              setReviewOpen(false);
              review.markReviewed();
              notify("Ulasan terkirim! Bakal tampil setelah dicek admin.");
            }}
          />
        </Modal>
      )}
    </div>
  );
}
