"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { ImageUploadButton } from "@/components/admin/image-upload";
import { RestaurantCover, RestaurantLogo } from "@/components/shop/restaurant-bits";
import { EmptyState } from "@/components/ui";
import { FOOD_CATEGORIES } from "@/lib/mock-data";
import { DEFAULT_FEE_RULE, FEE_MATCH_LABEL, FEE_UNITS, feeRuleSummary } from "@/lib/fees";
import { cn, slugify } from "@/lib/format";
import { newId, useStore } from "@/lib/store";
import type { FeeOverride, FeeOverrideMatch, FeeRule, FeeUnit, FoodCategory, Restaurant } from "@/lib/types";

const TONES = ["#FFE08A", "#E47AB5", "#F28AB8", "#65B77C", "#3D2E36", "#F5C7DE"];

const blank: Restaurant = {
  id: "",
  slug: "",
  name: "",
  description: "",
  coverImage: "",
  logo: "",
  tone: "#F7A8C9",
  category: "Roti & Bakery",
  location: "Bandung",
  isAvailable: true,
  menuCategories: ["Best Seller"],
  featured: true,
  createdAt: "",
  feeRule: { ...DEFAULT_FEE_RULE },
  feeOverrides: [],
};

const MATCHES: FeeOverrideMatch[] = ["bundle", "drink"];

export default function RestaurantsAdminPage() {
  const { restaurants, products, saveRestaurant, deleteRestaurant, notify } = useStore();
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
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={() => setEditing({ ...blank })}>
            <Plus className="size-4" /> Add restaurant
          </button>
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
                  <p className="mt-1 text-xs font-semibold text-pink-deep">{feeRuleSummary(r) || "Fee jastip belum diatur"}</p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link href={`/admin/menu?restaurant=${r.id}`} className="btn-dark btn-sm min-h-10"><UtensilsCrossed className="size-4" /> Kelola menu</Link>
                    <button type="button" onClick={() => setEditing(r)} className="btn-ghost btn-sm min-h-10"><Pencil className="size-4" /> Edit</button>
                    <Link href={`/restaurants/${r.slug}`} target="_blank" aria-label="Lihat halaman resto" className="grid size-10 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-pink-soft"><ExternalLink className="size-4" /></Link>
                    <button type="button" onClick={() => setConfirm(r)} aria-label={`Hapus ${r.name}`} className="grid size-10 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100"><Trash2 className="size-4" /></button>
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
          onSave={(r) => {
            const isNew = !restaurants.some((x) => x.id === r.id);
            const base = slugify(r.name);
            const taken = restaurants.some((x) => x.slug === base && x.id !== r.id);
            saveRestaurant({
              ...r,
              id: r.id || newId("r-"),
              slug: !isNew && r.slug ? r.slug : taken ? `${base}-${Date.now().toString(36).slice(-4)}` : base,
              createdAt: r.createdAt || new Date().toISOString().slice(0, 10),
            });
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

function RestaurantForm({ initial, onClose, onSave }: { initial: Restaurant; onClose: () => void; onSave: (r: Restaurant) => void }) {
  const { uploadImage } = useStore();
  const [form, setForm] = useState<Restaurant>({ ...initial, feeRule: initial.feeRule ?? { ...DEFAULT_FEE_RULE }, feeOverrides: initial.feeOverrides ?? [] });
  const [cats, setCats] = useState(initial.menuCategories.join(", "));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Restaurant>(k: K, v: Restaurant[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const e: Record<string, string> = {};
    const menuCategories = cats.split(",").map((c) => c.trim()).filter(Boolean);
    if (form.name.trim().length < 2) e.name = "Nama minimal 2 karakter";
    if (form.description.trim().length < 10) e.description = "Deskripsi minimal 10 karakter";
    if (form.location.trim().length < 3) e.location = "Lokasi wajib diisi";
    if (menuCategories.length === 0) e.cats = "Minimal 1 kategori menu";
    const rule = form.feeRule;
    if (!(rule.amount >= 0)) e.fee = "Fee tidak boleh negatif";
    if (rule.minQty !== undefined && !(Number.isInteger(rule.minQty) && rule.minQty >= 1)) e.fee = "Minimal qty harus bilangan bulat ≥ 1";
    if (rule.boxMultiple !== undefined && !(Number.isInteger(rule.boxMultiple) && rule.boxMultiple >= 2)) e.fee = "Isi box harus bilangan bulat ≥ 2";
    if ((form.feeOverrides ?? []).some((o) => !(o.amount >= 0))) e.fee = "Fee khusus tidak boleh negatif";
    setErrors(e);
    if (Object.keys(e).length) return;
    const feeRule: FeeRule = { amount: rule.amount, unit: rule.unit };
    if (rule.minQty && rule.minQty > 1) feeRule.minQty = rule.minQty;
    if (rule.boxMultiple && rule.boxMultiple > 1) feeRule.boxMultiple = rule.boxMultiple;
    onSave({ ...form, name: form.name.trim(), description: form.description.trim(), location: form.location.trim(), menuCategories, feeRule, feeOverrides: form.feeOverrides ?? [] });
  };
  const err = (k: string) => errors[k] && <p className="mt-1 text-xs font-medium text-red-700">{errors[k]}</p>;
  const setRule = (patch: Partial<FeeRule>) => setForm((f) => ({ ...f, feeRule: { ...f.feeRule, ...patch } }));
  const optionalInt = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const overrideOf = (m: FeeOverrideMatch) => (form.feeOverrides ?? []).find((o) => o.match === m);
  const setOverride = (m: FeeOverrideMatch, next: FeeOverride | null) =>
    setForm((f) => ({ ...f, feeOverrides: [...(f.feeOverrides ?? []).filter((o) => o.match !== m), ...(next ? [next] : [])] }));
  const upload = (kind: "restaurant-cover" | "restaurant-logo", field: "coverImage" | "logo") => async (file: File) => {
    const id = form.id || newId("r-");
    if (!form.id) set("id", id);
    const url = await uploadImage(kind, id, file);
    set(field, url);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? "Edit restaurant" : "Add restaurant"}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={submit}>Simpan resto</button>
        </div>
      }
    >
      <div className="space-y-4">
        <RestaurantCover key={form.coverImage} restaurant={{ ...form, name: form.name || "Nama resto" }} className="aspect-[16/7] w-full rounded-lg border-2 border-ink" />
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
        <div>
          <label className="label" htmlFor="rf-desc">Deskripsi</label>
          <textarea id="rf-desc" rows={3} className="input py-3" value={form.description} onChange={(e) => set("description", e.target.value)} />
          {err("description")}
        </div>
        <fieldset className="rounded-lg border-2 border-ink p-4">
          <legend className="label -ml-1 px-1">Fee jastip</legend>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="rf-fee">Nominal (Rp)</label>
              <input id="rf-fee" type="number" inputMode="numeric" min={0} step={1000} className="input" value={form.feeRule.amount} onChange={(e) => setRule({ amount: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label" htmlFor="rf-unit">Satuan</label>
              <select id="rf-unit" className="input" value={form.feeRule.unit} onChange={(e) => setRule({ unit: e.target.value as FeeUnit })}>
                {FEE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="rf-min">Min. qty</label>
              <input id="rf-min" type="number" inputMode="numeric" min={1} className="input" value={form.feeRule.minQty ?? ""} placeholder="-" onChange={(e) => setRule({ minQty: optionalInt(e.target.value) })} />
            </div>
            <div>
              <label className="label" htmlFor="rf-box">Isi box</label>
              <input id="rf-box" type="number" inputMode="numeric" min={2} className="input" value={form.feeRule.boxMultiple ?? ""} placeholder="-" onChange={(e) => setRule({ boxMultiple: optionalInt(e.target.value) })} />
            </div>
          </div>
          <p className="mt-1 text-xs text-ink/55">Min. qty dihitung dari total pcs resto ini dalam satu order. Isi box memunculkan opsi &quot;Pakai box&quot; di keranjang, totalnya wajib kelipatan angka ini.</p>
          <div className="mt-4 space-y-3">
            {MATCHES.map((m) => {
              const o = overrideOf(m);
              return (
                <div key={m} className="grid items-end gap-3 sm:grid-cols-[1fr_140px_120px]">
                  <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm font-semibold">
                    <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={!!o} onChange={(e) => setOverride(m, e.target.checked ? { match: m, amount: form.feeRule.amount, unit: m === "drink" ? "cup" : "bundling" } : null)} />
                    Fee khusus {FEE_MATCH_LABEL[m].toLowerCase()}
                  </label>
                  {o && (
                    <>
                      <input type="number" inputMode="numeric" min={0} step={1000} aria-label={"Nominal fee " + FEE_MATCH_LABEL[m]} className="input" value={o.amount} onChange={(e) => setOverride(m, { ...o, amount: Number(e.target.value) })} />
                      <select aria-label={"Satuan fee " + FEE_MATCH_LABEL[m]} className="input" value={o.unit} onChange={(e) => setOverride(m, { ...o, unit: e.target.value as FeeUnit })}>
                        {FEE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {err("fee")}
        </fieldset>
        <div>
          <label className="label" htmlFor="rf-cats">Kategori menu (pisahkan koma)</label>
          <input id="rf-cats" className="input" value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Best Seller, Roti, Pastry" />
          {err("cats")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="rf-cover">URL foto cover</label>
            <input id="rf-cover" className="input" value={form.coverImage} onChange={(e) => set("coverImage", e.target.value)} placeholder="https://..." />
            <ImageUploadButton className="mt-2" label="Upload cover" onUpload={upload("restaurant-cover", "coverImage")} />
          </div>
          <div>
            <label className="label" htmlFor="rf-logo">URL logo</label>
            <input id="rf-logo" className="input" value={form.logo} onChange={(e) => set("logo", e.target.value)} placeholder="https://..." />
            <div className="mt-2 flex items-start gap-3">
              <RestaurantLogo key={form.logo} restaurant={{ ...form, name: form.name || "Nama resto" }} className="size-10 shrink-0 text-xs" />
              <ImageUploadButton label="Upload logo" onUpload={upload("restaurant-logo", "logo")} />
            </div>
          </div>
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
            <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={form.infoVerified !== false} onChange={(e) => set("infoVerified", e.target.checked)} /> Info toko sudah dicek
          </label>
        </div>
      </div>
    </Modal>
  );
}
