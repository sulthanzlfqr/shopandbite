"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowRight, Clock, Loader2, MapPin, Minus, PencilLine, Plus, Trash2, Users } from "lucide-react";
import { Modal } from "@/components/modal";
import { NumberInput } from "@/components/number-input";
import { PaymentPicker } from "@/components/payment-picker";
import { ModifierPicker } from "@/components/shop/modifier-picker";
import { EmptyState, SummaryRow } from "@/components/ui";
import { AntriPriceTable, AntriRules, AntriSteps } from "@/components/shop/home-jasa-antri";
import { errorMessage } from "@/lib/api";
import { antriDateRange, antriTerms, ANTRI_TERMS_VERSION, CUSTOM_PLACE_ID, customQueuePlace, parseCustomPlace, placeMenu, preOrderTax, pricePreOrder, queuePrice, queueTotal } from "@/lib/antri";
import { ratePercent } from "@/lib/tax";
import { cn, formatDay, normalizePhone, rupiah } from "@/lib/format";
import { instagramUrl } from "@/lib/config";
import { chooseModifiers, modifierLabel, type ModifierSelection } from "@/lib/modifiers";
import { summarizeHours } from "@/lib/opening-hours";
import { defaultPaymentMethod, paymentMethodAllowed } from "@/lib/payment-settings";
import { useStore } from "@/lib/store";
import { useNowIso } from "@/lib/use-mounted";
import type { PaymentMethod, QueueMenuItem, QueuePlace } from "@/lib/types";
import { markCelebrate, sessionStore } from "@/lib/motion-utils";

type Line = { key: string; itemId: string; qty: number; modifiers: ModifierSelection };
type Errors = Partial<Record<"place" | "customName" | "customIg" | "name" | "whatsapp" | "date" | "time" | "people" | "preOrder" | "payment" | "submit", string>>;

function AntriTermsModal({ onClose, onAccept, busy }: { onClose: () => void; onAccept: () => void; busy: boolean }) {
  const { paymentSettings } = useStore();
  const [agreed, setAgreed] = useState(false);
  const terms = antriTerms(paymentSettings.antri.prices, paymentSettings.antri.largeFrom, paymentSettings.antri.rejoinMinutes);
  return (
    <Modal
      open
      onClose={onClose}
      title="Ketentuan jasa antri"
      footer={
        <div className="space-y-3">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-semibold">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[#F28AB8]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            Aku udah baca dan setuju sama ketentuan jasa antri.
          </label>
          <button type="button" disabled={!agreed || busy} onClick={onAccept} className="btn-primary min-h-12 w-full disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? <Loader2 className="size-4 animate-spin" /> : null} Kirim pesanan jasa antri <ArrowRight className="size-4" />
          </button>
        </div>
      }
    >
      <ol className="space-y-3 text-sm">
        {terms.map((t, i) => (
          <li key={i} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-yellow font-display text-xs font-bold">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-ink/55">Versi {ANTRI_TERMS_VERSION}</p>
    </Modal>
  );
}

function PlaceCard({ place, selected, onSelect }: { place: QueuePlace; selected: boolean; onSelect: () => void }) {
  const hours = place.openingHours ? summarizeHours(place.openingHours) : null;
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className={cn("flex min-h-24 w-full flex-col items-start gap-1 rounded-xl border-2 border-ink p-4 text-left transition", selected ? "bg-pink shadow-hard-pink" : "bg-paper hover:bg-pink-soft")}>
      <span className="font-display text-lg font-bold">{place.name}</span>
      {place.address && <span className="flex items-start gap-1.5 text-xs text-ink/70"><MapPin className="mt-0.5 size-3.5 shrink-0" /> {place.address}</span>}
      {hours && <span className="flex items-start gap-1.5 text-xs text-ink/70"><Clock className="mt-0.5 size-3.5 shrink-0" /> {hours}</span>}
      <span className="flex items-center gap-1.5 text-xs text-ink/70"><Users className="size-3.5" /> Maks {place.maxPeople} orang{place.preOrder.enabled ? ` · pre-order ${place.preOrder.required ? "wajib" : "opsional"}` : ""}</span>
    </button>
  );
}

function PlaceSummary({ place }: { place: QueuePlace }) {
  const hours = place.openingHours ? summarizeHours(place.openingHours) : null;
  return (
    <li data-testid="antri-place" className="flex flex-col gap-1 rounded-xl border-2 border-ink bg-paper p-4">
      <span className="font-display text-lg font-bold">{place.name}</span>
      {place.address && <span className="flex items-start gap-1.5 text-xs text-ink/70"><MapPin className="mt-0.5 size-3.5 shrink-0" /> {place.address}</span>}
      {hours && <span className="flex items-start gap-1.5 text-xs text-ink/70"><Clock className="mt-0.5 size-3.5 shrink-0" /> {hours}</span>}
      <span className="flex items-center gap-1.5 text-xs text-ink/70"><Users className="size-3.5" /> Maks {place.maxPeople} orang{place.preOrder.enabled ? ` · pre-order ${place.preOrder.required ? "wajib" : "opsional"}` : ""}</span>
    </li>
  );
}

function MenuItemRow({ item, onAdd }: { item: QueueMenuItem; onAdd: (modifiers: ModifierSelection, qty: number) => string | null }) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<ModifierSelection>({});
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const groups = item.modifiers ?? [];
  const add = () => {
    const err = onAdd(selection, qty);
    setError(err);
    if (!err) {
      setOpen(false);
      setSelection({});
      setQty(1);
    }
  };
  return (
    <li className="rounded-lg border-2 border-ink bg-paper p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{item.name}</p>
          <p className="text-xs text-ink/60">{rupiah(item.price)}{groups.length ? " · ada pilihan varian" : ""}</p>
        </div>
        <button type="button" className="btn-ghost btn-sm min-h-11 shrink-0" onClick={() => (groups.length ? setOpen((v) => !v) : onAdd({}, 1))} aria-expanded={groups.length ? open : undefined}>
          <Plus className="size-4" /> Tambah
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t-2 border-dashed border-ink/40 pt-3">
          <ModifierPicker groups={groups} value={selection} onChange={(v) => { setSelection(v); setError(null); }} idPrefix={item.id} />
          <div className="flex items-center gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label="Kurangi" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="size-4" /></button>
            <span className="w-8 text-center font-display font-bold tabular-nums">{qty}</span>
            <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label="Tambah" onClick={() => setQty((q) => Math.min(50, q + 1))}><Plus className="size-4" /></button>
            <button type="button" className="btn-dark btn-sm ml-auto min-h-11" onClick={add}>Masukin pre-order</button>
          </div>
          {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
        </div>
      )}
    </li>
  );
}

export function JasaAntriPage({ places }: { places: QueuePlace[] }) {
  const router = useRouter();
  const { customer, hydrated, paymentSettings, paymentSettingsReady, restaurants, products, createQueueOrder, updateProfile } = useStore();
  const nowIso = useNowIso();
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customIg, setCustomIg] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [people, setPeople] = useState<number | null>(2);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [paymentChoice, setPayment] = useState<PaymentMethod | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [termsOpen, setTermsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const settings = paymentSettings.antri;
  const list = places.map((p) => {
    const r = p.restaurantId ? restaurants.find((x) => x.id === p.restaurantId) : undefined;
    return r ? { ...p, name: r.name, address: r.address || p.address, instagram: r.instagram ?? p.instagram, openingHours: r.openingHours ?? p.openingHours } : p;
  });
  const isCustom = placeId === CUSTOM_PLACE_ID;
  const place = isCustom ? customQueuePlace({ name: customName.trim() || "Resto lain", instagram: null }) : list.find((p) => p.id === placeId) ?? null;
  const menu = place ? placeMenu(place, products) : [];
  const range = nowIso ? antriDateRange(nowIso) : null;
  const preOrder = pricePreOrder(menu, lines.map((l) => ({ itemId: l.itemId, qty: l.qty, modifiers: l.modifiers })));
  const preOrderTotal = "error" in preOrder ? 0 : preOrder.total;
  const price = date && people ? queuePrice(settings, date, people) : null;
  const preTax = preOrderTax(preOrderTotal, place?.restaurantId, place?.restaurantId ? restaurants.find((x) => x.id === place.restaurantId) : null, paymentSettings.pricing.taxRounding);
  const total = queueTotal(price?.fee ?? 0, preOrderTotal, preTax);
  const payment = paymentChoice && paymentMethodAllowed(paymentChoice, paymentSettings) ? paymentChoice : defaultPaymentMethod(paymentSettings);
  const nameValue = name ?? customer?.name ?? "";
  const waValue = whatsapp ?? (customer?.phone ? `0${customer.phone.slice(2)}` : "");

  const addLine = (item: QueueMenuItem, modifiers: ModifierSelection, qty: number) => {
    const res = chooseModifiers(item.modifiers, modifiers);
    if ("error" in res) return res.error;
    setLines((ls) => [...ls, { key: `${item.id}-${Date.now()}-${ls.length}`, itemId: item.id, qty, modifiers }]);
    setErrors((e) => ({ ...e, preOrder: undefined }));
    return null;
  };

  const validate = () => {
    const e: Errors = {};
    if (!place) e.place = "Pilih tempat antri dulu.";
    if (isCustom) {
      const custom = parseCustomPlace({ name: customName, instagram: customIg });
      if ("error" in custom) {
        if (customName.trim().length < 2 || customName.trim().length > 80) e.customName = custom.error;
        else e.customIg = custom.error;
      }
    }
    if (nameValue.trim().length < 2) e.name = "Nama antrian minimal 2 karakter.";
    if (!/^628\d{8,12}$/.test(normalizePhone(waValue))) e.whatsapp = "Masukin nomor WhatsApp aktif, contoh 0812xxxxxxx.";
    if (!date || (range && (date < range.min || date > range.max))) e.date = range ? `Pilih tanggal ${formatDay(range.min)} sampai ${formatDay(range.max)}.` : "Pilih tanggal antri.";
    if (!/^\d{2}:\d{2}$/.test(time)) e.time = "Pilih jam kamu datang.";
    else if (nowIso && date === nowIso.slice(0, 10) && time <= nowIso.slice(11, 16)) e.time = "Jam datang udah lewat.";
    if (!people || people < 1) e.people = "Isi jumlah orang.";
    else if (place && people > place.maxPeople) e.people = `Maksimal ${place.maxPeople} orang.`;
    if (place?.preOrder.enabled && place.preOrder.required && lines.length === 0) e.preOrder = "Tempat ini wajib pre-order makanan.";
    if ("error" in preOrder) e.preOrder = preOrder.error;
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

  const place0 = place;
  const send = async () => {
    if (!place0 || !payment || !people) return;
    setBusy(true);
    try {
      const phone = normalizePhone(waValue);
      if (customer && !customer.phone) updateProfile({ phone });
      const id = await createQueueOrder({
        placeId: place0.id,
        ...(isCustom ? { customPlace: { name: customName.trim(), instagram: customIg.trim() } } : {}),
        queueName: nameValue.trim(),
        whatsapp: phone,
        date,
        arrivalTime: time,
        people,
        notes: notes.trim() || undefined,
        preOrder: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, modifiers: l.modifiers })),
        paymentMethod: payment,
      });
      markCelebrate(sessionStore(), id);
      router.push(`/account/orders/${id}?new=1`);
    } catch (err) {
      setTermsOpen(false);
      setBusy(false);
      setErrors({ submit: errorMessage(err, "Gagal bikin pesanan jasa antri. Coba lagi ya.") });
    }
  };

  const err = (k: keyof Errors) =>
    errors[k] ? (
      <p data-error="true" className="mt-1.5 flex items-center gap-1 text-sm font-medium text-red-700">
        <AlertCircle className="size-4 shrink-0" /> {errors[k]}
      </p>
    ) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Jasa antri</p>
      <h1 className="display mt-2 text-5xl sm:text-7xl">Kami yang <span className="text-pink-deep">antri</span>, kamu tinggal datang</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        Mau dine in di tempat yang antriannya panjang? Kami antrikan namamu. Mulai {rupiah(settings.prices.weekdaySmall)} di weekday, {rupiah(settings.prices.weekendSmall)} di weekend dan tanggal merah.
      </p>

      {paymentSettingsReady && !settings.acceptAntri ? (
        <div className="mt-8"><EmptyState title="Jasa antri lagi tutup" body="Cek lagi nanti ya, atau chat admin buat info." /></div>
      ) : !hydrated || !customer ? (
        <div className="mt-8 space-y-6">
          {hydrated && <EmptyState title="Masuk dulu yuk" body="Pesan jasa antri butuh akun biar statusnya bisa kamu pantau." action={<Link href="/login?next=/jasa-antri" className="btn-primary mt-2">Masuk dengan Google</Link>} />}
          <section aria-labelledby="antri-places">
            <h2 id="antri-places" className="font-display text-2xl font-bold">Tempat yang bisa kami antriin</h2>
            {list.length === 0 ? (
              <p className="mt-3 text-sm text-ink/70">Daftar tempat lagi disiapin. Kamu tetap bisa minta resto lain lewat form setelah masuk.</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((p) => <PlaceSummary key={p.id} place={p} />)}</ul>
            )}
            <p className="mt-3 text-sm text-ink/70">Resto lain di luar daftar juga bisa, admin cek dulu sebelum kamu bayar.</p>
          </section>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-8">
            <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
              <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">01 · Pilih tempat</legend>
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Tempat antri">
                {list.map((p) => <PlaceCard key={p.id} place={p} selected={placeId === p.id} onSelect={() => { setPlaceId(p.id); setLines([]); setErrors({}); }} />)}
                <button type="button" role="radio" aria-checked={isCustom} data-testid="custom-place-option" onClick={() => { setPlaceId(CUSTOM_PLACE_ID); setLines([]); setErrors({}); }} className={cn("flex min-h-24 w-full flex-col items-start gap-1 rounded-xl border-2 border-dashed border-ink p-4 text-left transition", isCustom ? "bg-pink shadow-hard-pink" : "bg-paper hover:bg-pink-soft")}>
                  <span className="flex items-center gap-2 font-display text-lg font-bold"><PencilLine className="size-4" /> Resto lain (isi sendiri)</span>
                  <span className="text-xs text-ink/70">Resto di luar daftar. Harga sama, tanpa pre-order, admin cek dulu.</span>
                </button>
              </div>
              {isCustom && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="q-custom-name" className="label">Nama resto</label>
                    <input id="q-custom-name" className="input" value={customName} onChange={(e) => setCustomName(e.target.value)} maxLength={80} placeholder="Contoh: Sate Khas Senayan Kemang" />
                    {err("customName")}
                  </div>
                  <div>
                    <label htmlFor="q-custom-ig" className="label">Instagram resto (opsional)</label>
                    <input id="q-custom-ig" className="input" value={customIg} onChange={(e) => setCustomIg(e.target.value)} maxLength={60} placeholder="tanpa @, contoh: satekhas.senayan" autoCapitalize="none" />
                    {err("customIg")}
                  </div>
                  <p className="rounded-lg border-2 border-dashed border-ink px-3 py-2 text-sm sm:col-span-2">Admin bakal cek dulu restonya bisa kami antriin atau gak. Kamu baru bayar setelah dikonfirmasi.</p>
                </div>
              )}
              {place?.customerNote && <p className="mt-4 rounded-lg border-2 border-dashed border-ink px-3 py-2 text-sm">{place.customerNote}</p>}
              {place?.instagram && <a href={instagramUrl(place.instagram)} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">@{place.instagram}</a>}
              {err("place")}
            </fieldset>

            <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
              <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">02 · Data antrian</legend>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="q-name" className="label">Nama buat antrian</label>
                  <input id="q-name" className="input" autoComplete="name" value={nameValue} onChange={(e) => setName(e.target.value)} maxLength={60} />
                  {err("name")}
                </div>
                <div>
                  <label htmlFor="q-wa" className="label">Nomor WhatsApp</label>
                  <input id="q-wa" className="input" inputMode="tel" autoComplete="tel" value={waValue} onChange={(e) => setWhatsapp(e.target.value)} placeholder="0812 3456 7890" />
                  {err("whatsapp")}
                </div>
                <div>
                  <label htmlFor="q-date" className="label">Tanggal</label>
                  <input id="q-date" type="date" className="input" min={range?.min} max={range?.max} value={date} onChange={(e) => setDate(e.target.value)} />
                  {price && <p className="mt-1 text-xs text-ink/60">{price.weekend ? "Weekend / tanggal merah" : "Weekday"}</p>}
                  {err("date")}
                </div>
                <div>
                  <label htmlFor="q-time" className="label">Jam kamu datang</label>
                  <input id="q-time" type="time" className="input" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
                  {err("time")}
                </div>
                <div>
                  <label htmlFor="q-people" className="label">Jumlah orang</label>
                  <NumberInput id="q-people" min={1} max={place?.maxPeople ?? 100} value={people} onValueChange={setPeople} error={errors.people} />
                  <p className="mt-1 text-xs text-ink/60">{settings.largeFrom} orang ke atas pakai harga rombongan.</p>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="q-notes" className="label">Catatan (opsional)</label>
                  <textarea id="q-notes" rows={2} className="input py-3" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Mis. minta meja indoor" />
                </div>
              </div>
            </fieldset>

            {place?.preOrder.enabled && (
              <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
                <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">03 · Pre-order makanan {place.preOrder.required ? "(wajib)" : "(opsional)"}</legend>
                <p className="mb-3 text-sm text-ink/70">Dibayar di muka bareng biaya antri, nanti kami pesankan dan bayarkan.</p>
                {menu.length === 0 ? <p className="text-sm text-ink/60">Menu pre-order belum diisi.</p> : (
                  <ul className="space-y-2">{menu.map((m) => <MenuItemRow key={m.id} item={m} onAdd={(mods, qty) => addLine(m, mods, qty)} />)}</ul>
                )}
                {!("error" in preOrder) && preOrder.lines.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t-2 border-dashed border-ink pt-4">
                    {preOrder.lines.map((l, i) => (
                      <li key={lines[i].key} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0">
                          <span className="block font-semibold">{l.qty}× {l.name}</span>
                          {l.modifiers.length > 0 && <span className="text-xs text-ink/60">{modifierLabel(l.modifiers)}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums">{rupiah(l.lineTotal)}</span>
                          <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label={`Hapus ${l.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== lines[i].key))}><Trash2 className="size-4" /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {err("preOrder")}
              </fieldset>
            )}

            <fieldset className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
              <legend className="kicker -ml-1 bg-paper px-1 text-pink-deep">{place?.preOrder.enabled ? "04" : "03"} · Metode pembayaran</legend>
              <PaymentPicker value={payment ?? { type: "bank", provider: "" }} settings={paymentSettings} onChange={setPayment} />
              {err("payment")}
              <p className="mt-3 text-xs text-ink/60">Kamu baru bayar setelah admin konfirmasi ketersediaannya.</p>
            </fieldset>
          </div>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
              <p className="font-display text-xl font-bold uppercase">Ringkasan</p>
              <div className="mt-4 space-y-2.5">
                <SummaryRow label={price ? `Jasa antri · ${price.weekend ? "weekend" : "weekday"} · ${people} orang` : "Jasa antri"} value={price ? rupiah(price.fee) : "-"} />
                {preOrderTotal > 0 && <SummaryRow label="Pre-order makanan" value={rupiah(preOrderTotal)} />}
                {preTax && preTax.taxAmount > 0 && <SummaryRow label={`PPN ${ratePercent(preTax.taxRate)}`} value={rupiah(preTax.taxAmount)} />}

              </div>
              <div className="my-4 border-t-2 border-ink" />
              <SummaryRow label="Total bayar" value={rupiah(total)} strong />
              {err("submit")}
              <button type="submit" disabled={busy} className="btn-primary mt-5 min-h-14 w-full text-base">Lanjut ke ketentuan</button>
              <p className="mt-3 text-center text-xs text-ink/60">Harga belum termasuk makanan yang kamu pesan di tempat.</p>
            </div>
          </aside>
          <div className="h-20 md:hidden" aria-hidden />
          <div data-mobile-action-bar className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t-2 border-ink bg-cream px-4 py-3 md:hidden">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-ink/60 uppercase">Total bayar</p>
              <p className="font-display text-lg leading-tight font-bold tabular-nums">{rupiah(total)}</p>
            </div>
            <button type="submit" disabled={busy} className="btn-primary min-h-12 shrink-0">Lanjut</button>
          </div>
        </form>
      )}
      <section aria-labelledby="antri-info" className="mt-12 grid gap-8 border-t-2 border-ink pt-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id="antri-info" className="font-display text-2xl font-bold">Harga jasa antri</h2>
          <AntriPriceTable antri={settings} className="mt-4" />
          <p className="mt-3 text-sm text-ink/70">Harga belum termasuk makanan yang kamu pesan di tempat. {settings.largeFrom} orang ke atas pakai harga rombongan.</p>
        </div>
        <div className="space-y-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold">Cara kerjanya</h2>
          <AntriSteps />
          <AntriRules />
        </div>
      </section>
      {termsOpen && <AntriTermsModal busy={busy} onClose={() => !busy && setTermsOpen(false)} onAccept={send} />}
    </div>
  );
}
