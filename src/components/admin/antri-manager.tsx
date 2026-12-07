"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, Loader2, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { ModifierEditor } from "@/components/admin/modifier-editor";
import { AntriNotifyTools } from "@/components/admin/antri-tools";
import { OpeningHoursEditor } from "@/components/admin/opening-hours-editor";
import { NumberInput } from "@/components/number-input";
import { CustomPlaceBadge, CustomPlaceInstagram, EmptyState, PaymentStatusBadge } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { DEFAULT_MAX_PEOPLE, QUEUE_FLOW, QUEUE_STATUS_LABEL } from "@/lib/antri";
import { dadakanStage } from "@/lib/dadakan";
import { orderStatusLabel } from "@/lib/order-status";
import { useQueuePlaces } from "@/lib/data/queue-places";
import { cn, formatDateTime, formatDay, rupiah, waLink } from "@/lib/format";
import { modifierLabel } from "@/lib/modifiers";
import { summarizeHours } from "@/lib/opening-hours";
import { useStore } from "@/lib/store";
import { useNowIso } from "@/lib/use-mounted";
import type { OpeningHours } from "@/lib/opening-hours";
import type { Order, QueueMenuItem, QueuePlace, QueueStatus } from "@/lib/types";

const STATUS_STYLE: Record<QueueStatus, string> = {
  scheduled: "bg-pink-soft",
  queueing: "bg-yellow",
  called: "bg-pink-strong",
  done: "bg-green/40",
  forfeited: "bg-red-100",
};

const STATUS_ACTION: Record<QueueStatus, string> = {
  scheduled: "Terjadwal",
  queueing: "Mulai antri",
  called: "Giliran dipanggil",
  done: "Selesai",
  forfeited: "Hangus",
};

function QueueCard({ order }: { order: Order }) {
  const { adminOrderAction, notify } = useStore();
  const nowIso = useNowIso();
  const [busy, setBusy] = useState<QueueStatus | null>(null);
  const q = order.queue!;
  const stage = dadakanStage(order, nowIso);
  const paid = order.paymentStatus === "paid";
  const move = async (to: QueueStatus) => {
    if (to === "forfeited" && !window.confirm("Tandai antrian hangus? Customer gak dapat refund.")) return;
    setBusy(to);
    try {
      await adminOrderAction(order.id, { action: "queue-status", queueStatus: to });
      notify(`${order.id}: ${QUEUE_STATUS_LABEL[to]}`);
    } catch (err) {
      notify(errorMessage(err, "Gagal ganti status antri"));
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="rounded-xl border-2 border-ink bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-3xl leading-none font-black tabular-nums">{q.arrivalTime}</p>
          <p className="mt-1 font-semibold">{q.queueName} · {q.people} orang</p>
          <p className="flex flex-wrap items-center gap-1 text-xs text-ink/65">{q.placeName} <CustomPlaceBadge queue={q} /> · {order.id}</p>
          <CustomPlaceInstagram queue={q} className="text-xs" />
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={cn("rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-bold", STATUS_STYLE[q.status])}>{orderStatusLabel(order, nowIso)}</span>
          <PaymentStatusBadge value={order.paymentStatus} />
          {stage === "pending" && <span className="rounded-full border-2 border-ink bg-yellow px-2 py-0.5 text-[11px] font-bold">Perlu konfirmasi</span>}
          {order.status === "cancelled" && <span className="rounded-full border-2 border-ink bg-red-100 px-2 py-0.5 text-[11px] font-bold">Dibatalkan</span>}
        </div>
      </div>
      {q.preOrder.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-md bg-cream p-2 text-sm">
          {q.preOrder.map((l, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span>{l.qty}× {l.name}{l.modifiers.length ? <span className="text-ink/60"> · {modifierLabel(l.modifiers)}</span> : null}</span>
              <span className="tabular-nums">{rupiah(l.lineTotal)}</span>
            </li>
          ))}
        </ul>
      )}
      {q.notes && <p className="mt-2 text-sm">Catatan: {q.notes}</p>}
      <p className="mt-2 text-xs text-ink/60">Total {rupiah(order.total)} · jasa {rupiah(order.queueFee ?? 0)}{q.statusAt ? ` · update ${formatDateTime(q.statusAt)}` : ""}</p>
      {order.status !== "cancelled" && QUEUE_FLOW[q.status].length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {QUEUE_FLOW[q.status].map((to) => (
            <button key={to} type="button" disabled={!!busy || (to !== "forfeited" && !paid)} className={cn("btn-sm min-h-11", to === "forfeited" ? "btn-ghost" : "btn-primary")} onClick={() => move(to)}>
              {busy === to && <Loader2 className="size-4 animate-spin" />} {STATUS_ACTION[to]}
            </button>
          ))}
        </div>
      )}
      <AntriNotifyTools order={order} />
      {!paid && order.status !== "cancelled" && q.status === "scheduled" && <p className="mt-2 text-xs text-ink/60">Mulai antri bisa setelah pembayaran lunas.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={waLink(`Halo ${q.queueName}, ini admin Shop and Bite soal jasa antri #${order.id} di ${q.placeName}.`, q.whatsapp)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11"><MessageCircle className="size-4" /> WA customer</a>
        <Link href={`/admin/orders?open=${encodeURIComponent(order.id)}`} className="btn-ghost btn-sm min-h-11"><ExternalLink className="size-4" /> Detail order</Link>
      </div>
    </li>
  );
}

function QueueList() {
  const { orders } = useStore();
  const nowIso = useNowIso();
  const [history, setHistory] = useState(false);
  const today = nowIso?.slice(0, 10) ?? "";
  const list = orders.filter((o) => o.orderType === "antri" && o.queue).filter((o) => (history ? o.queue!.date < today : o.queue!.date >= today && o.status !== "cancelled"));
  const days = Array.from(list.reduce((m, o) => m.set(o.queue!.date, [...(m.get(o.queue!.date) ?? []), o]), new Map<string, Order[]>()))
    .sort(([a], [b]) => (history ? b.localeCompare(a) : a.localeCompare(b)))
    .map(([date, os]) => [date, os.sort((a, b) => a.queue!.arrivalTime.localeCompare(b.queue!.arrivalTime))] as const);
  return (
    <section>
      <div className="mb-4 flex gap-2" role="tablist" aria-label="Rentang antrian">
        {[false, true].map((h) => (
          <button key={String(h)} type="button" role="tab" aria-selected={history === h} onClick={() => setHistory(h)} className={cn("min-h-11 rounded-full border-2 border-ink px-4 text-sm font-bold", history === h ? "bg-ink text-cream" : "bg-paper")}>
            {h ? "Riwayat" : "Hari ini & ke depan"}
          </button>
        ))}
      </div>
      {days.length === 0 ? (
        <EmptyState title="Belum ada antrian" body={history ? "Riwayat jasa antri bakal muncul di sini." : "Pesanan jasa antri yang akan datang muncul di sini."} />
      ) : (
        <div className="space-y-6">
          {days.map(([date, os]) => (
            <div key={date}>
              <h2 className="font-display text-lg font-bold">{formatDay(date)} <span className="text-sm font-semibold text-ink/60">· {os.length} antrian</span></h2>
              <ul className="mt-2 grid gap-3 md:grid-cols-2">{os.map((o) => <QueueCard key={o.id} order={o} />)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

type Draft = {
  id?: string;
  restaurantId: string;
  name: string;
  address: string;
  instagram: string;
  openingHours: OpeningHours | null;
  active: boolean;
  customerNote: string;
  maxPeople: number | null;
  preOrderEnabled: boolean;
  preOrderRequired: boolean;
  useRestaurantMenu: boolean;
  menu: (QueueMenuItem & { price: number })[];
};

function toDraft(p?: QueuePlace): Draft {
  return {
    id: p?.id,
    restaurantId: p?.restaurantId ?? "",
    name: p?.name ?? "",
    address: p?.address ?? "",
    instagram: p?.instagram ?? "",
    openingHours: p?.openingHours ?? null,
    active: p?.active ?? true,
    customerNote: p?.customerNote ?? "",
    maxPeople: p?.maxPeople ?? DEFAULT_MAX_PEOPLE,
    preOrderEnabled: p?.preOrder.enabled ?? false,
    preOrderRequired: p?.preOrder.required ?? false,
    useRestaurantMenu: p?.useRestaurantMenu ?? false,
    menu: p?.menu ?? [],
  };
}

function PlaceForm({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const { restaurants, notify } = useStore();
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setError(null); };
  const linked = restaurants.find((r) => r.id === d.restaurantId);
  const save = async () => {
    setBusy(true);
    try {
      const body = {
        restaurantId: d.restaurantId || null,
        name: d.name,
        address: d.address,
        instagram: d.instagram,
        openingHours: d.openingHours,
        active: d.active,
        customerNote: d.customerNote,
        maxPeople: d.maxPeople ?? DEFAULT_MAX_PEOPLE,
        preOrder: { enabled: d.preOrderEnabled, required: d.preOrderRequired },
        useRestaurantMenu: !!linked && d.useRestaurantMenu,
        menu: d.menu,
      };
      if (d.id) await apiFetch(`/api/admin/queue-places/${encodeURIComponent(d.id)}`, "PUT", body);
      else await apiFetch("/api/admin/queue-places", "POST", body);
      notify("Tempat antri disimpan");
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan tempat antri"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={d.id ? "Ubah tempat antri" : "Tambah tempat antri"}
      footer={
        <div className="space-y-2">
          {error && <p className="text-sm font-medium text-red-700">{error}</p>}
          <button type="button" className="btn-primary min-h-12 w-full" disabled={busy} onClick={save}>{busy && <Loader2 className="size-4 animate-spin" />} Simpan</button>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <label className="label" htmlFor="qp-resto">Resto</label>
          <select id="qp-resto" className="input" value={d.restaurantId} onChange={(e) => set({ restaurantId: e.target.value, useRestaurantMenu: e.target.value ? d.useRestaurantMenu : false })}>
            <option value="">Tempat custom (gak ada di daftar resto)</option>
            {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {linked && <p className="mt-1 text-xs text-ink/60">Nama, alamat, Instagram, dan jam buka ikut data resto.{linked.openingHours ? ` Jam buka: ${summarizeHours(linked.openingHours)}` : " Jam buka resto belum diisi."}</p>}
        </div>
        {!linked && (
          <>
            <div>
              <label className="label" htmlFor="qp-name">Nama tempat</label>
              <input id="qp-name" className="input" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="qp-address">Alamat</label>
              <input id="qp-address" className="input" value={d.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="qp-ig">Instagram (opsional)</label>
              <input id="qp-ig" className="input" value={d.instagram} maxLength={80} placeholder="username" onChange={(e) => set({ instagram: e.target.value })} />
            </div>
            <OpeningHoursEditor value={d.openingHours} onChange={(h) => set({ openingHours: h })} mapsQuery={{ name: d.name, location: d.address }} />
          </>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={d.active} onChange={(e) => set({ active: e.target.checked })} /> Aktif (muncul di halaman Jasa Antri)</label>
        <div>
          <label className="label" htmlFor="qp-max">Maksimal orang</label>
          <NumberInput id="qp-max" min={1} max={100} value={d.maxPeople} onValueChange={(n) => set({ maxPeople: n })} />
        </div>
        <div>
          <label className="label" htmlFor="qp-note">Catatan buat customer</label>
          <textarea id="qp-note" rows={3} className="input py-2" maxLength={500} value={d.customerNote} onChange={(e) => set({ customerNote: e.target.value })} placeholder="Mis. waiting list dibuka jam 10, datang 15 menit sebelum jam pilihan" />
        </div>
        <fieldset className="rounded-lg border-2 border-ink p-3">
          <legend className="px-1 text-sm font-bold">Pre-order makanan</legend>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={d.preOrderEnabled} onChange={(e) => set({ preOrderEnabled: e.target.checked, preOrderRequired: e.target.checked && d.preOrderRequired })} /> Bisa pre-order</label>
          {d.preOrderEnabled && (
            <>
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={d.preOrderRequired} onChange={(e) => set({ preOrderRequired: e.target.checked })} /> Wajib pre-order</label>
              {linked && <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={d.useRestaurantMenu} onChange={(e) => set({ useRestaurantMenu: e.target.checked })} /> Pakai menu resto {linked.name} (varian diatur di menu produk)</label>}
              {!(linked && d.useRestaurantMenu) && (
                <div className="mt-2 space-y-3">
                  {d.menu.map((m, i) => (
                    <div key={m.id} className="rounded-lg border-2 border-dashed border-ink/50 p-3">
                      <div className="grid grid-cols-[1fr_140px_auto] gap-2">
                        <input className="input min-h-11" aria-label="Nama menu" placeholder="Nama menu" value={m.name} maxLength={80} onChange={(e) => set({ menu: d.menu.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                        <NumberInput currency aria-label="Harga" value={m.price} onValueChange={(n) => set({ menu: d.menu.map((x, j) => (j === i ? { ...x, price: n ?? 0 } : x)) })} />
                        <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label={`Hapus ${m.name}`} onClick={() => set({ menu: d.menu.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></button>
                      </div>
                      <details className="mt-2">
                        <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Varian ({m.modifiers?.length ?? 0} grup)</summary>
                        <ModifierEditor value={m.modifiers ?? []} onChange={(mods) => set({ menu: d.menu.map((x, j) => (j === i ? { ...x, modifiers: mods } : x)) })} />
                      </details>
                    </div>
                  ))}
                  <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => set({ menu: [...d.menu, { id: `m-${Math.random().toString(36).slice(2, 8)}`, name: "", price: 0 }] })}><Plus className="size-4" /> Tambah menu pre-order</button>
                </div>
              )}
            </>
          )}
        </fieldset>
      </div>
    </Modal>
  );
}

function PlaceList() {
  const places = useQueuePlaces("admin");
  const { restaurants, notify } = useStore();
  const [editing, setEditing] = useState<Draft | null>(null);
  const remove = async (p: QueuePlace) => {
    if (!window.confirm(`Hapus tempat ${p.name}? Pesanan lama tetap aman.`)) return;
    try {
      await apiFetch(`/api/admin/queue-places/${encodeURIComponent(p.id)}`, "DELETE");
      notify("Tempat antri dihapus");
    } catch (err) {
      notify(errorMessage(err, "Gagal menghapus tempat"));
    }
  };
  return (
    <section>
      <button type="button" className="btn-primary btn-sm mb-4 min-h-11" onClick={() => setEditing(toDraft())}><Plus className="size-4" /> Tambah tempat</button>
      {places === null ? (
        <div className="grid h-24 place-items-center"><Loader2 className="size-6 animate-spin" /></div>
      ) : places.length === 0 ? (
        <EmptyState title="Belum ada tempat antri" body="Tambah tempat dari resto yang ada atau tempat custom." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {places.map((p) => {
            const r = p.restaurantId ? restaurants.find((x) => x.id === p.restaurantId) : undefined;
            return (
              <li key={p.id} className="rounded-xl border-2 border-ink bg-paper p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold">{r?.name ?? p.name}</p>
                    <p className="text-xs text-ink/65">{r ? "Terhubung ke resto" : "Tempat custom"} · maks {p.maxPeople} orang · {p.preOrder.enabled ? `pre-order ${p.preOrder.required ? "wajib" : "opsional"}` : "tanpa pre-order"}</p>
                  </div>
                  <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold", p.active ? "bg-green/40" : "bg-cream")}>{p.active ? "Aktif" : "Nonaktif"}</span>
                </div>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setEditing(toDraft(p))}><Pencil className="size-4" /> Ubah</button>
                  <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => remove(p)}><Trash2 className="size-4" /> Hapus</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <PlaceForm initial={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

export function AntriManager() {
  const [tab, setTab] = useState<"queue" | "places">("queue");
  return (
    <>
      <PageHeader kicker="Jasa antri" title="Jasa Antri" />
      <div className="mb-5 flex gap-2 border-b-2 border-ink" role="tablist" aria-label="Menu jasa antri">
        {[{ v: "queue" as const, label: "Antrian" }, { v: "places" as const, label: "Tempat" }].map((t) => (
          <button key={t.v} type="button" role="tab" aria-selected={tab === t.v} onClick={() => setTab(t.v)} className={cn("-mb-0.5 min-h-11 border-b-4 px-4 text-sm font-bold", tab === t.v ? "border-pink-deep" : "border-transparent text-ink/60")}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "queue" ? <QueueList /> : <PlaceList />}
    </>
  );
}
