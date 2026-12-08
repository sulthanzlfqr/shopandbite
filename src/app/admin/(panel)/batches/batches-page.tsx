"use client";

import Link from "next/link";
import { useState } from "react";
import { NumberInput } from "@/components/number-input";
import { numberError } from "@/lib/number-input";
import { CalendarDays, Clock, ListPlus, Loader2, Pencil, Plus, Printer, ShoppingBasket, Trash2, Users, Zap } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { BatchStatusBadge, EmptyState } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { cn, formatDateTime, formatDay, rupiah } from "@/lib/format";
import { dadakanDays } from "@/lib/dadakan";
import { hubHref } from "@/lib/shopping-hub";
import { useStore } from "@/lib/store";
import { batchHasRestaurant, countProductsInBatch } from "@/lib/batch-availability";
import { includeAllMessage, planIncludeAll } from "@/lib/batch-include";
import { apiFetch, errorMessage } from "@/lib/api";
import type { Batch, BatchStatus, Product, Restaurant } from "@/lib/types";

const STATUSES: BatchStatus[] = ["open", "closed", "completed"];

export default function BatchesPage() {
  const { batches, orders, products, restaurants, saveBatch, deleteBatch, notify } = useStore();
  const [editing, setEditing] = useState<Batch | null>(null);
  const [confirm, setConfirm] = useState<Batch | null>(null);
  const [filter, setFilter] = useState<BatchStatus | "all">("all");
  const [includeFor, setIncludeFor] = useState<Batch | null>(null);

  const days = dadakanDays(orders);
  const sorted = [...batches]
    .filter((b) => filter === "all" || b.status === filter)
    .sort((a, b) => b.number - a.number);

  const startNew = () => {
    const nextNo = Math.max(0, ...batches.map((b) => b.number)) + 1;
    setEditing({ id: "", number: nextNo, name: "", shoppingDate: "", deadline: "", status: "closed", capacity: 50, restaurantIds: restaurants.map((r) => r.id) });
  };

  return (
    <>
      <PageHeader
        kicker="Jastip batch management"
        title="Batches"
        actions={
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={startNew}>
            <Plus className="size-4" /> Create batch
          </button>
        }
      />

      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto">
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={cn("min-h-10 shrink-0 rounded-full border-2 border-ink px-4 text-xs font-bold uppercase", filter === s ? "bg-pink text-ink" : "bg-paper")}
          >
            {s === "all" ? "Semua" : s}
          </button>
        ))}
      </div>

      {sorted.length === 0 ? (
        <EmptyState title="Belum ada batch" body="Buat batch baru untuk mulai menerima order." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((b) => {
            const count = orders.filter((o) => o.batchId === b.id && o.status !== "cancelled").length;
            const paid = orders.filter((o) => o.batchId === b.id && o.paymentStatus === "paid").length;
            const pct = Math.min(100, Math.round((count / Math.max(1, b.capacity)) * 100));
            return (
              <article key={b.id} className={cn("flex flex-col rounded-xl border-2 border-ink p-5", b.status === "open" ? "bg-paper shadow-hard-pink" : "bg-paper")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="kicker text-[10px] text-pink-deep">Batch #{b.number}</p>
                    <p className="font-display text-2xl font-bold">{b.name}</p>
                  </div>
                  <BatchStatusBadge value={b.status} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="flex gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-ink/50" /><div><dt className="text-[11px] text-ink/50 uppercase">Deadline</dt><dd className="font-semibold">{b.deadline ? formatDateTime(b.deadline) : "-"}</dd></div></div>
                  <div className="flex gap-2"><CalendarDays className="mt-0.5 size-4 shrink-0 text-ink/50" /><div><dt className="text-[11px] text-ink/50 uppercase">Shopping</dt><dd className="font-semibold">{b.shoppingDate ? formatDay(b.shoppingDate) : "-"}</dd></div></div>
                </dl>
                <div className="mt-4">
                  <div className="flex justify-between text-xs">
                    <span className="flex items-center gap-1"><Users className="size-3.5" /> {count} order / {b.capacity} kapasitas</span>
                    <span className="font-semibold">{paid} paid</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full border border-ink bg-cream">
                    <div className={cn("h-full", pct >= 90 ? "bg-pink-deep" : "bg-ink")} style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <p className="mt-3 text-xs text-ink/60">{restaurants.filter((r) => batchHasRestaurant(b, r.id)).length} resto · {countProductsInBatch(products, b)} menu ikut batch ini</p>
                <button type="button" className="btn-ghost btn-sm mt-3 min-h-11 w-full" onClick={() => setIncludeFor(b)}>
                  <ListPlus className="size-4" /> Masukkan semua resto & menu aktif
                </button>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href={hubHref({ group: b.id })} className="btn-primary btn-sm min-h-11">
                    <ShoppingBasket className="size-4" /> Mode belanja
                  </Link>
                  <Link href={`/admin/print?batch=${encodeURIComponent(b.id)}`} className="btn-ghost btn-sm min-h-11">
                    <Printer className="size-4" /> Cetak label
                  </Link>
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  <select
                    aria-label={`Status ${batchLabel(b)}`}
                    className="input min-h-10 flex-1 py-0 text-sm"
                    value={b.status}
                    onChange={async (e) => {
                      const status = e.target.value as BatchStatus;
                      if (await saveBatch({ ...b, status })) notify(`Batch #${b.number} → ${status}`);
                    }}
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                  </select>
                  <button type="button" onClick={() => setEditing(b)} className="btn-ghost btn-sm min-h-11"><Pencil className="size-4" /> Edit</button>
                  <button type="button" onClick={() => setConfirm(b)} aria-label="Hapus batch" className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100"><Trash2 className="size-4" /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section className="mt-10">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold"><Zap className="size-5 text-pink-deep" /> Order dadakan per tanggal</h2>
        <p className="mt-1 text-sm text-ink/60">Order dadakan yang udah diterima, dikelompokkan per tanggal belanja.</p>
        {days.length === 0 ? (
          <p className="mt-4 rounded-xl border-2 border-dashed border-ink/40 p-5 text-sm text-ink/60">Belum ada order dadakan yang diterima.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {days.map((d) => (
              <article key={d.key} className="rounded-xl border-2 border-ink bg-paper p-5">
                <p className="kicker text-[10px] text-pink-deep">Dadakan</p>
                <p className="font-display text-2xl font-bold">{formatDay(d.date)}</p>
                <p className="mt-2 text-sm">{d.orders} order · {d.paid} lunas{d.unpaid ? ` · ${d.unpaid} belum bayar` : ""}</p>
                <p className="text-xs text-ink/60">Total lunas {rupiah(d.total)}</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href={hubHref({ group: d.key })} className="btn-primary btn-sm min-h-11">
                    <ShoppingBasket className="size-4" /> Mode belanja
                  </Link>
                  <Link href={`/admin/print?batch=${encodeURIComponent(d.key)}`} className="btn-ghost btn-sm min-h-11">
                    <Printer className="size-4" /> Cetak label
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {includeFor && <IncludeAllModal batch={includeFor} restaurants={restaurants} products={products} onClose={() => setIncludeFor(null)} onDone={(msg) => { notify(msg); setIncludeFor(null); }} />}

      {editing && (
        <BatchForm
          initial={editing}
          restaurants={restaurants}
          products={products}
          onClose={() => setEditing(null)}
          onSave={async (b) => {
            if (!(await saveBatch(b))) return;
            notify(b.id ? "Batch diperbarui" : "Batch dibuat");
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Hapus batch?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirm(null)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600" onClick={async () => { const target = confirm; setConfirm(null); if (target && (await deleteBatch(target.id))) notify("Batch dihapus"); }}>Ya, hapus</button>
          </div>
        }
      >
        <p className="text-sm"><strong>{confirm && batchLabel(confirm)}</strong> akan dihapus. Order yang sudah masuk tetap tersimpan di menu Orders.</p>
      </Modal>
    </>
  );
}

export function IncludeAllModal({ batch, restaurants, products, onClose, onDone }: { batch: Batch; restaurants: Restaurant[]; products: Product[]; onClose: () => void; onDone: (message: string, restaurantIds: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = planIncludeAll(batch.id, restaurants, products);
  const name = batch.name || `#${batch.number}`;
  const confirm = async () => {
    if (!batch.id) return onDone(includeAllMessage(plan, name), plan.restaurantIds);
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ restaurantCount: number; productCount: number }>("/api/admin/batches/include-all", "POST", { batchId: batch.id });
      onDone(includeAllMessage(res, name), plan.restaurantIds);
    } catch (err) {
      setError(errorMessage(err, "Gagal memasukkan semua resto dan menu."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Masukkan semua resto & menu aktif?"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose} disabled={busy}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={confirm} disabled={busy} data-testid="include-all-confirm">{busy && <Loader2 className="size-4 animate-spin" />} Ya, masukkan semua</button>
        </div>
      }
    >
      <div data-testid="include-all-modal" className="space-y-2 text-sm">
        <p><strong>{plan.restaurantCount} resto aktif</strong> dan <strong>{plan.productCount} menu aktif</strong> bakal masuk batch {name}.</p>
        {plan.unexclude.length > 0 && <p>{plan.unexclude.length} menu yang sebelumnya dikecualikan dari batch ini ikut dimasukkan lagi.</p>}
        <p className="text-ink/60">Resto nonaktif gak ikut. Menu nonaktif tetap gak tampil sampai diaktifkan.</p>
        {error && <p className="font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

function BatchForm({ initial, restaurants, products, onClose, onSave }: { initial: Batch; restaurants: Restaurant[]; products: Product[]; onClose: () => void; onSave: (b: Batch) => Promise<void> }) {
  const { notify } = useStore();
  const [includeOpen, setIncludeOpen] = useState(false);
  const [form, setForm] = useState<Batch>({ ...initial, restaurantIds: initial.restaurantIds ?? restaurants.map((r) => r.id) });
  const [num, setNum] = useState<number | null>(initial.number);
  const [capacity, setCapacity] = useState<number | null>(initial.capacity);
  const [saving, setSaving] = useState(false);
  const selected = form.restaurantIds ?? [];
  const allSelected = restaurants.length > 0 && restaurants.every((r) => selected.includes(r.id));
  const toggleRestaurant = (id: string) => set("restaurantIds", selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Batch>(k: K, v: Batch[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 3) e.name = "Nama batch minimal 3 karakter";
    if (!form.shoppingDate) e.shoppingDate = "Tanggal belanja wajib";
    if (!form.deadline) e.deadline = "Deadline wajib";
    if (form.deadline && form.shoppingDate && form.deadline.slice(0, 10) > form.shoppingDate) e.deadline = "Deadline harus sebelum hari belanja";
    const numError = numberError(num, { min: 1 });
    if (numError) e.number = numError;
    const capError = numberError(capacity, { min: 1, max: 10000 });
    if (capError) e.capacity = capError;
    if (!selected.length) e.restaurantIds = "Pilih minimal satu resto";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    await onSave({ ...form, number: num ?? form.number, capacity: capacity ?? form.capacity, name: form.name.trim() });
    setSaving(false);
  };

  const err = (k: string) => errors[k] && <p className="mt-1 text-xs font-medium text-red-700">{errors[k]}</p>;

  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? `Edit batch #${initial.number}` : "Create batch"}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={saving} onClick={submit}>{saving ? "Menyimpan..." : "Simpan batch"}</button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="bf-num">Nomor batch</label>
          <NumberInput id="bf-num" value={num} min={1} onValueChange={setNum} error={errors.number} />
        </div>
        <div>
          <label className="label" htmlFor="bf-name">Nama batch</label>
          <input id="bf-name" className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Weekend Hunt" />
          {err("name")}
        </div>
        <div>
          <label className="label" htmlFor="bf-deadline">Order deadline</label>
          <input id="bf-deadline" type="datetime-local" className="input" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
          {err("deadline")}
        </div>
        <div>
          <label className="label" htmlFor="bf-date">Shopping date</label>
          <input id="bf-date" type="date" className="input" value={form.shoppingDate} onChange={(e) => set("shoppingDate", e.target.value)} />
          {err("shoppingDate")}
        </div>
        <div>
          <label className="label" htmlFor="bf-status">Status</label>
          <select id="bf-status" className="input" value={form.status} onChange={(e) => set("status", e.target.value as BatchStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="bf-cap">Capacity (order)</label>
          <NumberInput id="bf-cap" value={capacity} min={1} max={10000} onValueChange={setCapacity} error={errors.capacity} />
        </div>
        <fieldset className="sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="label mb-0">Resto yang ikut batch ini ({selected.length}/{restaurants.length})</legend>
            <button type="button" className="btn-ghost btn-sm min-h-9" onClick={() => set("restaurantIds", allSelected ? [] : restaurants.map((r) => r.id))}>
              {allSelected ? "Kosongkan" : "Pilih semua"}
            </button>
          </div>
          <ul className="mt-2 grid max-h-64 gap-1 overflow-y-auto rounded-lg border-2 border-ink bg-paper p-2 sm:grid-cols-2">
            {restaurants.map((r) => (
              <li key={r.id}>
                <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-cream">
                  <input type="checkbox" className="size-4 accent-ink" checked={selected.includes(r.id)} onChange={() => toggleRestaurant(r.id)} />
                  <span className="flex-1">{r.name}</span>
                  {!r.isAvailable && <span className="text-[11px] text-ink/50">nonaktif</span>}
                </label>
              </li>
            ))}
          </ul>
          {err("restaurantIds")}
          <button type="button" className="btn-ghost btn-sm mt-2 min-h-11" onClick={() => setIncludeOpen(true)}>
            <ListPlus className="size-4" /> Masukkan semua resto & menu aktif
          </button>
          {includeOpen && <IncludeAllModal batch={{ ...form, name: form.name.trim() || initial.name }} restaurants={restaurants} products={products} onClose={() => setIncludeOpen(false)} onDone={(msg, ids) => { set("restaurantIds", ids); notify(msg); setIncludeOpen(false); }} />}
          <p className="mt-1 text-xs text-ink/60">Semua menu dari resto terpilih otomatis bisa dipesan di batch ini. Menu tertentu bisa dikecualikan dari halaman Menu.</p>
        </fieldset>
      </div>
    </Modal>
  );
}
