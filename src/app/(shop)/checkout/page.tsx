"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowLeft, Lock, MapPin, Plus, Store, Truck } from "lucide-react";
import { AddressCard, AddressForm, blankAddress } from "@/components/account/address-form";
import { PaymentPicker } from "@/components/payment-picker";
import { VoucherBox, voucherKey, type AppliedVoucher } from "@/components/shop/voucher-box";
import { TermsModal } from "@/components/terms-modal";
import { EmptyState, SummaryRow } from "@/components/ui";
import { batchLabel, openBatches } from "@/lib/availability";
import { cartIssues } from "@/lib/cart-check";
import { formatFee } from "@/lib/fees";
import { SHIPPING_NOTE } from "@/lib/config";
import { cn, formatDateTime, formatDay, normalizePhone, rupiah } from "@/lib/format";
import { defaultPaymentMethod, paymentMethodAllowed } from "@/lib/payment-settings";
import { errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { batchOrderBlock } from "@/lib/catalog-data";
import { productBatchIssue } from "@/lib/batch-availability";
import { useNowIso } from "@/lib/use-mounted";
import type { Address, DeliveryMethod, PaymentMethod } from "@/lib/types";

type Errors = Partial<Record<"name" | "whatsapp" | "address" | "batch" | "cart" | "payment", string>>;

export default function CheckoutPage() {
  const router = useRouter();
  const { cartLines, cartTotals, batches, createOrder, hydrated, customer, saveAddress, updateProfile, boxRestaurantIds, paymentSettings } = useStore();
  const nowIso = useNowIso();
  const [name, setName] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliveryMethod>("courier");
  const [addressId, setAddressId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [batchChoice, setBatchChoice] = useState<string | null>(null);
  const [paymentChoice, setPayment] = useState<PaymentMethod | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null);

  if (!hydrated) return <div className="h-[70vh]" />;

  if (submitting) {
    return (
      <div className="grid h-[70vh] place-items-center">
        <p className="display animate-pulse text-3xl">Lagi bikin pesanan...</p>
      </div>
    );
  }

  if (cartLines.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Keranjang kosong" body="Tambahin menu dulu sebelum checkout ya." action={<Link href="/restaurants" className="btn-primary mt-2">Jelajahi resto</Link>} />
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="Masuk dulu yuk"
          body="Biar alamat dan riwayat pesananmu tersimpan, checkout butuh akun. Cukup sekali klik pakai Google."
          action={<Link href="/login?next=/checkout" className="btn-primary mt-2">Masuk dengan Google</Link>}
        />
      </div>
    );
  }

  const addresses = customer.addresses;
  const selectedAddress = addresses.find((a) => a.id === addressId) ?? addresses.find((a) => a.isDefault) ?? addresses[0];
  const nameValue = name ?? customer.name;
  const waValue = whatsapp ?? (customer.phone ? `0${customer.phone.slice(2)}` : selectedAddress ? `0${selectedAddress.phone.slice(2)}` : "");

  const open = openBatches(batches);
  const { unavailable, batchIds, mixed, rules } = cartIssues(cartLines, batches, boxRestaurantIds);
  const batchId = batchChoice ?? batchIds[0] ?? open[0]?.id ?? "";
  const batch = batches.find((b) => b.id === batchId);
  const batchBlock = batch && nowIso ? batchOrderBlock(batch, nowIso) : null;
  const voucherItems = cartLines.map((l) => ({ productId: l.productId, qty: l.qty }));
  const activeVoucher = voucher && voucher.key === voucherKey(batchId, voucherItems) ? voucher : null;
  const total = cartTotals.total - (activeVoucher?.discount ?? 0);
  const payment = paymentChoice && paymentMethodAllowed(paymentChoice, paymentSettings) ? paymentChoice : defaultPaymentMethod(paymentSettings);

  const groups = Array.from(
    cartLines.reduce((m, l) => m.set(l.product.restaurantId, [...(m.get(l.product.restaurantId) ?? []), l]), new Map<string, typeof cartLines>()),
  );

  const validate = () => {
    const e: Errors = {};
    if (nameValue.trim().length < 2) e.name = "Nama minimal 2 karakter.";
    if (!/^628\d{8,12}$/.test(normalizePhone(waValue))) e.whatsapp = "Masukin nomor WhatsApp aktif, contoh 0812xxxxxxx.";
    if (delivery === "courier" && !selectedAddress) e.address = "Pilih atau tambahin alamat pengiriman dulu ya.";
    if (!batch || batch.status !== "open") e.batch = "Pilih batch yang lagi buka.";
    else if (batchBlock) e.batch = batchBlock;
    else if (cartLines.some((l) => productBatchIssue(l.product, l.restaurant, batch, nowIso) !== null)) e.batch = "Ada menu yang gak tersedia di batch ini.";
    if (unavailable.length > 0 || mixed) e.cart = "Cek keranjang, ada menu yang gak bisa dipesan.";
    else if (rules.length > 0) e.cart = rules.map((r) => r.message).join(". ") + ".";
    if (!payment) e.payment = "Metode pembayaran belum tersedia. Chat admin dulu ya.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) {
      requestAnimationFrame(() => document.querySelector("[data-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    setTermsOpen(true);
  };

  const placeOrder = async () => {
    setTermsOpen(false);
    if (!validate() || !payment) return;
    setSubmitting(true);
    const phone = normalizePhone(waValue);
    if (!customer.phone) updateProfile({ phone });
    try {
      const id = await createOrder({
        customerName: nameValue.trim(),
        whatsapp: phone,
        delivery,
        address: delivery === "courier" ? selectedAddress : undefined,
        batchId,
        notes: notes.trim() || undefined,
        paymentMethod: payment,
        termsAccepted: true,
        voucherCode: activeVoucher?.code,
      });
      router.push(`/payment?order=${id}&new=1`);
    } catch (err) {
      setSubmitting(false);
      if (activeVoucher && /voucher/i.test(errorMessage(err, ""))) setVoucher(null);
      setErrors({ cart: errorMessage(err, "Gagal bikin pesanan. Coba lagi ya.") });
      requestAnimationFrame(() => document.querySelector("[data-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    }
  };

  const fieldError = (key: keyof Errors) =>
    errors[key] ? (
      <p data-error="true" className="mt-1.5 flex items-center gap-1 text-sm font-medium text-red-700">
        <AlertCircle className="size-4 shrink-0" /> {errors[key]}
      </p>
    ) : null;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Link href="/cart" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
        <ArrowLeft className="size-4" /> Balik ke keranjang
      </Link>
      <h1 className="display mt-2 text-6xl sm:text-7xl">Checkout</h1>

      <form onSubmit={submit} noValidate className="mt-8 grid gap-8 lg:grid-cols-[1fr_400px]">
        <div className="space-y-8">
          <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">01 · Data pemesan</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="name" className="label">Nama</label>
                <input id="name" className="input" autoComplete="name" value={nameValue} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
                {fieldError("name")}
              </div>
              <div>
                <label htmlFor="wa" className="label">Nomor WhatsApp</label>
                <input id="wa" className="input" inputMode="tel" autoComplete="tel" value={waValue} onChange={(e) => setWhatsapp(e.target.value)} aria-invalid={!!errors.whatsapp} placeholder="0812 3456 7890" />
                {fieldError("whatsapp")}
              </div>
            </div>
            <p className="mt-3 text-xs text-ink/55">Masuk sebagai {customer.email}</p>
          </fieldset>

          <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">02 · Pengiriman</legend>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Metode pengiriman">
              {[
                { v: "courier" as const, icon: Truck, title: "Dikirim", body: "Ongkir bayar langsung ke kurir" },
                { v: "pickup" as const, icon: Store, title: "Ambil sendiri", body: "Di Bandung, gratis" },
              ].map((o) => (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={delivery === o.v}
                  onClick={() => setDelivery(o.v)}
                  className={cn("flex min-h-24 flex-col items-start gap-1 rounded-lg border-2 border-ink p-4 text-left transition", delivery === o.v ? "bg-pink text-ink shadow-hard-pink" : "bg-cream hover:bg-pink-soft")}
                >
                  <o.icon className={cn("size-5", delivery === o.v && "text-pink-deep")} />
                  <span className="font-display font-bold">{o.title}</span>
                  <span className={cn("text-xs", delivery === o.v ? "text-ink/70" : "text-ink/60")}>{o.body}</span>
                </button>
              ))}
            </div>
            {delivery === "courier" ? (
              <div className="mt-5">
                <p className="mb-4 flex items-start gap-2 rounded-lg border-2 border-dashed border-ink px-3 py-2 text-sm">
                  <Truck className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {SHIPPING_NOTE}
                </p>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="label mb-0">Kirim ke alamat</p>
                  <Link href="/account#alamat" className="text-xs font-semibold underline underline-offset-4">Kelola alamat</Link>
                </div>
                {addresses.length === 0 ? (
                  <div className="grid-pink rounded-xl border-2 border-dashed border-ink p-5 text-center">
                    <p className="font-display font-bold">Belum ada alamat tersimpan</p>
                    <p className="mt-1 text-sm text-ink/70">Simpan sekali, next time tinggal pilih.</p>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {addresses.map((a) => (
                      <AddressCard key={a.id} address={a} selected={selectedAddress?.id === a.id} onSelect={() => setAddressId(a.id)} />
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => setEditing(blankAddress(customer.name, customer.phone ?? ""))} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-ink bg-cream text-sm font-bold hover:bg-pink-soft">
                  <Plus className="size-4" /> Tambah alamat baru
                </button>
                {fieldError("address")}
              </div>
            ) : (
              <div className="mt-5 flex gap-3 rounded-lg border-2 border-dashed border-ink p-4 text-sm">
                <MapPin className="size-5 shrink-0 text-pink-deep" />
                <p>Titik dan jam pengambilan di Bandung bakal dikonfirmasi admin lewat WhatsApp setelah hari belanja. Gak perlu isi alamat.</p>
              </div>
            )}
          </fieldset>

          <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">03 · Batch & catatan</legend>
            <label htmlFor="batch" className="label">Batch jastip</label>
            <select id="batch" className="input" value={batchId} onChange={(e) => setBatchChoice(e.target.value)} aria-invalid={!!errors.batch}>
              {open.length === 0 && <option value="">Belum ada batch yang buka</option>}
              {open.map((b) => (
                <option key={b.id} value={b.id}>{batchLabel(b)}</option>
              ))}
            </select>
            {batch && <p className="mt-2 text-sm text-ink/70">Deadline {formatDateTime(batch.deadline)} · belanja {formatDay(batch.shoppingDate)}</p>}
            {fieldError("batch")}
            <label htmlFor="notes" className="label mt-5">Catatan (opsional)</label>
            <textarea id="notes" rows={3} className="input py-3" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Varian rasa, request packing, dll." maxLength={300} />
          </fieldset>

          <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">04 · Metode pembayaran</legend>
            <PaymentPicker value={payment ?? { type: "bank", provider: "" }} settings={paymentSettings} onChange={setPayment} />
            {fieldError("payment")}
            <p className="mt-3 text-xs text-ink/60">Transfer bank atau QRIS. Setelah bayar, upload bukti bayar di halaman pesanan ya.</p>
          </fieldset>
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
            <p className="font-display text-xl font-bold uppercase">Ringkasan pesanan</p>
            <div className="mt-4 max-h-80 space-y-4 overflow-y-auto pr-1">
              {groups.map(([rid, lines]) => (
                <div key={rid}>
                  <p className="text-xs font-bold tracking-wider text-pink-deep uppercase">{lines[0].restaurant?.name}{boxRestaurantIds.includes(rid) && lines[0].restaurant?.feeRule?.boxMultiple ? " · pakai box" : ""}</p>
                  {rules.filter((r) => r.restaurantId === rid).map((r) => (
                    <p key={r.kind} className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-red-700"><AlertCircle className="size-3.5 shrink-0" /> {r.message}</p>
                  ))}
                  <ul className="mt-1.5 space-y-1.5">
                    {lines.map((l) => (
                      <li key={l.productId} className="flex justify-between gap-3 text-sm">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{l.product.name}</span>
                          <span className="text-xs text-ink/60">{l.qty} × ({rupiah(l.product.price)} + fee {formatFee(l.product.jastipFee, l.product.feeUnit)})</span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">{rupiah((l.product.price + l.product.jastipFee) * l.qty)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2.5">
              <SummaryRow label="Subtotal produk" value={rupiah(cartTotals.subtotal)} />
              <SummaryRow label="Total fee jastip" value={rupiah(cartTotals.jastip)} />
              {activeVoucher && <SummaryRow label={`Voucher ${activeVoucher.code}`} value={`−${rupiah(activeVoucher.discount)}`} />}
            </div>
            <div className="mt-4">
              <VoucherBox batchId={batchId} items={voucherItems} applied={voucher} onApply={setVoucher} />
            </div>
            <div className="my-4 border-t-2 border-ink" />
            <SummaryRow label="Total bayar" value={rupiah(total)} strong />
            {delivery === "courier" && <p className="mt-2 text-xs text-ink/60">{SHIPPING_NOTE}</p>}
            {fieldError("cart")}
            {batchBlock && <p className="mt-4 rounded-md border-2 border-ink bg-yellow px-3 py-2 text-sm font-semibold">{batchBlock}</p>}
            <button type="submit" disabled={!!batchBlock || submitting} className="btn-primary mt-5 min-h-14 w-full text-base disabled:cursor-not-allowed disabled:opacity-60">
              <Lock className="size-4" /> Buat pesanan
            </button>
            <p className="mt-3 text-center text-xs text-ink/60">Sebelum pesanan dibuat, kamu perlu baca dan setuju <Link href="/ketentuan" target="_blank" className="underline underline-offset-4">ketentuan jastip</Link>.</p>
          </div>
        </aside>
      </form>

      {termsOpen && <TermsModal open onClose={() => setTermsOpen(false)} onAccept={placeOrder} />}

      {editing && (
        <AddressForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(a) => {
            const saved = saveAddress(a);
            setAddressId(saved.id);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
