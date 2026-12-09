"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, FileJson, Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { ImageCropUpload, useImageSession } from "@/components/admin/image-crop-upload";
import { NumberInput } from "@/components/number-input";
import { OpeningHoursEditor } from "@/components/admin/opening-hours-editor";
import { parseOpeningHours, type OpeningHours } from "@/lib/opening-hours";
import { applyRestaurantInfo } from "@/lib/restaurant-info";
import { numberError } from "@/lib/number-input";
import { RestaurantCover, RestaurantLogo } from "@/components/shop/restaurant-bits";
import { EmptyState } from "@/components/ui";
import { FOOD_CATEGORIES } from "@/lib/food-categories";
import { DEFAULT_FEE_RULE, FEE_UNITS, feeRuleSummary, formatFee } from "@/lib/fees";
import { FeeGroupsEditor, fromDrafts, TaxFields, toDrafts } from "@/components/admin/fee-groups-editor";
import { DEFAULT_TAX_RATE, ratePercent, restaurantTax } from "@/lib/tax";
import { cn, slugify } from "@/lib/format";
import { restaurantImageUrls } from "@/lib/image-crop";
import { newId, useStore } from "@/lib/store";
import type { FeeRule, FeeUnit, FoodCategory, Restaurant } from "@/lib/types";

const TONES = ["#FFE08A", "#E47AB5", "#F28AB8", "#65B77C", "#3D2E36", "#F5C7DE"];

const blank: Restaurant = {
  id: "",
  slug: "",
  name: "",
  description: "",
  coverImage: "",
  logo: "",
  coverCrop: null,
  logoCrop: null,
  tone: "#F7A8C9",
  category: "Roti & Bakery",
  location: "Bandung",
  isAvailable: true,
  menuCategories: ["Best Seller"],
  featured: true,
  createdAt: "",
  feeRule: { ...DEFAULT_FEE_RULE },
  bundleFee: null,
};

export default function RestaurantsAdminPage() {
  const { restaurants, products, saveRestaurant, deleteRestaurant, notify, paymentSettings } = useStore();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Restaurant | null>(null);
  const [confirm, setConfirm] = useState<Restaurant | null>(null);
  const list = restaurants.filter((r) => !q.trim() || `${r.name} ${r.category}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        kicker="Restaurant management"
        title="Restaurants"
        actions={
          <>
            <Link href="/admin/menu/import" className="btn-ghost btn-sm min-h-11">
              <FileJson className="size-4" /> Import menu (JSON)
            </Link>
            <button type="button" className="btn-primary btn-sm min-h-11" onClick={() => setEditing({ ...blank })}>
              <Plus className="size-4" /> Add restaurant
            </button>
          </>
        }
      />
      <div className="panel mb-5 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink/50" />
          <input className="input pl-10" placeholder="Cari resto" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari resto" />
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState title="Belum ada resto" body="Tambah resto pertama untuk mulai bikin menu." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((r) => {
            const menuCount = products.filter((p) => p.restaurantId === r.id).length;
            return (
              <article key={r.id} className="flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-paper">
                <div className="relative">
                  <RestaurantCover restaurant={r} className="aspect-[16/7] w-full border-b-2 border-ink" />
                  <RestaurantLogo restaurant={r} className="absolute -bottom-5 left-4 size-12 text-sm" />
                  <span className={cn("absolute top-3 right-3 rounded-full border-2 border-ink px-2.5 py-0.5 text-[11px] font-bold", r.isAvailable ? "bg-green" : "bg-paper text-ink/60")}>
                    {r.isAvailable ? "Available" : "Unavailable"}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4 pt-7">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-xl font-bold">{r.name}</p>
                      <p className="text-xs text-ink/60">{r.category} · {r.location}</p>
                    </div>
                    {r.infoVerified === false && <span className="shrink-0 rounded-full bg-yellow px-2 py-0.5 text-[10px] font-bold uppercase">Info belum dicek</span>}
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-ink/70">{r.description}</p>
                  <p className="mt-2 text-xs text-ink/60">{menuCount} menu · kategori: {r.menuCategories.join(", ")}</p>
                  <p className="mt-1 text-xs font-semibold text-pink-deep">{feeRuleSummary(r, { hasDrinks: products.some((p) => p.restaurantId === r.id && p.isDrink && !p.feeGroupId), drinkFee: paymentSettings.pricing.drinkFee }) || "Biaya jasa belum diatur"}</p>
                  {!restaurantTax(r).pricesIncludeTax && <p className="mt-0.5 text-xs font-semibold text-ink/60">Harga belum termasuk PPN {ratePercent(restaurantTax(r).rate)}</p>}

                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link href={`/admin/menu?restaurant=${r.id}`} className="btn-dark btn-sm min-h-11"><UtensilsCrossed className="size-4" /> Kelola menu</Link>
                    <button type="button" onClick={() => setEditing(r)} className="btn-ghost btn-sm min-h-11"><Pencil className="size-4" /> Edit</button>
                    <Link href={`/restaurants/${r.slug}`} target="_blank" aria-label="Lihat halaman resto" className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-pink-soft"><ExternalLink className="size-4" /></Link>
                    <button type="button" onClick={() => setConfirm(r)} aria-label={`Hapus ${r.name}`} className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100"><Trash2 className="size-4" /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <RestaurantForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(r, discard) => {
            const isNew = !restaurants.some((x) => x.id === r.id);
            const base = slugify(r.name);
            const taken = restaurants.some((x) => x.slug === base && x.id !== r.id);
            saveRestaurant({
              ...r,
              id: r.id || newId("r-"),
              slug: !isNew && r.slug ? r.slug : taken ? `${base}-${Date.now().toString(36).slice(-4)}` : base,
              createdAt: r.createdAt || new Date().toISOString().slice(0, 10),
            }, discard);
            notify(isNew ? "Resto ditambahkan" : "Resto diperbarui");
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Hapus resto?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirm(null)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600" onClick={() => { if (confirm) { deleteRestaurant(confirm.id); notify("Resto dihapus"); } setConfirm(null); }}>Ya, hapus</button>
          </div>
        }
      >
        <p className="text-sm"><strong>{confirm?.name}</strong> beserta semua menunya akan dihapus dari katalog dan keranjang customer. Order lama tetap tersimpan.</p>
      </Modal>
    </>
  );
}

function RestaurantForm({ initial, onClose, onSave }: { initial: Restaurant; onClose: () => void; onSave: (r: Restaurant, discard: string[]) => void }) {
  const { discardImages, paymentSettings } = useStore();
  const initialTax = restaurantTax(initial);
  const [taxExcluded, setTaxExcluded] = useState(!initialTax.pricesIncludeTax);
  const [taxPct, setTaxPct] = useState<number | null>(Math.round(initialTax.rate * 10000) / 100);
  const [feeGroups, setFeeGroups] = useState(toDrafts(initial.feeGroups));
  const images = useImageSession(restaurantImageUrls(initial));
  const [form, setForm] = useState<Restaurant>({
    ...initial,
    feeRule: initial.feeRule ?? { ...DEFAULT_FEE_RULE },
    bundleFee: initial.bundleFee ?? null,
    coverCrop: initial.coverCrop ?? null,
    logoCrop: initial.logoCrop ?? null,
  });
  const [cats, setCats] = useState(initial.menuCategories.join(", "));
  const [feeAmount, setFeeAmount] = useState<number | null>(initial.feeRule?.amount ?? DEFAULT_FEE_RULE.amount);
  const [minQty, setMinQty] = useState<number | null>(initial.feeRule?.minQty ?? null);
  const [boxMultiple, setBoxMultiple] = useState<number | null>(initial.feeRule?.boxMultiple ?? null);
  const [bundleAmount, setBundleAmount] = useState<number | null>(initial.bundleFee ?? null);
  const [instagram, setInstagram] = useState(initial.instagram ?? "");
  const [openingHours, setOpeningHours] = useState<OpeningHours | null>(parseOpeningHours(initial.openingHours));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Restaurant>(k: K, v: Restaurant[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const e: Record<string, string> = {};
    const menuCategories = cats.split(",").map((c) => c.trim()).filter(Boolean);
    if (form.name.trim().length < 2) e.name = "Nama minimal 2 karakter";
    if (form.description.trim().length < 10) e.description = "Deskripsi minimal 10 karakter";
    if (form.location.trim().length < 3) e.location = "Lokasi wajib diisi";
    if (menuCategories.length === 0) e.cats = "Minimal 1 kategori menu";
    const bundleOn = form.bundleFee !== null && form.bundleFee !== undefined;
    const feeError = numberError(feeAmount, { min: 0 }, true);
    if (feeError) e.feeAmount = feeError;
    const minError = numberError(minQty, { min: 1, max: 100, required: false });
    if (minError) e.minQty = minError;
    const boxError = numberError(boxMultiple, { min: 2, max: 100, required: false });
    if (boxError) e.boxMultiple = boxError;
    const bundleError = bundleOn ? numberError(bundleAmount, { min: 1 }, true) : null;
    if (bundleError) e.bundleFee = bundleError;
    const taxError = taxExcluded ? numberError(taxPct, { min: 0, max: 50 }) : null;
    if (taxError) e.tax = taxError;
    const groups = fromDrafts(feeGroups);
    if ("error" in groups) e.feeGroups = groups.error;
    const info = applyRestaurantInfo(form, { instagram, openingHours });
    if ("errors" in info) Object.assign(e, info.errors);
    setErrors(e);
    if (Object.keys(e).length || "errors" in info || "error" in groups) return;
    const tax = { pricesIncludeTax: !taxExcluded, rate: taxExcluded && taxPct !== null ? Math.round(taxPct * 100) / 10000 : initialTax.rate ?? DEFAULT_TAX_RATE };
    const feeRule: FeeRule = { amount: feeAmount ?? 0, unit: form.feeRule.unit };
    if (minQty && minQty > 1) feeRule.minQty = minQty;
    if (boxMultiple && boxMultiple > 1) feeRule.boxMultiple = boxMultiple;
    const next = { ...info.restaurant, name: form.name.trim(), description: form.description.trim(), location: form.location.trim(), menuCategories, feeRule, bundleFee: bundleOn ? bundleAmount : null, tax, feeGroups: groups };
    onSave(next, images.staleAfter(restaurantImageUrls(next)));
  };
  const cancel = () => {
    discardImages(images.orphans());
    onClose();
  };
  const setImage = (field: "coverImage" | "logo", cropField: "coverCrop" | "logoCrop") => (url: string, crop: Restaurant["coverCrop"]) => {
    images.track(url, crop?.originalUrl);
    setForm((f) => ({ ...f, [field]: url, [cropField]: crop }));
  };
  const err = (k: string) => errors[k] && <p className="mt-1 text-xs font-medium text-red-700">{errors[k]}</p>;
  const setRule = (patch: Partial<FeeRule>) => setForm((f) => ({ ...f, feeRule: { ...f.feeRule, ...patch } }));


  return (
    <Modal
      open
      onClose={cancel}
      title={initial.id ? "Edit restaurant" : "Add restaurant"}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={cancel}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={submit}>Simpan resto</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="label">Foto cover (16:9)</p>
          <ImageCropUpload kind="cover" value={form.coverImage} crop={form.coverCrop} alt={`Cover ${form.name || "resto"}`} onChange={setImage("coverImage", "coverCrop")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="rf-name">Nama resto</label>
            <input id="rf-name" className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
            {err("name")}
          </div>
          <div>
            <label className="label" htmlFor="rf-cat">Kategori</label>
            <select id="rf-cat" className="input" value={form.category} onChange={(e) => set("category", e.target.value as FoodCategory)}>
              {FOOD_CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rf-loc">Lokasi</label>
            <input id="rf-loc" className="input" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Bandung" />
            {err("location")}
          </div>
          <div>
            <label className="label" htmlFor="rf-avail">Availability</label>
            <select id="rf-avail" className="input" value={form.isAvailable ? "1" : "0"} onChange={(e) => set("isAvailable", e.target.value === "1")}>
              <option value="1">Available</option>
              <option value="0">Unavailable</option>
            </select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="rf-ig">Instagram</label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink/55">@</span>
              <input id="rf-ig" className="input pl-8" value={instagram} maxLength={80} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="namaresto" onChange={(e) => setInstagram(e.target.value)} aria-invalid={!!errors.instagram} />
            </div>
            <p className="mt-1 text-xs text-ink/55">Tanpa @. Huruf, angka, titik, dan underscore. Link profil juga boleh ditempel.</p>
            {err("instagram")}
          </div>
          <div>
            <label className="label" htmlFor="rf-address">Alamat (opsional)</label>
            <input id="rf-address" className="input" value={form.address ?? ""} maxLength={200} onChange={(e) => set("address", e.target.value)} placeholder="Jl. ..." />
          </div>
        </div>
        <OpeningHoursEditor value={openingHours} onChange={setOpeningHours} mapsQuery={{ name: form.name, location: form.location }} error={errors.openingHours} />
        <div>
          <label className="label" htmlFor="rf-desc">Deskripsi</label>
          <textarea id="rf-desc" rows={3} className="input py-3" value={form.description} onChange={(e) => set("description", e.target.value)} />
          {err("description")}
        </div>
        <fieldset className="rounded-lg border-2 border-ink p-4">
          <legend className="label -ml-1 px-1">Biaya jasa</legend>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="rf-fee">Nominal (Rp)</label>
              <NumberInput id="rf-fee" currency min={0} value={feeAmount} onValueChange={setFeeAmount} error={errors.feeAmount} />
            </div>
            <div>
              <label className="label" htmlFor="rf-unit">Satuan</label>
              <select id="rf-unit" className="input" value={form.feeRule.unit} onChange={(e) => setRule({ unit: e.target.value as FeeUnit })}>
                {FEE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="rf-min">Min. qty</label>
              <NumberInput id="rf-min" required={false} min={1} max={100} placeholder="-" value={minQty} onValueChange={setMinQty} error={errors.minQty} />
            </div>
            <div>
              <label className="label" htmlFor="rf-box">Isi box</label>
              <NumberInput id="rf-box" required={false} min={2} max={100} placeholder="-" value={boxMultiple} onValueChange={setBoxMultiple} error={errors.boxMultiple} />
            </div>
          </div>
          <p className="mt-1 text-xs text-ink/55">Min. qty dihitung dari total pcs resto ini dalam satu order. Isi box memunculkan opsi &quot;Pakai box&quot; di keranjang, totalnya wajib kelipatan angka ini.</p>
          <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_180px]">
            <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={form.bundleFee !== null && form.bundleFee !== undefined} onChange={(e) => { set("bundleFee", e.target.checked ? 35000 : null); if (e.target.checked && bundleAmount === null) setBundleAmount(35000); }} />
              Biaya jasa bundling (produk paket)
            </label>
            {form.bundleFee !== null && form.bundleFee !== undefined && (
              <NumberInput currency min={1} aria-label="Nominal biaya jasa bundling per bundling" value={bundleAmount} onValueChange={setBundleAmount} error={errors.bundleFee} />
            )}
          </div>
          <p className="mt-1 text-xs text-ink/55">Biaya jasa bundling dipakai produk yang ditandai bundling, satuannya per bundling. Minuman tanpa grup {formatFee(paymentSettings.pricing.drinkFee, "cup")} (atur di Settings).</p>
          {err("fee")}
          <div className="mt-4 border-t-2 border-dashed border-ink/30 pt-4">
            <FeeGroupsEditor value={feeGroups} onChange={setFeeGroups} error={errors.feeGroups} />
          </div>
        </fieldset>
        <TaxFields excluded={taxExcluded} ratePct={taxPct} onExcludedChange={setTaxExcluded} onRateChange={setTaxPct} error={errors.tax} />
        <div>
          <label className="label" htmlFor="rf-cats">Kategori menu (pisahkan koma)</label>
          <input id="rf-cats" className="input" value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Best Seller, Roti, Pastry" />
          {err("cats")}
        </div>
        <div>
          <p className="label">Logo (bulat)</p>
          <ImageCropUpload kind="logo" value={form.logo} crop={form.logoCrop} alt={`Logo ${form.name || "resto"}`} onChange={setImage("logo", "logoCrop")} />
        </div>
        <div>
          <p className="label">Warna placeholder</p>
          <div className="flex flex-wrap gap-2">
            {TONES.map((t) => (
              <button key={t} type="button" onClick={() => set("tone", t)} aria-label={`Warna ${t}`} aria-pressed={form.tone === t} className={cn("size-10 rounded-full border-2 border-ink", form.tone === t && "ring-4 ring-pink/40")} style={{ backgroundColor: t }} />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
            <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.featured} onChange={(e) => set("featured", e.target.checked)} /> Tampil di unggulan
          </label>
          <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
            <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.popular} onChange={(e) => set("popular", e.target.checked)} /> Populer
          </label>
          <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
            <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.viral} onChange={(e) => set("viral", e.target.checked)} /> Viral
          </label>
          <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
            <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={form.infoVerified !== false} onChange={(e) => set("infoVerified", e.target.checked)} /> Info toko sudah dicek
          </label>
        </div>
      </div>
    </Modal>
  );
}
