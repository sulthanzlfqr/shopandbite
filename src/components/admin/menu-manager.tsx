"use client";

import { useMemo, useState } from "react";
import { ModifierEditor } from "@/components/admin/modifier-editor";
import { validateModifierGroups } from "@/lib/modifiers";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, FileJson, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { ImageCropUpload, useImageSession } from "@/components/admin/image-crop-upload";
import { FoodImage } from "@/components/food-image";
import { NumberInput } from "@/components/number-input";
import { numberError } from "@/lib/number-input";
import { RestaurantLogo } from "@/components/shop/restaurant-bits";
import { AvailabilityBadge, EmptyState } from "@/components/ui";
import { productAvailabilityView } from "@/lib/availability";
import { flexibleOrdering } from "@/lib/payment-settings";
import { batchHasRestaurant } from "@/lib/batch-availability";
import { FEE_UNITS, feeGroupOf, formatFee, groupTierText, overrideShadowsGroup, resolveFee, restaurantFee, validFeeGroup } from "@/lib/fees";
import { cn, rupiah, slugify } from "@/lib/format";
import { productImageUrls } from "@/lib/image-crop";
import { newId, useStore } from "@/lib/store";
import { FOOD_CATEGORIES, isFoodCategory, productBaseCategory } from "@/lib/food-categories";
import type { Batch, FeeUnit, Product, Restaurant, StockLevel } from "@/lib/types";

const STOCK_LABEL: Record<StockLevel, string> = {
  "in-stock": "In stock",
  limited: "Limited stock",
  "sold-out": "Sold out",
};

export function MenuManager() {
  const params = useSearchParams();
  const { restaurants, products, batches, saveProduct, deleteProduct, notify, paymentSettings, setProductsFeeGroup, clearFeeOverrides } = useStore();
  const acceptDadakan = flexibleOrdering(paymentSettings);
  const [choice, setChoice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkGroup, setBulkGroup] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Product | null>(null);
  const [confirm, setConfirm] = useState<Product | null>(null);
  const restaurantId = choice ?? params.get("restaurant") ?? restaurants[0]?.id ?? "";
  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const groups = (restaurant?.feeGroups ?? []).filter(validFeeGroup);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => p.restaurantId === restaurantId).filter((p) => !s || `${p.name} ${p.category}`.toLowerCase().includes(s));
  }, [products, restaurantId, q]);

  const visibleSelected = selected.filter((id) => list.some((p) => p.id === id));
  const shadowedIds = list.filter((p) => overrideShadowsGroup(p, restaurant)).map((p) => p.id);
  const selectedShadowed = visibleSelected.filter((id) => shadowedIds.includes(id));
  const [groupBusy, setGroupBusy] = useState<string[]>([]);
  const applyGroupRate = async (ids: string[]) => {
    if (!ids.length) return;
    setGroupBusy(ids);
    try {
      await clearFeeOverrides(ids);
      notify(ids.length === 1 ? "Menu sekarang pakai tarif grup" : `${ids.length} menu sekarang pakai tarif grup`);
      setSelected((s) => s.filter((id) => !ids.includes(id)));
    } catch {
    } finally {
      setGroupBusy([]);
    }
  };
  const toggle = (id: string, on: boolean) => setSelected((s) => (on ? [...s.filter((x) => x !== id), id] : s.filter((x) => x !== id)));
  const applyBulk = async () => {
    if (!visibleSelected.length) return;
    setBulkBusy(true);
    try {
      await setProductsFeeGroup(visibleSelected, bulkGroup || null);
      notify(bulkGroup ? `Grup ${groups.find((g) => g.id === bulkGroup)?.name ?? ""} dipasang ke ${visibleSelected.length} menu` : `Grup dilepas dari ${visibleSelected.length} menu`);
      setSelected([]);
    } catch {
    } finally {
      setBulkBusy(false);
    }
  };

  const blank = (): Product => {
    const fee = resolveFee({ isBundle: false, isDrink: false, feeOverride: null }, restaurant);
    return {
      id: "",
      restaurantId,
      slug: "",
      name: "",
      description: "",
      image: "",
      imageCrop: null,
      price: 0,
      jastipFee: fee.amount,
      feeUnit: fee.unit,
      feeOverride: null,
      isBundle: false,
      isDrink: false,
      category: restaurant?.menuCategories[0] ?? "Menu",
      stock: "in-stock",
      isAvailable: true,
      excludedBatchIds: [],
      unit: "",
    };
  };

  return (
    <>
      <PageHeader
        kicker="Menu management"
        title="Menu"
        actions={
          <>
            <Link href="/admin/menu/import" className="btn-ghost btn-sm min-h-11">
              <FileJson className="size-4" /> Import menu (JSON)
            </Link>
            <button type="button" className="btn-primary btn-sm min-h-11" disabled={!restaurant} onClick={() => setEditing(blank())}>
              <Plus className="size-4" /> Add menu item
            </button>
          </>
        }
      />

      {restaurants.length === 0 ? (
        <EmptyState title="Belum ada resto" body="Tambah resto dulu di halaman Restaurants." />
      ) : (
        <>
          <div data-testid="resto-chips" className="no-scrollbar -mx-4 mb-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {restaurants.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setChoice(r.id)}
                aria-pressed={r.id === restaurantId}
                className={cn("flex min-h-12 max-w-[16rem] shrink-0 snap-start items-center gap-2 rounded-full border-2 border-ink py-1 pr-4 pl-1 text-sm font-bold", r.id === restaurantId ? "bg-pink text-ink" : "bg-paper hover:bg-pink-soft")}
              >
                <RestaurantLogo restaurant={r} className="size-9 shrink-0 text-[11px]" />
                <span className="min-w-0 truncate">{r.name}</span>
                <span className="shrink-0 opacity-60">{products.filter((p) => p.restaurantId === r.id).length}</span>
              </button>
            ))}
          </div>

          <div className="panel mb-5 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink/50" />
              <input className="input pl-10" placeholder={`Cari menu ${restaurant?.name ?? ""}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari menu" />
            </div>
          </div>

          {shadowedIds.length > 0 && (
            <div data-testid="fee-override-warning" role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-yellow-soft p-4">
              <p className="flex min-w-0 items-start gap-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span><strong>Override menutupi grup biaya jasa</strong> di {shadowedIds.length} menu. Tingkatan grupnya gak pernah dipakai selama override ini ada.</span>
              </p>
              <button type="button" className="btn-primary btn-sm min-h-11" disabled={groupBusy.length > 0} onClick={() => applyGroupRate(shadowedIds)}>
                Pakai tarif grup untuk {shadowedIds.length} menu
              </button>
            </div>
          )}

          {groups.length > 0 && list.length > 0 && (
            <div data-testid="bulk-fee-group" className="panel mb-5 flex flex-wrap items-end gap-3 p-4">
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={visibleSelected.length === list.length} onChange={(e) => setSelected(e.target.checked ? list.map((p) => p.id) : [])} aria-label="Pilih semua menu" />
                {visibleSelected.length} dipilih
              </label>
              <div className="min-w-[12rem] flex-1">
                <label className="label" htmlFor="bulk-group">Grup biaya jasa</label>
                <select id="bulk-group" className="input" value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)}>
                  <option value="">Tanpa grup (aturan biasa)</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name} · {groupTierText(g)}</option>)}
                </select>
              </div>
              <button type="button" className="btn-primary btn-sm min-h-11" disabled={!visibleSelected.length || bulkBusy} onClick={applyBulk}>
                Pasang grup ke menu terpilih
              </button>
              {selectedShadowed.length > 0 && (
                <button type="button" data-testid="bulk-use-group-rate" className="btn-ghost btn-sm min-h-11" disabled={groupBusy.length > 0} onClick={() => applyGroupRate(selectedShadowed)}>
                  Pakai tarif grup untuk menu terpilih ({selectedShadowed.length})
                </button>
              )}
            </div>
          )}

          {list.length === 0 ? (
            <EmptyState title="Belum ada menu" body="Tambahkan menu pertama untuk resto ini." />
          ) : (
            <>
              <div className="panel hidden overflow-hidden md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b-2 border-ink bg-cream text-[11px] tracking-wider uppercase">
                    <tr>
                      <th className="px-4 py-3">Menu</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3 text-right">Harga</th>
                      <th className="px-4 py-3 text-right">Biaya jasa</th>
                      <th className="px-4 py-3">Availability</th>
                      <th className="hidden px-4 py-3 lg:table-cell">Batch</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/15">
                    {list.map((p) => {
                      const view = productAvailabilityView(p, restaurant, batches, acceptDadakan);
                      return (
                      <tr key={p.id} className="hover:bg-cream">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {groups.length > 0 && <input type="checkbox" className="size-5 shrink-0 accent-[#F28AB8]" checked={selected.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} aria-label={`Pilih ${p.name}`} />}
                            <FoodImage src={p.image} alt={p.name} label="" tone={restaurant?.tone} className="size-12 shrink-0 rounded-md border-2 border-ink" />
                            <div className="min-w-0">
                              <p className="truncate font-semibold">{p.name}</p>
                              <p className="text-xs text-ink/50">{p.unit}{p.isDemo ? " · demo" : ""}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">{p.category}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{rupiah(p.price)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span className="block text-pink-deep">{formatFee(p.jastipFee, p.feeUnit)}</span>
                          <span className="text-[11px] text-ink/50">{feeSourceLabel(p, restaurant)}</span>
                          {shadowedIds.includes(p.id) && <ShadowWarning busy={groupBusy.includes(p.id)} onUse={() => applyGroupRate([p.id])} />}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <AvailabilityBadge value={view.availability} />
                            <span className="text-[11px] text-ink/50">{STOCK_LABEL[p.stock]}</span>
                          </div>
                        </td>
                        <td data-testid="menu-option" className="hidden px-4 py-3 text-xs lg:table-cell">{view.label}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`} className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-yellow"><Pencil className="size-4" /></button>
                            <button type="button" onClick={() => setConfirm(p)} aria-label={`Hapus ${p.name}`} className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100"><Trash2 className="size-4" /></button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
                {list.map((p) => {
                  const view = productAvailabilityView(p, restaurant, batches, acceptDadakan);
                  return (
                    <li key={p.id} data-testid="menu-card" className="panel min-w-0 overflow-hidden p-3">
                      <div className="flex min-w-0 gap-3">
                        {groups.length > 0 && <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#F28AB8]" checked={selected.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} aria-label={`Pilih ${p.name}`} />}
                        <FoodImage src={p.image} alt={p.name} label="" tone={restaurant?.tone} className="size-16 shrink-0 rounded-md border-2 border-ink" />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 font-semibold break-words">{p.name}</p>
                          <p className="truncate text-xs text-ink/50">{p.category}{p.isDemo ? " · demo" : ""}</p>
                          <p className="mt-1 text-sm font-semibold tabular-nums">{rupiah(p.price)}</p>
                          <p className="text-xs break-words text-pink-deep">+{formatFee(p.jastipFee, p.feeUnit)} <span className="text-ink/50">{feeSourceLabel(p, restaurant)}</span></p>
                          {shadowedIds.includes(p.id) && <ShadowWarning busy={groupBusy.includes(p.id)} onUse={() => applyGroupRate([p.id])} />}
                        </div>
                      </div>
                      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <AvailabilityBadge value={view.availability} />
                        <span data-testid="menu-option" className="min-w-0 text-[11px] break-words text-ink/60">{view.label}</span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t-2 border-dashed border-ink/20 pt-3">
                        <button type="button" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`} className="btn-ghost btn-sm min-h-11"><Pencil className="size-4" /> Edit</button>
                        <button type="button" onClick={() => setConfirm(p)} aria-label={`Hapus ${p.name}`} className="btn-ghost btn-sm min-h-11 hover:!bg-red-100"><Trash2 className="size-4" /> Hapus</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      {editing && restaurant && (
        <MenuForm
          initial={editing}
          restaurant={restaurant}
          categories={restaurant.menuCategories}
          batches={batches}
          onClose={() => setEditing(null)}
          onSave={(p, discard) => {
            const isNew = !products.some((x) => x.id === p.id);
            const base = slugify(p.name);
            saveProduct({
              ...p,
              id: p.id || newId("m"),
              slug: !isNew && p.slug ? p.slug : `${base}-${Date.now().toString(36).slice(-4)}`,
              isAvailable: p.stock !== "sold-out",
              isDemo: isNew ? false : p.isDemo,
            }, discard);
            notify(isNew ? "Menu ditambahkan" : "Menu diperbarui");
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Hapus menu?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirm(null)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600" onClick={() => { if (confirm) { deleteProduct(confirm.id); notify("Menu dihapus"); } setConfirm(null); }}>Ya, hapus</button>
          </div>
        }
      >
        <p className="text-sm"><strong>{confirm?.name}</strong> akan dihapus dari menu dan keranjang customer. Order lama tetap tersimpan.</p>
      </Modal>
    </>
  );
}

function ShadowWarning({ busy, onUse }: { busy: boolean; onUse: () => void }) {
  return (
    <span data-testid="fee-override-shadow" className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-left text-[11px] font-semibold text-red-700 md:justify-end">
      <span className="inline-flex items-center gap-1"><AlertTriangle className="size-3.5 shrink-0" /> Override menutupi grup biaya jasa</span>
      <button type="button" className="min-h-9 rounded-md border-2 border-ink bg-paper px-2 text-ink hover:bg-yellow disabled:opacity-50" disabled={busy} onClick={onUse}>
        Pakai tarif grup
      </button>
    </span>
  );
}

function feeSourceLabel(p: Product, restaurant: Restaurant | undefined) {
  const resolved = resolveFee(p, restaurant);
  const source = resolved.source;
  if (source === "product") {
    const shadowed = overrideShadowsGroup(p, restaurant) ? feeGroupOf(p, restaurant) : null;
    return shadowed ? `override produk, grup ${shadowed.name} gak dipakai` : "override produk";
  }
  if (source === "group") {
    const group = feeGroupOf(p, restaurant);
    return group ? `grup ${group.name}: ${groupTierText(group)}` : "grup";
  }
  if (source === "bundle") return "biaya jasa bundling resto";
  if (source === "drink") return "biaya jasa minuman";
  if (source === "restaurant") return "ikut resto";
  return "biaya jasa lama";
}

function MenuForm({
  initial,
  restaurant,
  categories,
  batches,
  onClose,
  onSave,
}: {
  initial: Product;
  restaurant: Restaurant;
  categories: string[];
  batches: Batch[];
  onClose: () => void;
  onSave: (p: Product, discard: string[]) => void;
}) {
  const { discardImages, paymentSettings } = useStore();
  const drinkFee = paymentSettings.pricing.drinkFee;
  const images = useImageSession(productImageUrls(initial));
  const [form, setForm] = useState<Product>({ ...initial, imageCrop: initial.imageCrop ?? null });
  const [price, setPrice] = useState<number | null>(initial.price || null);
  const [feeAmount, setFeeAmount] = useState<number | null>(initial.feeOverride?.amount ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setForm((f) => ({ ...f, [k]: v }));
  const cats = Array.from(new Set([...categories, form.category].filter(Boolean)));
  const setImage = (url: string, crop: Product["imageCrop"]) => {
    images.track(url, crop?.originalUrl);
    setForm((f) => ({ ...f, image: url, imageCrop: crop }));
  };
  const cancel = () => {
    discardImages(images.orphans());
    onClose();
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 3) e.name = "Nama minimal 3 karakter";
    const priceError = numberError(price, { min: 1 }, true);
    if (priceError) e.price = priceError;
    const feeError = form.feeOverride ? numberError(feeAmount, { min: 0 }, true) : null;
    if (feeError) e.jastipFee = feeError;
    if (form.description.trim().length < 5) e.description = "Deskripsi minimal 5 karakter";
    const modifiers = validateModifierGroups(form.modifiers ?? []);
    if ("error" in modifiers) e.modifiers = modifiers.error;
    setErrors(e);
    if (Object.keys(e).length || "error" in modifiers) return;
    const next = { ...form, modifiers, price: price ?? 0, feeOverride: form.feeOverride ? { ...form.feeOverride, amount: feeAmount ?? 0 } : null, name: form.name.trim(), description: form.description.trim() };
    onSave(next, images.staleAfter(productImageUrls(next)));
  };
  const err = (k: string) => errors[k] && <p className="mt-1 text-xs font-medium text-red-700">{errors[k]}</p>;
  const autoCategory = productBaseCategory({ ...form, foodCategory: null }, restaurant);
  const inherited = restaurantFee(form, restaurant, { drinkFee });
  const fee = resolveFee(form, restaurant, { drinkFee });


  return (
    <Modal
      open
      onClose={cancel}
      title={initial.id ? "Edit menu item" : "Add menu item"}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={cancel}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={submit}>Simpan menu</button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[176px_1fr]">
        <div>
          <p className="label">Foto (1:1)</p>
          <ImageCropUpload kind="menu" value={form.image} crop={form.imageCrop} alt={form.name || "Foto menu"} onChange={setImage} />
        </div>
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="mf-name">Nama menu</label>
            <input id="mf-name" className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
            {err("name")}
          </div>
        </div>
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="mf-cat">Kategori</label>
            <select id="mf-cat" className="input" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mf-price">Harga (Rp)</label>
            <NumberInput id="mf-price" currency min={1} value={price} onValueChange={setPrice} error={errors.price} />
          </div>
          <div>
            <label className="label" htmlFor="mf-stock">Availability</label>
            <select id="mf-stock" className="input" value={form.stock} onChange={(e) => set("stock", e.target.value as StockLevel)}>
              {(Object.keys(STOCK_LABEL) as StockLevel[]).map((s) => <option key={s} value={s}>{STOCK_LABEL[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mf-unit">Satuan</label>
            <input id="mf-unit" className="input" value={form.unit ?? ""} onChange={(e) => set("unit", e.target.value)} placeholder="1 loaf / isi 6" />
          </div>
          <label className="flex min-h-12 items-center gap-3 self-end rounded-md border-2 border-ink bg-paper px-4 text-sm font-semibold">
            <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={!!form.popular} onChange={(e) => set("popular", e.target.checked)} />
            Menu favorit
          </label>
          <div>
            <label className="label" htmlFor="mf-food-cat">Kategori di beranda</label>
            <select id="mf-food-cat" className="input" value={isFoodCategory(form.foodCategory) ? form.foodCategory : ""} onChange={(e) => set("foodCategory", isFoodCategory(e.target.value) ? e.target.value : null)}>
              <option value="">Otomatis ({autoCategory ?? "ikut resto"})</option>
              {FOOD_CATEGORIES.filter((c) => c.name !== "Viral Food").map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <label className="flex min-h-12 items-center gap-3 self-end rounded-md border-2 border-ink bg-paper px-4 text-sm font-semibold">
            <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={!!form.viral} onChange={(e) => set("viral", e.target.checked)} />
            Viral
          </label>
        </div>
        <fieldset className="rounded-lg border-2 border-ink p-4 sm:col-span-2">
          <legend className="label -ml-1 px-1">Biaya jasa</legend>
          <p className="text-sm">
            Biaya jasa dari resto: <strong>{inherited ? formatFee(inherited.amount, inherited.unit) : "belum diatur"}</strong>
            <span className="ml-2 text-ink/60">· dipakai: <strong className="text-pink-deep">{formatFee(fee.amount, fee.unit)}</strong></span>
          </p>
          {(restaurant.feeGroups ?? []).filter(validFeeGroup).length > 0 && (
            <div className="mt-3 max-w-md">
              <label className="label" htmlFor="mf-fee-group">Grup biaya jasa</label>
              <select id="mf-fee-group" className="input" value={form.feeGroupId ?? ""} onChange={(e) => set("feeGroupId", e.target.value || null)}>
                <option value="">Tanpa grup (aturan biasa)</option>
                {(restaurant.feeGroups ?? []).filter(validFeeGroup).map((g) => <option key={g.id} value={g.id}>{g.name} · {groupTierText(g)}</option>)}
              </select>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-3">
            <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.isBundle} onChange={(e) => set("isBundle", e.target.checked)} /> Produk bundling
            </label>
            <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.isDrink} onChange={(e) => set("isDrink", e.target.checked)} /> Minuman
            </label>
            <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!form.feeOverride} onChange={(e) => { setFeeAmount(fee.amount); set("feeOverride", e.target.checked ? { amount: fee.amount, unit: fee.unit } : null); }} /> Override fee produk ini
            </label>
          </div>
          {form.feeOverride && feeGroupOf(form, restaurant) && (
            <div data-testid="form-override-shadow" role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-ink bg-yellow-soft p-3 text-sm">
              <span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> Override menutupi grup biaya jasa {feeGroupOf(form, restaurant)!.name}. Tingkatannya gak akan dipakai.</span>
              <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => set("feeOverride", null)}>Pakai tarif grup</button>
            </div>
          )}
          {form.feeOverride && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="mf-fee">Override biaya jasa (Rp)</label>
                <NumberInput id="mf-fee" currency min={0} value={feeAmount} onValueChange={setFeeAmount} error={errors.jastipFee} />
              </div>
              <div>
                <label className="label" htmlFor="mf-fee-unit">Satuan</label>
                <select id="mf-fee-unit" className="input" value={form.feeOverride.unit} onChange={(e) => set("feeOverride", { ...form.feeOverride!, unit: e.target.value as FeeUnit })}>
                  {FEE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
          )}
          <p className="mt-2 text-xs text-ink/55">Urutan biaya jasa: override produk, lalu grup biaya jasa (bertingkat), lalu minuman ({formatFee(drinkFee, "cup")}), lalu biaya jasa bundling resto, lalu biaya jasa resto.
 Tanpa override, biaya jasa otomatis ikut berubah kalau biaya jasa resto diubah. Minuman ikut jastip, jadi pastikan masuk batch.</p>
        </fieldset>
        <div className="sm:col-span-2">
          <p className="label">Batch</p>
          {batches.filter((b) => b.status !== "completed").length === 0 ? (
            <p className="text-sm text-ink/60">Belum ada batch aktif.</p>
          ) : (
            <ul className="space-y-2">
              {batches.filter((b) => b.status !== "completed").map((b) => {
                const restaurantIn = batchHasRestaurant(b, form.restaurantId);
                const excluded = (form.excludedBatchIds ?? []).includes(b.id);
                return (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-paper px-3 py-2">
                    <span className="text-sm font-semibold">#{b.number} {b.name} <span className="font-normal opacity-70">({b.status})</span></span>
                    {restaurantIn ? (
                      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-ink"
                          checked={excluded}
                          onChange={(e) => {
                            const rest = (form.excludedBatchIds ?? []).filter((x) => x !== b.id);
                            set("excludedBatchIds", e.target.checked ? [...rest, b.id] : rest);
                          }}
                        />
                        Gak ikut batch ini
                      </label>
                    ) : (
                      <span className="text-xs text-ink/60">Resto gak ikut batch ini</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-1 text-xs text-ink/55">Menu otomatis ikut semua batch yang mengikutsertakan restonya. Centang cuma kalau menu ini mau dikecualikan.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="mf-desc">Deskripsi</label>
          <textarea id="mf-desc" rows={3} className="input py-3" value={form.description} onChange={(e) => set("description", e.target.value)} />
          {err("description")}
        </div>
        <details className="rounded-lg border-2 border-ink bg-paper p-3 sm:col-span-2" open={(form.modifiers?.length ?? 0) > 0}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Pilihan varian ({form.modifiers?.length ?? 0} grup, opsional)</summary>
          <p className="mb-3 text-xs text-ink/60">Dipakai buat pre-order jasa antri, mis. Suhu: Panas/Dingin, Es: Normal/Less ice (tampil kalau Dingin).</p>
          <ModifierEditor value={form.modifiers ?? []} onChange={(mods) => set("modifiers", mods)} />
          {err("modifiers")}
        </details>
        {form.isDemo && (
          <label className="flex min-h-11 items-center gap-3 rounded-md border-2 border-dashed border-ink bg-yellow/40 px-4 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" className="size-5" checked={!form.isDemo} onChange={() => set("isDemo", false)} />
            Tandai sudah sesuai menu asli (hapus label demo)
          </label>
        )}
      </div>
    </Modal>
  );
}
