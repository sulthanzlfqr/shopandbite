"use client";

import { useState } from "react";
import { GitMerge, Heart, Trash2 } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { EmptyState } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { instagramUrl } from "@/lib/config";
import { useAdminRequests, type RequestRow } from "@/lib/data/requests";
import { cn, formatDateTime } from "@/lib/format";
import { REQUEST_STATUS_LABEL, sortRequests } from "@/lib/requests";
import { useStore } from "@/lib/store";
import type { RequestStatus } from "@/lib/types";

const FILTERS: (RequestStatus | "all")[] = ["all", "review", "published", "planned", "added", "rejected"];

function MergeModal({ source, list, onClose }: { source: RequestRow; list: RequestRow[]; onClose: () => void }) {
  const { notify } = useStore();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ voteCount: number }>(`/api/admin/requests/${encodeURIComponent(source.id)}`, "POST", { action: "merge", targetId: target });
      notify(`Digabung. Total vote sekarang ${res.voteCount}`);
      onClose();
    } catch (err) {
      notify(errorMessage(err, "Gagal menggabungkan"));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Gabungin ${source.name}`}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={!target || busy} onClick={submit}>Gabungin</button>
        </div>
      }
    >
      <p className="text-sm text-ink/70">Vote dari request ini dipindah ke request tujuan. User yang udah vote di dua-duanya cuma dihitung sekali. Request ini bakal dihapus.</p>
      <label htmlFor="merge-target" className="label mt-4">Request tujuan</label>
      <select id="merge-target" className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Pilih request</option>
        {list.filter((r) => r.id !== source.id).map((r) => (
          <option key={r.id} value={r.id}>{r.name} (@{r.instagram}) · {r.voteCount} vote</option>
        ))}
      </select>
    </Modal>
  );
}

function AddedModal({ row, onClose }: { row: RequestRow; onClose: () => void }) {
  const { restaurants, notify } = useStore();
  const [restaurantId, setRestaurantId] = useState("");
  const submit = async () => {
    try {
      await apiFetch(`/api/admin/requests/${encodeURIComponent(row.id)}`, "POST", { action: "set-status", status: "added", restaurantId });
      notify(`${row.name} ditandai udah masuk`);
      onClose();
    } catch (err) {
      notify(errorMessage(err, "Gagal menyimpan"));
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Tandai udah masuk"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={!restaurantId} onClick={submit}>Simpan</button>
        </div>
      }
    >
      <label htmlFor="added-resto" className="label">Resto di katalog</label>
      <select id="added-resto" className="input" value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
        <option value="">Pilih resto</option>
        {restaurants.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </select>
      <p className="mt-2 text-xs text-ink/60">Di halaman publik bakal muncul link ke halaman resto ini.</p>
    </Modal>
  );
}

export function RequestsManager() {
  const { notify } = useStore();
  const list = useAdminRequests();
  const [filter, setFilter] = useState<RequestStatus | "all">("all");
  const [merging, setMerging] = useState<RequestRow | null>(null);
  const [adding, setAdding] = useState<RequestRow | null>(null);
  const [deleting, setDeleting] = useState<RequestRow | null>(null);
  const sorted = sortRequests(list ?? []).sort((a, b) => Number(b.status === "review") - Number(a.status === "review"));
  const shown = sorted.filter((r) => filter === "all" || r.status === filter);

  const act = async (row: RequestRow, body: Record<string, unknown>, done: string) => {
    try {
      await apiFetch(`/api/admin/requests/${encodeURIComponent(row.id)}`, "POST", body);
      notify(done);
    } catch (err) {
      notify(errorMessage(err, "Gagal menyimpan"));
    }
  };

  const changeStatus = (row: RequestRow, status: RequestStatus) => {
    if (status === row.status) return;
    if (status === "added") return setAdding(row);
    act(row, { action: "set-status", status }, `Status ${row.name}: ${REQUEST_STATUS_LABEL[status]}`);
  };

  return (
    <>
      <PageHeader kicker="Komunitas" title="Request Resto" />
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold", filter === f ? "bg-pink" : "bg-paper hover:bg-pink-soft")}>
            {f === "all" ? "Semua" : REQUEST_STATUS_LABEL[f]} <span className="opacity-60">{f === "all" ? sorted.length : sorted.filter((r) => r.status === f).length}</span>
          </button>
        ))}
      </div>
      <div className="mt-6 space-y-3">
        {list === null ? (
          <p className="text-sm text-ink/60">Memuat request...</p>
        ) : shown.length === 0 ? (
          <EmptyState title="Belum ada request" body="Request dari customer bakal muncul di sini." />
        ) : (
          shown.map((r) => (
            <div key={r.id} className="panel flex flex-wrap items-start gap-4 p-4">
              <div className="flex w-14 shrink-0 flex-col items-center rounded-lg border-2 border-ink bg-cream py-2 font-display font-bold">
                <Heart className="size-4" /> {r.voteCount}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold">{r.name}</p>
                <a href={instagramUrl(r.instagram)} target="_blank" rel="noreferrer" className="text-sm text-ink/70 underline underline-offset-2">@{r.instagram}</a>
                {r.menu && <p className="mt-1 text-sm">Menu: {r.menu}</p>}
                {r.reason && <p className="mt-0.5 text-sm text-ink/70">Alasan: {r.reason}</p>}
                <p className="mt-1 text-xs text-ink/50">Masuk {formatDateTime(r.createdAt)}{r.mergedIds?.length ? ` · gabungan dari ${r.mergedIds.length} request` : ""}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {r.status === "review" && (
                  <button type="button" className="btn-primary btn-sm min-h-11" onClick={() => changeStatus(r, "published")}>Publish</button>
                )}
                <select aria-label={`Status ${r.name}`} className="input min-h-11 w-auto" value={r.status} onChange={(e) => changeStatus(r, e.target.value as RequestStatus)}>
                  {(Object.keys(REQUEST_STATUS_LABEL) as RequestStatus[]).map((s) => (
                    <option key={s} value={s}>{REQUEST_STATUS_LABEL[s]}</option>
                  ))}
                </select>
                <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setMerging(r)} aria-label={`Gabungin ${r.name}`}><GitMerge className="size-4" /></button>
                <button type="button" className="btn-ghost btn-sm min-h-11 hover:!bg-red-100" onClick={() => setDeleting(r)} aria-label={`Hapus ${r.name}`}><Trash2 className="size-4" /></button>
              </div>
            </div>
          ))
        )}
      </div>
      {merging && <MergeModal source={merging} list={sorted} onClose={() => setMerging(null)} />}
      {adding && <AddedModal row={adding} onClose={() => setAdding(null)} />}
      {deleting && (
        <Modal
          open
          onClose={() => setDeleting(null)}
          title="Hapus request?"
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setDeleting(null)}>Batal</button>
              <button
                type="button"
                className="btn-primary btn-sm min-h-11 !bg-red-600"
                onClick={() => {
                  act(deleting, { action: "delete" }, "Request dihapus");
                  setDeleting(null);
                }}
              >
                Ya, hapus
              </button>
            </div>
          }
        >
          <p className="text-sm">Request <strong>{deleting.name}</strong> dan semua vote-nya bakal dihapus permanen. Pakai ini buat spam.</p>
        </Modal>
      )}
    </>
  );
}
