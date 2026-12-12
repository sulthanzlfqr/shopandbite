"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowLeft, CalendarDays, Lock, MapPin, Plus, Rocket, Store, Trash2, Truck, Zap } from "lucide-react";
import { AddressCard, AddressForm, blankAddress } from "@/components/account/address-form";
import { PaymentPicker } from "@/components/payment-picker";
import { VoucherBox, voucherKey, type AppliedVoucher } from "@/components/shop/voucher-box";
import { TermsModal } from "@/components/terms-modal";
import { EmptyState, SummaryRow } from "@/components/ui";
import { cartIssues } from "@/lib/cart-check";
import { formatFee } from "@/lib/fees";
import { selectionExtra } from "@/lib/modifiers";
import { groupHint, groupRateText, orderTotal } from "@/lib/pricing";
import { ratePercent } from "@/lib/tax";
import { SHIPPING_NOTE } from "@/lib/config";
import { cn, formatDateTime, formatDay, normalizePhone, rupiah } from "@/lib/format";
import { joinBatchText } from "@/lib/batch-status";
import { defaultPaymentMethod, flexibleOrdering, paymentMethodAllowed } from "@/lib/payment-settings";
import { closedMessage, deliverByError, deliverByRange, isLocalDateTime, prioritasInfo, restaurantWindowCheck } from "@/lib/prioritas";
import { errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { batchOrderBlock } from "@/lib/catalog-data";
import { BATCH_ISSUE_MESSAGE, checkoutPlan } from "@/lib/batch-availability";
import { DADAKAN_INFO, dadakanDateRange, requestedDateError } from "@/lib/dadakan";
import { orderChoice, orderChoiceSummary } from "@/lib/order-choices";
import { useNowIso } from "@/lib/use-mounted";
import { BatchDeadlineText } from "@/components/shop/batch-deadline";
import { RestaurantNoteField } from "@/components/shop/restaurant-note-field";
import type { Address, DeliveryMethod, OrderType, PaymentMethod } from "@/lib/types";
import { markCelebrate, sessionStore } from "@/lib/motion-utils";
import { PageSkeleton } from "@/components/motion";

type Errors = Partial<Record<"name" | "whatsapp" | "address" | "batch" | "cart" | "payment", string>>;

export default function CheckoutPage() {
  const router = useRouter();
  const { cartLines, cartTotals, batches, createOrder, hydrated, customer, saveAddress, updateProfile, boxRestaurantIds, paymentSettings, removeFromCart } = useStore();
  const nowIso = useNowIso();
  const [name, setName] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliveryMethod>("courier");
  const [addressId, setAddressId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [batchChoice, setBatchChoice] = useState<string | null>(null);
  const [typeChoice, setTypeChoice] = useState<OrderType | null>(null);
  const [dateChoice, setDateChoice] = useState("");
  const [deliverChoice, setDeliverChoice] = useState("");
  const [paymentChoice, setPayment] = useState<PaymentMethod | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null);

  if (!hydrated) return <PageSkeleton />;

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

  const dadakanSettings = paymentSettings.dadakan;
  const prioritasSettings = paymentSettings.prioritas;
  const flexible = flexibleOrdering(paymentSettings);
  const plan = checkoutPlan(cartLines, batches, flexible);
  const { unavailable, rules } = cartIssues(cartLines, batches, boxRestaurantIds, flexible);
  const dadakanOn = plan.dadakan && dadakanSettings.acceptDadakan;
  const prioritasOn = plan.dadakan && prioritasSettings.acceptPrioritas;
  const fallbackType: OrderType | null = plan.defaultType === "batch" ? "batch" : dadakanOn ? "dadakan" : prioritasOn ? "prioritas" : null;
  const choiceOk = typeChoice === "batch" ? plan.batchOptions.length > 0 : typeChoice === "dadakan" ? dadakanOn : typeChoice === "prioritas" ? prioritasOn : false;
  const orderType: OrderType | null = choiceOk ? typeChoice : fallbackType;
  const batchOption = plan.batchOptions.find((o) => o.batch.id === batchChoice) ?? plan.batchOptions.find((o) => o.blocked.length === 0) ?? plan.batchOptions[0];
  const batch = orderType === "batch" ? batchOption?.batch : undefined;
  const batchId = batch?.id ?? "";
  const batchBlock = batch ? batchOrderBlock(batch) : null;
  const now = nowIso ? new Date(`${nowIso}:00+07:00`) : null;
  const range = now ? dadakanDateRange(dadakanSettings, now) : null;
  const requestedDate = range && dateChoice >= range.min && dateChoice <= range.max ? dateChoice : (range?.min ?? "");
  const deliverRange = now ? deliverByRange(prioritasSettings, now) : null;
  const deliverBy = deliverChoice || "";
  const cartRestaurants = Array.from(new Map(cartLines.filter((l) => l.restaurant).map((l) => [l.restaurant!.id, l.restaurant!])).values());
  const hoursCheck = orderType === "prioritas" && nowIso && isLocalDateTime(deliverBy) ? restaurantWindowCheck(cartRestaurants, nowIso, deliverBy) : null;
  const priorityFee = orderType === "prioritas" ? prioritasSettings.fee : 0;
  const voucherItems = cartLines.map((l) => ({ productId: l.productId, qty: l.qty }));
  const activeVoucher = voucher && voucher.key === voucherKey(batchId, voucherItems) ? voucher : null;
  const total = orderTotal({ subtotal: cartTotals.subtotal, jastip: cartTotals.jastip, tax: cartTotals.tax, priorityFee, voucherDiscount: activeVoucher?.discount ?? 0 });
  const payment = paymentChoice && paymentMethodAllowed(paymentChoice, paymentSettings) ? paymentChoice : defaultPaymentMethod(paymentSettings);

  const groups = Array.from(
    cartLines.reduce((m, l) => m.set(l.product.restaurantId, [...(m.get(l.product.restaurantId) ?? []), l]), new Map<string, typeof cartLines>()),
  );

  const validate = () => {
    const e: Errors = {};
    if (nameValue.trim().length < 2) e.name = "Nama minimal 2 karakter.";
    if (!/^628\d{8,12}$/.test(normalizePhone(waValue))) e.whatsapp = "Masukin nomor WhatsApp aktif, contoh 0812xxxxxxx.";
    if (delivery === "courier" && !selectedAddress) e.address = "Pilih atau tambahin alamat pengiriman dulu ya.";
    if (orderType === null) e.batch = "Belum ada batch yang buka buat semua menu ini, dan order dadakan/prioritas lagi ditutup.";
    else if (orderType === "prioritas") {
      const deliverError = now ? deliverByError(deliverBy, prioritasSettings, now) : null;
      if (deliverError) e.batch = deliverError;
      else if (hoursCheck?.closed.length) e.batch = closedMessage(hoursCheck.closed);
    }
    else if (orderType === "batch") {
      if (!batch || batch.status !== "open") e.batch = "Pilih batch yang lagi buka.";
      else if (batchBlock) e.batch = batchBlock;
      else if (batchOption && batchOption.blocked.length > 0) e.batch = "Ada menu yang gak ikut batch ini. Hapus dulu atau pilih order dadakan.";
    } else if (now) {
      const dateError = requestedDateError(requestedDate, dadakanSettings, now);
      if (dateError) e.batch = dateError;
    }
    if (unavailable.length > 0) e.cart = "Cek keranjang, ada menu yang gak bisa dipesan.";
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
    if (!validate() || !payment || !orderType) return;
    setSubmitting(true);
    const phone = normalizePhone(waValue);
    if (!customer.phone) updateProfile({ phone });
    try {
      const id = await createOrder({
        customerName: nameValue.trim(),
        whatsapp: phone,
        delivery,
        address: delivery === "courier" ? selectedAddress : undefined,
        orderType,
        batchId,
        requestedDate: orderType === "dadakan" ? requestedDate : undefined,
        deliverBy: orderType === "prioritas" ? deliverBy : undefined,
        notes: notes.trim() || undefined,
        paymentMethod: payment,
        termsAccepted: true,
        voucherCode: activeVoucher?.code,
      });
      markCelebrate(sessionStore(), id);
      router.push(orderType !== "batch" ? `/account/orders/${id}?new=1` : `/payment?order=${id}&new=1`);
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
            <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">03 · Jadwal & catatan</legend>
            <div className="space-y-3" role="radiogroup" aria-label="Jenis pesanan">
              {plan.batchOptions.map((o) => {
                const fits = o.blocked.length === 0;
                const selected = orderType === "batch" && batch?.id === o.batch.id;
                return (
                  <div key={o.batch.id} className={cn("rounded-lg border-2 border-ink p-4", selected ? "bg-pink shadow-hard-pink" : "bg-cream")}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!fits}
                      onClick={() => { setTypeChoice("batch"); setBatchChoice(o.batch.id); }}
                      className="flex w-full items-start gap-3 text-left disabled:cursor-not-allowed"
                    >
                      <CalendarDays className="mt-0.5 size-5 shrink-0 text-pink-deep" />
                      <span className="min-w-0">
                        <span className="block font-display font-bold">{joinBatchText(o.batch)}</span>
                        <span className="block text-xs text-ink/65"><BatchDeadlineText batch={o.batch} prefix="Deadline" strongClassName="font-normal" /></span>
                        <span data-testid="order-choice-hint" className="mt-1 block text-xs text-ink/65">{orderChoiceSummary(orderChoice(paymentSettings, "batch"))}</span>
                      </span>
                    </button>
                    {!fits && (
                      <div className="mt-3 rounded-md border-2 border-dashed border-ink/50 bg-paper p-3">
                        <p className="text-xs font-semibold">Menu ini gak ikut batch ini:</p>
                        <ul className="mt-2 space-y-2">
                          {o.blocked.map(({ line, issue }) => (
                            <li key={line.productId} className="flex items-center justify-between gap-3 text-sm">
                              <span className="min-w-0">
                                <span className="block truncate font-semibold">{line.product.name}</span>
                                <span className="text-xs text-ink/60">{BATCH_ISSUE_MESSAGE[issue]}</span>
                              </span>
                              <button type="button" onClick={() => removeFromCart(line.productId)} className="btn-ghost btn-sm min-h-11 shrink-0">
                                <Trash2 className="size-4" /> Hapus item ini
                              </button>
                            </li>
                          ))}
                        </ul>
                        {plan.dadakan && <p className="mt-2 text-xs text-ink/65">Atau pilih order {dadakanOn ? "dadakan" : "prioritas"} biar semua menu tetap bisa dipesan.</p>}
                      </div>
                    )}
                  </div>
                );
              })}
              {dadakanOn ? (
                <div className={cn("rounded-lg border-2 border-ink p-4", orderType === "dadakan" ? "bg-pink shadow-hard-pink" : "bg-cream")}>
                  <button type="button" role="radio" aria-checked={orderType === "dadakan"} onClick={() => setTypeChoice("dadakan")} className="flex w-full items-start gap-3 text-left">
                    <Zap className="mt-0.5 size-5 shrink-0 text-pink-deep" />
                    <span className="min-w-0">
                      <span className="block font-display font-bold">Order dadakan</span>
                      <span data-testid="order-choice-hint" className="block text-xs text-ink/65">{orderChoiceSummary(orderChoice(paymentSettings, "dadakan"))}</span>
                    </span>
                  </button>
                  {orderType === "dadakan" && range && (
                    <div className="mt-3">
                      <label htmlFor="requested-date" className="label">Tanggal belanja</label>
                      <input id="requested-date" type="date" className="input" min={range.min} max={range.max} value={requestedDate} onChange={(e) => setDateChoice(e.target.value)} aria-invalid={!!errors.batch} />
                      <p className="mt-1.5 text-xs text-ink/60">Bisa dari {formatDay(range.min)} sampai {formatDay(range.max)}.</p>
                    </div>
                  )}
                </div>
              ) : (
                plan.batchOptions.length === 0 && !prioritasOn && <p className="rounded-lg border-2 border-dashed border-ink/50 p-4 text-sm">Belum ada batch yang buka dan order dadakan lagi ditutup. Cek lagi nanti ya.</p>
              )}
              {prioritasOn && (
                <div className={cn("rounded-lg border-2 border-ink p-4", orderType === "prioritas" ? "bg-pink shadow-hard-pink" : "bg-cream")}>
                  <button type="button" role="radio" aria-checked={orderType === "prioritas"} onClick={() => setTypeChoice("prioritas")} className="flex min-h-11 w-full items-start gap-3 text-left">
                    <Rocket className="mt-0.5 size-5 shrink-0 text-pink-deep" />
                    <span className="min-w-0">
                      <span className="block font-display font-bold">Order prioritas · +{rupiah(prioritasSettings.fee)}</span>
                      <span data-testid="order-choice-hint" className="block text-xs text-ink/65">{orderChoiceSummary(orderChoice(paymentSettings, "prioritas"))}</span>
                    </span>
                  </button>
                  {orderType === "prioritas" && deliverRange && (
                    <div className="mt-3">
                      <label htmlFor="deliver-by" className="label">Sampai paling lambat</label>
                      <input id="deliver-by" type="datetime-local" className="input" min={deliverRange.min} max={deliverRange.max} step={900} value={deliverBy} onChange={(e) => setDeliverChoice(e.target.value)} aria-invalid={!!errors.batch} />
                      <p className="mt-1.5 text-xs text-ink/60">Paling cepat {formatDateTime(deliverRange.min)}, paling lambat {formatDateTime(deliverRange.max)}.</p>
                      {hoursCheck?.closed.length ? <p className="mt-2 rounded-md border-2 border-ink bg-red-100 px-3 py-2 text-xs font-semibold">{closedMessage(hoursCheck.closed)}</p> : null}
                      {hoursCheck?.unknown.length ? <p className="mt-2 rounded-md border-2 border-dashed border-ink px-3 py-2 text-xs">Jam buka {hoursCheck.unknown.join(", ")} belum tercatat, nanti admin cek dulu.</p> : null}
                    </div>
                  )}
                </div>
              )}
            </div>
            {fieldError("batch")}
            {groups.length > 0 && (
              <div data-testid="checkout-restaurant-notes" className="mt-5 space-y-3">
                {groups.map(([rid, lines]) => (
                  <RestaurantNoteField key={rid} restaurantId={rid} restaurantName={lines[0].restaurant?.name ?? "resto"} />
                ))}
              </div>
            )}
            <label htmlFor="notes" className="label mt-5">Catatan untuk pesanan ini (opsional)</label>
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
                    {lines.map((l) => {
                      const unit = l.product.price + selectionExtra(l.product.modifiers, l.modifiers);
                      const fee = cartTotals.fees[l.productId] ?? { amount: l.product.jastipFee, unit: l.product.feeUnit };
                      return (
                        <li key={l.productId} className="flex justify-between gap-3 text-sm">
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{l.product.name}</span>
                            <span className="text-xs text-ink/60">{l.qty} × ({rupiah(unit)} + fee {formatFee(fee.amount, fee.unit)})</span>
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">{rupiah((unit + fee.amount) * l.qty)}</span>
                        </li>
                      );
                    })}
                  </ul>
                  {cartTotals.groups.filter((g) => g.restaurantId === rid).map((g) => (
                    <div key={g.groupId} data-testid="fee-group-hint" className="mt-1.5 text-xs">
                      <p className="font-semibold">{groupRateText(g)}</p>
                      {groupHint(g) && <p className="font-semibold text-pink-deep">{groupHint(g)}</p>}
                    </div>
                  ))}
                  {cartTotals.taxes.filter((t) => t.restaurantId === rid && !t.pricesIncludeTax && t.taxAmount > 0).map((t) => (
                    <p key={t.restaurantId} data-testid="tax-row" className="mt-1.5 flex justify-between gap-3 text-sm">
                      <span className="min-w-0">PPN {ratePercent(t.taxRate)} ({lines[0].restaurant?.name})</span>
                      <span className="shrink-0 tabular-nums">{rupiah(t.taxAmount)}</span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2.5">
              <SummaryRow label="Subtotal produk" value={rupiah(cartTotals.subtotal)} />
              {cartTotals.tax > 0 && <SummaryRow label="PPN" value={rupiah(cartTotals.tax)} />}
              <SummaryRow label="Total biaya jasa" value={rupiah(cartTotals.jastip)} />
              {activeVoucher
 && <SummaryRow label={`Voucher ${activeVoucher.code}`} value={`−${rupiah(activeVoucher.discount)}`} />}
              {priorityFee > 0 && <SummaryRow label="Biaya prioritas (gak kena voucher)" value={rupiah(priorityFee)} />}
            </div>
            <div className="mt-4">
              <VoucherBox batchId={batchId} items={voucherItems} applied={voucher} onApply={setVoucher} />
            </div>
            <div className="my-4 border-t-2 border-ink" />
            <SummaryRow label="Total bayar" value={rupiah(total)} strong />
            {delivery === "courier" && <p className="mt-2 text-xs text-ink/60">{SHIPPING_NOTE}</p>}
            {fieldError("cart")}
            {batchBlock && <p className="mt-4 rounded-md border-2 border-ink bg-yellow px-3 py-2 text-sm font-semibold">{batchBlock}</p>}
            {orderType === "dadakan" && <p className="mt-4 rounded-md border-2 border-ink bg-yellow px-3 py-2 text-sm font-semibold">{DADAKAN_INFO}</p>}
            {orderType === "prioritas" && <p className="mt-4 rounded-md border-2 border-ink bg-yellow px-3 py-2 text-sm font-semibold">{prioritasInfo(prioritasSettings.fee)}</p>}
            <button type="submit" disabled={!!batchBlock || !orderType || submitting} className="btn-primary mt-5 min-h-14 w-full text-base disabled:cursor-not-allowed disabled:opacity-60">
              <Lock className="size-4" /> {orderType === "dadakan" ? "Kirim order dadakan" : orderType === "prioritas" ? "Kirim order prioritas" : "Buat pesanan"}
            </button>
            <p className="mt-3 text-center text-xs text-ink/60">Sebelum pesanan dibuat, kamu perlu baca dan setuju <Link href="/ketentuan" target="_blank" className="underline underline-offset-4">ketentuan jastip</Link>.</p>
          </div>
        </aside>
        <div className="h-20 md:hidden" aria-hidden />
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t-2 border-ink bg-cream px-4 py-3 md:hidden">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-ink/60 uppercase">Total bayar</p>
            <p className="font-display text-lg leading-tight font-bold tabular-nums">{rupiah(total)}</p>
          </div>
          <button type="submit" disabled={!!batchBlock || !orderType || submitting} className="btn-primary min-h-12 shrink-0 disabled:cursor-not-allowed disabled:opacity-60">
            <Lock className="size-4" /> {orderType === "dadakan" || orderType === "prioritas" ? "Kirim order" : "Buat pesanan"}
          </button>
        </div>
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
