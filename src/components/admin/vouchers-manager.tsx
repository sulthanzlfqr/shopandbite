"use client";

import { useState } from "react";
import { Pencil, Plus, Power } from "lucide-react";
import { Modal, PageHeader, StatCard } from "@/components/admin/admin-shell";
import { NumberInput } from "@/components/number-input";
import { EmptyState } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { batchLabel } from "@/lib/availability";
import { toLocalIso } from "@/lib/data/convert";
import { useAdminVouchers } from "@/lib/data/growth-admin";
import { cn, formatDateTime, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { describeVoucher, VOUCHER_TYPE_LABEL } from "@/lib/vouchers";
import type { Voucher, VoucherType } from "@/lib/types";

type Draft = {
  code: string;
  type: VoucherType;
  value: string;
  maxDiscount: string;
  minSubtotal: string;
  startsAt: string;
  endsAt: string;
  quota: string;
  perUserLimit: string;
  firstOrderOnly: boolean;
  restaurantIds: string[];
  batchIds: string[];
  active: boolean;
};

function toDraft(v?: Voucher): Draft {
  const now = new Date();
  return {
    code: v?.code ?? "",
    type: v?.type ?? "percent",
    value: v && v.type !== "free-fee" ? String(v.value) : "",
    maxDiscount: v?.maxDiscount ? String(v.maxDiscount) : "",
    minSubtotal: v?.minSubtotal ? String(v.minSubtotal) : "",
    startsAt: v?.startsAt ?? toLocalIso(now),
    endsAt: v?.endsAt ?? toLocalIso(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)),
    quota: v?.quota ? String(v.quota) : "",
    perUserLimit: String(v?.perUserLimit ?? 1),
    firstOrderOnly: v?.firstOrderOnly ?? false,
    restaurantIds: v?.restaurantIds ?? [],
    batchIds: v?.batchIds ?? [],
    active: v?.active ?? true,
  };
}

const num = (v: string) => (v.trim() === "" ? null : Number(v));

function VoucherForm({ initial, onClose }: { initial?: Voucher; onClose: () => void }) {
  const { restaurants, batches, notify } = useStore();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const toggle = (k: "restaurantIds" | "batchIds", id: string) => set(k, d[k].includes(id) ? d[k].filter((x) => x !== id) : [...d[k], id]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/vouchers", "POST", {
        action: initial ? "update" : "create",
        voucher: {
          code: d.code,
          type: d.type,
          value: d.type === "free-fee" ? 0 : num(d.value),
          maxDiscount: num(d.maxDiscount),
          minSubtotal: num(d.minSubtotal),
          startsAt: d.startsAt,
          endsAt: d.endsAt,
          quota: num(d.quota),
          perUserLimit: num(d.perUserLimit),
          firstOrderOnly: d.firstOrderOnly,
          restaurantIds: d.restaurantIds,
          batchIds: d.batchIds,
          active: d.active,
        },
      });
      notify(initial ? "Voucher disimpan" : "Voucher dibuat");
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan voucher"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? `Edit ${initial.code}` : "Voucher baru"}
      footer={
        <div className="flex items-center justify-end gap-2">
          {error && <p className="mr-auto text-xs font-medium text-red-700">{error}</p>}
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={busy} onClick={submit}>Simpan voucher</button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="v-code">Kode</label>
          <input id="v-code" className="input uppercase" value={d.code} disabled={!!initial} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={24} placeholder="HEMATFEE" />
        </div>
        <div>
          <label className="label" htmlFor="v-type">Tipe</label>
          <select id="v-type" className="input" value={d.type} onChange={(e) => set("type", e.target.value as VoucherType)}>
            {(Object.keys(VOUCHER_TYPE_LABEL) as VoucherType[]).map((t) => (
              <option key={t} value={t}>{VOUCHER_TYPE_LABEL[t]}</option>
            ))}
          </select>
        </div>
        {d.type !== "free-fee" && (
          <div>
            <label className="label" htmlFor="v-value">{d.type === "percent" ? "Persen (%)" : "Potongan (Rp)"}</label>
            <NumberInput id="v-value" currency={d.type === "amount"} min={1} max={d.type === "percent" ? 100 : undefined} value={num(d.value)} onValueChange={(n) => set("value", n === null ? "" : String(n))} />
          </div>
        )}
        <div>
          <label className="label" htmlFor="v-max">Maks potongan (Rp, opsional)</label>
          <NumberInput id="v-max" currency required={false} min={1} value={num(d.maxDiscount)} onValueChange={(n) => set("maxDiscount", n === null ? "" : String(n))} />
        </div>
        <div>
          <label className="label" htmlFor="v-min">Min subtotal produk (Rp)</label>
          <NumberInput id="v-min" currency required={false} min={0} value={num(d.minSubtotal)} onValueChange={(n) => set("minSubtotal", n === null ? "" : String(n))} />
        </div>
        <div>
          <label className="label" htmlFor="v-start">Berlaku dari (WIB)</label>
          <input id="v-start" className="input" type="datetime-local" value={d.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="v-end">Berlaku sampai (WIB)</label>
          <input id="v-end" className="input" type="datetime-local" value={d.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="v-quota">Kuota total (kosong = gak terbatas)</label>
          <NumberInput id="v-quota" required={false} min={1} value={num(d.quota)} onValueChange={(n) => set("quota", n === null ? "" : String(n))} />
        </div>
        <div>
          <label className="label" htmlFor="v-per">Batas per user</label>
          <NumberInput id="v-per" min={1} max={100} value={num(d.perUserLimit)} onValueChange={(n) => set("perUserLimit", n === null ? "" : String(n))} />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="size-5 accent-pink-deep" checked={d.firstOrderOnly} onChange={(e) => set("firstOrderOnly", e.target.checked)} /> Khusus pesanan pertama
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="size-5 accent-pink-deep" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> Aktif
        </label>
        <div className="sm:col-span-2">
          <p className="label">Khusus resto (kosong = semua resto)</p>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {restaurants.map((r) => (
              <button key={r.id} type="button" aria-pressed={d.restaurantIds.includes(r.id)} onClick={() => toggle("restaurantIds", r.id)} className={cn("min-h-9 rounded-full border-2 border-ink px-3 text-xs font-bold", d.restaurantIds.includes(r.id) ? "bg-pink" : "bg-paper")}>
                {r.name}
              </button>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <p className="label">Khusus batch (kosong = semua batch)</p>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {batches.map((b) => (
              <button key={b.id} type="button" aria-pressed={d.batchIds.includes(b.id)} onClick={() => toggle("batchIds", b.id)} className={cn("min-h-9 rounded-full border-2 border-ink px-3 text-xs font-bold", d.batchIds.includes(b.id) ? "bg-pink" : "bg-paper")}>
                {batchLabel(b)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function VouchersManager() {
  const { admin, notify } = useStore();
  const vouchers = useAdminVouchers(admin);
  const [editing, setEditing] = useState<Voucher | null | "new">(null);
  const list = [...(vouchers ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || b.startsAt.localeCompare(a.startsAt));
  const totalUsed = list.reduce((s, v) => s + v.usedCount, 0);
  const totalDiscount = list.reduce((s, v) => s + v.totalDiscount, 0);

  const setActive = async (v: Voucher) => {
    try {
      await apiFetch("/api/admin/vouchers", "POST", { action: "set-active", code: v.code, active: !v.active });
      notify(v.active ? `${v.code} dinonaktifkan` : `${v.code} diaktifkan`);
    } catch (err) {
      notify(errorMessage(err, "Gagal mengubah voucher"));
    }
  };

  return (
    <>
      <PageHeader kicker="Promo" title="Voucher" actions={<button type="button" className="btn-primary btn-sm min-h-11" onClick={() => setEditing("new")}><Plus className="size-4" /> Voucher baru</button>} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Voucher aktif" value={String(list.filter((v) => v.active).length)} hint={`${list.length} total`} />
        <StatCard label="Total dipakai" value={String(totalUsed)} hint="pesanan aktif" tone="pink" />
        <StatCard label="Total potongan" value={rupiah(totalDiscount)} hint="fee jastip yang dipotong" tone="yellow" />
      </div>
      <p className="mt-3 text-xs text-ink/55">Voucher cuma motong fee jastip. Kuota balik otomatis kalau pesanan dibatalkan.</p>

      <div className="mt-6 space-y-3">
        {vouchers === null ? (
          <p className="text-sm text-ink/60">Memuat voucher...</p>
        ) : list.length === 0 ? (
          <EmptyState title="Belum ada voucher" body="Bikin voucher pertama buat promo fee jastip." />
        ) : (
          list.map((v) => (
            <div key={v.code} className={cn("panel flex flex-wrap items-center gap-4 p-4", !v.active && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-lg font-bold">{v.code}</p>
                  <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold", v.active ? "bg-green" : "bg-cream")}>{v.active ? "Aktif" : "Nonaktif"}</span>
                  {v.firstOrderOnly && <span className="rounded-full border-2 border-ink bg-yellow px-2 py-0.5 text-xs font-bold">Pesanan pertama</span>}
                </div>
                <p className="mt-1 text-sm">{describeVoucher(v)}{v.minSubtotal ? ` · min ${rupiah(v.minSubtotal)}` : ""}</p>
                <p className="mt-0.5 text-xs text-ink/60">
                  {formatDateTime(v.startsAt)} – {formatDateTime(v.endsAt)} · {v.perUserLimit}× per user
                  {v.restaurantIds.length ? ` · ${v.restaurantIds.length} resto` : ""}
                  {v.batchIds.length ? ` · ${v.batchIds.length} batch` : ""}
                </p>
              </div>
              <div className="text-right text-sm tabular-nums">
                <p className="font-display text-lg font-bold">{v.usedCount}{v.quota !== null ? `/${v.quota}` : ""}</p>
                <p className="text-xs text-ink/60">potongan {rupiah(v.totalDiscount)}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setEditing(v)} aria-label={`Edit ${v.code}`}><Pencil className="size-4" /></button>
                <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setActive(v)} aria-label={v.active ? `Nonaktifkan ${v.code}` : `Aktifkan ${v.code}`}><Power className="size-4" /></button>
              </div>
            </div>
          ))
        )}
      </div>
      {editing && <VoucherForm initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
