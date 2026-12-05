"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ChevronRight, LogOut, MapPin, MessageCircle, Plus, ReceiptText, Settings, Store, Truck } from "lucide-react";
import { AddressCard, AddressForm, blankAddress } from "@/components/account/address-form";
import { OrderTimeline } from "@/components/account/order-timeline";
import { Modal } from "@/components/modal";
import { Avatar } from "@/components/shop/navbar";
import { EmptyState, OrderStatusBadge, PaymentMethodBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { cn, formatDate, formatDateTime, normalizePhone, paymentMethodLabel, rupiah, waLink } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Address, Order } from "@/lib/types";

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

function OrderCard({ order }: { order: Order }) {
  const restaurants = Array.from(new Set(order.items.map((i) => i.restaurantName)));
  const count = order.items.reduce((s, i) => s + i.qty, 0);
  return (
    <Link href={`/account/orders/${order.id}`} className="group block rounded-xl border-2 border-ink bg-paper p-4 transition hover:-translate-y-0.5 hover:shadow-hard sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-bold">{order.id}</p>
          <p className="text-xs text-ink/60">{formatDateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge value={order.status} id />
          <PaymentStatusBadge value={order.paymentStatus} id />
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold">
        <Store className="size-4 text-pink-deep" /> {restaurants.join(" · ")}
      </p>
      <p className="mt-1 line-clamp-1 text-sm text-ink/65">
        {order.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}
      </p>
      <div className="mt-3 flex items-end justify-between gap-3 border-t-2 border-dashed border-ink/20 pt-3">
        <div className="text-xs text-ink/60">
          <p>{count} item · {paymentMethodLabel(order.paymentMethod)}</p>
        </div>
        <p className="flex items-center gap-1 font-display text-lg font-bold tabular-nums">
          {rupiah(order.total)} <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
        </p>
      </div>
    </Link>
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

  if (!hydrated || !ordersReady) return <div className="h-[70vh]" />;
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
              <button type="button" onClick={() => setEditing(blankAddress(customer.name, customer.phone ?? ""))} className="btn-primary btn-sm min-h-10">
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
  if (!hydrated || !ordersReady) return <div className="h-[70vh]" />;
  if (!customer) return <LoginGate next="/account/orders" />;

  const mine = orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = mine.filter((o) =>
    tab === "all" ? true : tab === "ongoing" ? !["completed", "cancelled"].includes(o.status) : tab === "done" ? o.status === "completed" : o.status === "cancelled",
  );

  return (
    <div className="mx-auto max-w-4xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Link href="/account" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
        <ArrowLeft className="size-4" /> Akun saya
      </Link>
      <h1 className="display mt-2 text-5xl sm:text-6xl">Pesanan saya</h1>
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
          list.map((o) => <OrderCard key={o.id} order={o} />)
        )}
      </div>
      <p className="mt-8 text-center text-sm text-ink/60">
        Pesan tanpa akun? <Link href="/track" className="font-semibold underline underline-offset-4">Cek pakai Order ID</Link>
      </p>
    </div>
  );
}

export function AccountOrderDetail({ id }: { id: string }) {
  const { customer, hydrated, ordersReady, orders, batches } = useStore();
  if (!hydrated || !ordersReady) return <div className="h-[70vh]" />;
  if (!customer) return <LoginGate next={`/account/orders/${id}`} />;
  const order = orders.find((o) => o.id === id && o.customerId === customer.id);
  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Pesanan gak ketemu" body="Pesanan ini gak ada di akunmu." action={<Link href="/account/orders" className="btn-primary mt-2">Pesanan saya</Link>} />
      </div>
    );
  }
  const batch = batches.find((b) => b.id === order.batchId);
  const groups = Array.from(order.items.reduce((m, i) => m.set(i.restaurantName, [...(m.get(i.restaurantName) ?? []), i]), new Map<string, Order["items"]>()));
  const unpaid = order.paymentStatus === "unpaid" || order.paymentStatus === "rejected";

  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Link href="/account/orders" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
        <ArrowLeft className="size-4" /> Pesanan saya
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-4xl sm:text-5xl">{order.id}</h1>
          <p className="mt-1 text-sm text-ink/60">Dibuat {formatDateTime(order.createdAt)} · {batch ? batchLabel(batch) : ""}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge value={order.status} id />
          <PaymentStatusBadge value={order.paymentStatus} id />
        </div>
      </div>

      {unpaid && order.status !== "cancelled" && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border-2 border-ink bg-yellow p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold">{order.paymentStatus === "rejected" ? "Bukti bayar kamu ditolak. Cek lagi dan kirim ulang ya." : "Pesanan ini belum dibayar."}</p>
          <Link href={`/payment?order=${order.id}`} className="btn-primary btn-sm min-h-11">Bayar sekarang</Link>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
          <h2 className="mb-5 font-display text-xl font-bold">Status pesanan</h2>
          <OrderTimeline order={order} batch={batch} />
        </section>

        <div className="space-y-6">
          <section className="rounded-xl border-2 border-ink bg-paper p-5">
            <h2 className="font-display text-xl font-bold">Rincian</h2>
            <div className="mt-3 space-y-4">
              {groups.map(([rest, items]) => (
                <div key={rest}>
                  <p className="text-xs font-bold tracking-wider text-pink-deep uppercase">{rest}</p>
                  <ul className="mt-1 space-y-1 text-sm">
                    {items.map((i) => (
                      <li key={i.productId} className="flex justify-between gap-3">
                        <span>{i.qty}× {i.name}</span>
                        <span className="shrink-0 tabular-nums">{rupiah((i.price + i.jastipFee) * i.qty)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2">
              <SummaryRow label="Subtotal produk" value={rupiah(order.subtotal)} />
              <SummaryRow label="Fee jastip" value={rupiah(order.jastipTotal)} />
              <SummaryRow label="Ongkir" value={rupiah(order.deliveryFee)} />
              <SummaryRow label="Total bayar" value={rupiah(order.total)} strong />
            </div>
            <div className="mt-4 flex items-center justify-between gap-2 text-sm">
              <span className="text-ink/60">Metode bayar</span>
              <PaymentMethodBadge value={order.paymentMethod} />
            </div>
          </section>

          <section className="rounded-xl border-2 border-ink bg-yellow-soft p-5 text-ink">
            <p className="flex items-center gap-2 font-display font-bold"><Truck className="size-4 text-pink-deep" /> {order.delivery === "courier" ? "Dikirim" : "Ambil sendiri"}</p>
            {order.delivery === "courier" ? (
              <p className="mt-2 text-sm text-ink/80">
                {order.addressLabel && <strong className="text-ink">{order.addressLabel} · </strong>}
                {order.address}, {order.city}
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink/80">Titik dan jam ambil di Bandung dikonfirmasi admin via WhatsApp.</p>
            )}
            {order.courierTracking && <p className="mt-2 text-xs text-ink/60">Resi: {order.courierTracking}</p>}
          </section>

          <a href={waLink(`Halo admin Shop and Bite, aku mau tanya soal pesanan ${order.id}.`)} target="_blank" rel="noreferrer" className="btn-ghost w-full">
            <MessageCircle className="size-4" /> Tanya admin
          </a>
          <p className="text-center text-xs text-ink/50">Dipesan {formatDate(order.createdAt)}</p>
        </div>
      </div>
    </div>
  );
}
