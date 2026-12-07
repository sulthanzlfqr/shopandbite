"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown, Clock, ExternalLink, Loader2, MapPin, Minus, PackageX, Play, Plus, Printer, ReceiptText, Sun, WifiOff } from "lucide-react";
import { Modal } from "@/components/modal";
import { EmptyState } from "@/components/ui";
import { NumberInput } from "@/components/number-input";
import { EMPTY_REPLACEMENT, ReplacementPicker, replacementDraftError, type ReplacementDraft } from "@/components/admin/replacement-picker";
import { errorMessage } from "@/lib/api";
import { batchLabel } from "@/lib/availability";
import { dadakanDateFromKey, flexKeyInfo, shoppingKeyLabel, shoppingKeyOf } from "@/lib/dadakan";
import { PrivateImage } from "@/components/admin/private-image";
import { changeBought, finishShopping, receiptPath, saveActualTotal, setItemDone, startShopping, stockOut, useOnline, useShoppingState, useWakeLock } from "@/lib/data/shopping";
import { cn, formatDateTime, ORDER_STATUS_ID, rupiah } from "@/lib/format";
import { aggregateShopping, groupProgress, itemProgress, mapsUrl, PACKING_STATUS, planStart, suggestShortage, unfinishedItems, type ShoppingGroup, type ShoppingItem } from "@/lib/shopping";
import { useStore } from "@/lib/store";
import type { ShoppingState } from "@/lib/types";

export function ShoppingMode({ batchId }: { batchId: string }) {
  const { batches, orders, restaurants, products, customer, notify } = useStore();
  const batch = batches.find((b) => b.id === batchId);
  const shopping = useShoppingState(batchId);
  const online = useOnline();
  const by = customer?.email ?? "admin";
  const [confirmStart, setConfirmStart] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [busy, setBusy] = useState<"start" | "finish" | null>(null);
  const [finished, setFinished] = useState<number | null>(null);
  const [stockItem, setStockItem] = useState<ShoppingItem | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const plan = useMemo(() => planStart(orders, batchId), [orders, batchId]);
  const deliverList = useMemo(
    () => (flexKeyInfo(batchId)?.type === "prioritas" ? orders.filter((o) => shoppingKeyOf(o) === batchId && o.status !== "cancelled" && o.deliverBy).sort((a, b) => (a.deliverBy ?? "").localeCompare(b.deliverBy ?? "")) : []),
    [orders, batchId],
  );
  const groups = useMemo(() => aggregateShopping(orders, batchId, { restaurants, products }), [orders, batchId, restaurants, products]);
  const state = shopping.state;
  const active = groups.length > 0;
  const wake = useWakeLock(active);
  const remaining = unfinishedItems(groups, state);
  const totalItems = groups.reduce((s, g) => s + g.items.length, 0);

  const start = async () => {
    setBusy("start");
    try {
      const res = await startShopping(batchId);
      notify(`${res.started} order mulai dibelanjakan`);
      setConfirmStart(false);
    } catch (err) {
      notify(errorMessage(err, "Gagal mulai belanja"));
    } finally {
      setBusy(null);
    }
  };

  const finish = async () => {
    setBusy("finish");
    try {
      const res = await finishShopping(batchId);
      setFinished(res.finished);
      setConfirmFinish(false);
    } catch (err) {
      notify(errorMessage(err, "Gagal menyelesaikan belanja"));
    } finally {
      setBusy(null);
    }
  };

  const dadakanDate = dadakanDateFromKey(batchId);
  const title = batch ? batchLabel(batch) : dadakanDate ? shoppingKeyLabel(batchId, batches) : null;
  if (!title) return <EmptyState title="Batch gak ketemu" body="Pilih batch dari halaman Batches." />;

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <Link href="/admin/batches" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink/70">
        <ArrowLeft className="size-4" /> Batches
      </Link>
      <p className="kicker text-pink-deep">Mode belanja</p>
      <h1 className="display text-3xl sm:text-4xl">{title}</h1>

      <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
        {!online ? (
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-yellow px-3 py-1">
            <WifiOff className="size-3.5" /> Offline, nanti disinkron
          </span>
        ) : shopping.pending ? (
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-paper px-3 py-1">
            <Loader2 className="size-3.5 animate-spin" /> Menyinkron...
          </span>
        ) : null}
        {active && wake.held && (
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-green/40 px-3 py-1">
            <Sun className="size-3.5" /> Layar tetap nyala
          </span>
        )}
        {state?.startedAt && <span className="inline-flex items-center rounded-full border-2 border-ink bg-paper px-3 py-1">Mulai {formatDateTime(state.startedAt)}</span>}
      </div>

      {shopping.error && <p className="mt-3 text-sm font-medium text-red-700">{shopping.error}</p>}

      {deliverList.length > 0 && (
        <section className="mt-5 rounded-xl border-2 border-ink bg-paper p-4">
          <p className="kicker text-[10px] text-pink-deep">Jadwal antar prioritas</p>
          <ul className="mt-2 divide-y divide-ink/15">
            {deliverList.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <Link href={`/admin/orders?open=${encodeURIComponent(o.id)}`} className="font-semibold underline-offset-4 hover:underline">{o.id}</Link>
                  <p className="truncate text-xs text-ink/60">{o.customerName} · {o.delivery === "courier" ? o.city ?? "Diantar" : "Ambil sendiri"}</p>
                </div>
                <p className="shrink-0 rounded-md border-2 border-ink bg-yellow px-2 py-1 font-display text-2xl leading-none font-black tabular-nums">≤ {o.deliverBy?.slice(11, 16)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {finished !== null && (
        <section className="mt-5 rounded-xl border-2 border-ink bg-green/30 p-4">
          <p className="font-display text-lg font-bold">Belanja selesai</p>
          <p className="mt-1 text-sm">{finished} order pindah ke status {ORDER_STATUS_ID[PACKING_STATUS]}.</p>
          <Link href={`/admin/print?batch=${encodeURIComponent(batchId)}`} className="btn-dark mt-3 min-h-12 w-full">
            <Printer className="size-5" /> Cetak label
          </Link>
        </section>
      )}

      {plan.start.length > 0 && (
        <section className="mt-5 rounded-xl border-2 border-ink bg-yellow p-4">
          <p className="font-display text-lg font-bold">{active ? `${plan.start.length} order lunas belum ikut belanja` : "Siap belanja?"}</p>
          <p className="mt-1 text-sm">
            {plan.start.length} order lunas siap diproses{plan.unpaid.length ? `, ${plan.unpaid.length} belum lunas gak ikut` : ""}.
          </p>
          <button type="button" className="btn-primary mt-3 min-h-14 w-full text-base" onClick={() => setConfirmStart(true)} disabled={!online}>
            <Play className="size-5" /> Mulai belanja
          </button>
          {!online && <p className="mt-2 text-xs font-semibold">Butuh internet buat mulai belanja.</p>}
        </section>
      )}

      {!active && plan.start.length === 0 && finished === null && (
        <div className="mt-5">
          <EmptyState title="Belum ada yang dibelanjakan" body={plan.unpaid.length ? `${plan.unpaid.length} order di batch ini belum lunas.` : "Belum ada order lunas di batch ini."} />
        </div>
      )}

      {active && (
        <>
          <div className="mt-5">
            <div className="flex justify-between text-sm font-semibold">
              <span>Progress</span>
              <span className="tabular-nums">
                {totalItems - remaining.length}/{totalItems} item
              </span>
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-paper">
              <div className="h-full bg-pink-deep transition-all" style={{ width: `${totalItems ? ((totalItems - remaining.length) / totalItems) * 100 : 0}%` }} />
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {groups.map((g) => (
              <RestaurantCard
                key={g.restaurantId}
                batchId={batchId}
                group={g}
                state={state}
                by={by}
                online={online}
                open={!collapsed[g.restaurantId]}
                onToggle={() => setCollapsed((c) => ({ ...c, [g.restaurantId]: !c[g.restaurantId] }))}
                onStockOut={setStockItem}
              />
            ))}
          </div>

          <div className="fixed inset-x-0 bottom-16 z-20 border-t-2 border-ink bg-paper p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:bottom-0 lg:left-[248px]">
            <div className="mx-auto flex max-w-2xl gap-2">
              <button type="button" className="btn-dark min-h-14 flex-1 text-base" onClick={() => (remaining.length ? setConfirmFinish(true) : finish())} disabled={!online || busy !== null}>
                {busy === "finish" ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" strokeWidth={3} />} Selesai belanja
              </button>
            </div>
          </div>
        </>
      )}

      <Modal
        open={confirmStart}
        onClose={() => busy === null && setConfirmStart(false)}
        title="Mulai belanja?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-12" onClick={() => setConfirmStart(false)} disabled={busy !== null}>
              Batal
            </button>
            <button type="button" className="btn-primary btn-sm min-h-12" onClick={start} disabled={busy !== null}>
              {busy === "start" && <Loader2 className="size-4 animate-spin" />} Ya, mulai
            </button>
          </div>
        }
      >
        <ul className="space-y-2 text-sm">
          <li>
            <strong>{plan.start.length} order lunas</strong> diubah jadi status Sedang dibelanjakan. Setelah ini customer gak bisa ubah atau batalin pesanannya.
          </li>
          <li>
            <strong>{plan.unpaid.length} order belum lunas</strong> gak ikut.
          </li>
          {plan.pendingCancel.length > 0 && (
            <li>
              <strong>{plan.pendingCancel.length} order lagi minta batal</strong> gak ikut. Putusin dulu di menu Orders.
            </li>
          )}
        </ul>
      </Modal>

      <Modal
        open={confirmFinish}
        onClose={() => busy === null && setConfirmFinish(false)}
        title="Masih ada yang belum dicentang"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-12" onClick={() => setConfirmFinish(false)} disabled={busy !== null}>
              Cek lagi
            </button>
            <button type="button" className="btn-dark btn-sm min-h-12" onClick={finish} disabled={busy !== null}>
              {busy === "finish" && <Loader2 className="size-4 animate-spin" />} Tetap selesai
            </button>
          </div>
        }
      >
        <p className="text-sm">{remaining.length} item belum dicentang:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {remaining.slice(0, 12).map((i) => (
            <li key={i.productId}>
              {i.name} ({itemProgress(i, state).bought}/{i.qty})
            </li>
          ))}
          {remaining.length > 12 && <li>dan {remaining.length - 12} lainnya</li>}
        </ul>
        <p className="mt-3 text-sm">Semua order yang lagi dibelanjakan bakal pindah ke {ORDER_STATUS_ID[PACKING_STATUS]}. Item yang habis sebaiknya ditandai dulu lewat tombol Habis.</p>
      </Modal>

      {stockItem && <StockOutDialog key={stockItem.productId} batchId={batchId} item={stockItem} bought={itemProgress(stockItem, state).bought} onClose={() => setStockItem(null)} />}
    </div>
  );
}

function RestaurantCard({
  batchId,
  group,
  state,
  by,
  online,
  open,
  onToggle,
  onStockOut,
}: {
  batchId: string;
  group: ShoppingGroup;
  state: ShoppingState | null;
  by: string;
  online: boolean;
  open: boolean;
  onToggle: () => void;
  onStockOut: (item: ShoppingItem) => void;
}) {
  const { notify } = useStore();
  const progress = groupProgress(group, state);
  const complete = progress.done === progress.total;
  const write = (p: Promise<unknown>) => p.catch((err) => notify(errorMessage(err, "Gagal menyimpan, coba lagi")));

  return (
    <section className="overflow-hidden rounded-xl border-2 border-ink bg-paper">
      <button type="button" onClick={onToggle} aria-expanded={open} className={cn("flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left", complete ? "bg-green/30" : "bg-yellow")}>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg leading-tight font-bold">{group.name}</span>
          <span className="text-sm font-semibold tabular-nums">
            {progress.done}/{progress.total} item
          </span>
        </span>
        <ChevronDown className={cn("size-6 shrink-0 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t-2 border-ink">
          <div className="space-y-1 px-4 py-3 text-sm">
            <a href={mapsUrl(group.name, group.address, group.location)} target="_blank" rel="noreferrer" className="flex min-h-11 items-start gap-2 font-semibold underline-offset-4 hover:underline">
              <MapPin className="mt-0.5 size-4 shrink-0" />
              <span>{group.address || group.location || "Buka di Google Maps"}</span>
              <ExternalLink className="mt-0.5 size-3.5 shrink-0 opacity-60" />
            </a>
            {group.hours && (
              <p className="flex items-start gap-2 text-ink/70">
                <Clock className="mt-0.5 size-4 shrink-0" /> {group.hours}
              </p>
            )}
          </div>
          <ul className="divide-y-2 divide-ink/10 border-t-2 border-ink/10">
            {group.items.map((item) => {
              const p = itemProgress(item, state);
              return (
                <li key={item.productId} className={cn("px-4 py-3", p.done && "bg-green/15")}>
                  <div className="flex items-start gap-3">
                    <label className="relative grid size-12 shrink-0 cursor-pointer place-items-center">
                      <input type="checkbox" className="peer sr-only" checked={p.done} onChange={(e) => write(setItemDone(batchId, item.productId, e.target.checked, item.qty, by))} aria-label={`Selesai ${item.name}`} />
                      <span className={cn("grid size-12 place-items-center rounded-lg border-2 border-ink peer-focus-visible:ring-4 peer-focus-visible:ring-pink-deep/30", p.done ? "bg-pink" : "bg-cream")}>
                        {p.done && <Check className="size-7" strokeWidth={3} />}
                      </span>
                    </label>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-semibold leading-snug", p.done && "text-ink/55 line-through")}>{item.name}</p>
                      <p className="text-xs text-ink/60">
                        {item.qty} {item.unit} · dari {item.orders.length} order
                      </p>
                    </div>
                    <button type="button" onClick={() => onStockOut(item)} disabled={!online} className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg border-2 border-ink bg-paper px-3 text-xs font-bold hover:bg-red-100">
                      <PackageX className="size-4" /> Habis
                    </button>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Kurangi ${item.name}`}
                      onClick={() => write(changeBought(batchId, item.productId, -1, by))}
                      disabled={p.bought <= 0}
                      className="grid size-14 shrink-0 place-items-center rounded-lg border-2 border-ink bg-cream disabled:opacity-40"
                    >
                      <Minus className="size-6" strokeWidth={3} />
                    </button>
                    <p className="flex-1 text-center text-sm font-semibold" aria-live="polite">
                      Dibeli <span className="font-display text-2xl font-bold tabular-nums">{p.bought}</span> dari <span className="tabular-nums">{item.qty}</span>
                    </p>
                    <button
                      type="button"
                      aria-label={`Tambah ${item.name}`}
                      onClick={() => write(changeBought(batchId, item.productId, 1, by))}
                      disabled={p.bought >= item.qty}
                      className="grid size-14 shrink-0 place-items-center rounded-lg border-2 border-ink bg-pink disabled:opacity-40"
                    >
                      <Plus className="size-6" strokeWidth={3} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <ActualTotalForm batchId={batchId} group={group} state={state} online={online} />
        </div>
      )}
    </section>
  );
}

function ActualTotalForm({ batchId, group, state, online }: { batchId: string; group: ShoppingGroup; state: ShoppingState | null; online: boolean }) {
  const { notify } = useStore();
  const saved = state?.restaurants[group.restaurantId];
  const estimate = group.items.reduce((s, i) => s + i.price * i.qty, 0);
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = draft !== undefined ? draft : (saved?.actualTotal ?? null);

  const save = async () => {
    setError(null);
    const amount = value;
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Foto struk harus JPG, PNG, atau WEBP.");
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setError("Foto struk maksimal 5 MB.");
      return;
    }
    setProgress(0);
    try {
      await saveActualTotal(batchId, group.restaurantId, amount, file ?? undefined, setProgress);
      setDraft(undefined);
      setFile(null);
      notify(amount ? `Belanja ${group.name} masuk Finance` : `Total belanja ${group.name} dihapus`);
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan total belanja."));
    } finally {
      setProgress(null);
    }
  };

  const [showReceipt, setShowReceipt] = useState(false);

  return (
    <div className="border-t-2 border-ink bg-cream px-4 py-4">
      <label htmlFor={`actual-${group.restaurantId}`} className="label">
        Total belanja aktual
      </label>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <NumberInput id={`actual-${group.restaurantId}`} currency required={false} min={0} max={100000000} className="min-h-12" placeholder={`Perkiraan ${rupiah(estimate).replace("Rp", "")}`} value={value} onValueChange={setDraft} />
        </div>
        <button type="button" className="btn-dark btn-sm min-h-12 shrink-0" onClick={save} disabled={!online || progress !== null}>
          {progress !== null ? <Loader2 className="size-4 animate-spin" /> : "Simpan"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border-2 border-ink bg-paper px-3 font-bold">
          <ReceiptText className="size-4" /> {file ? file.name.slice(0, 24) : saved?.receipt ? "Ganti foto struk" : "Foto struk (opsional)"}
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {saved?.receipt && (
          <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => setShowReceipt((v) => !v)}>
            {showReceipt ? "Tutup struk" : "Lihat struk"}
          </button>
        )}
        {saved?.actualTotal != null && draft === undefined && <span className="font-semibold text-ink/60">Tersimpan {rupiah(saved.actualTotal)}</span>}
      </div>
      {showReceipt && saved?.receipt && <div className="mt-2 max-w-xs"><PrivateImage key={saved.receipt.key} path={receiptPath(batchId, group.restaurantId)} alt={`Struk ${group.name}`} testId="receipt-image" className="aspect-[3/4] w-full" /></div>}
      {progress !== null && file && <p className="mt-1 text-xs font-semibold">Upload struk {progress}%</p>}
      {!online && <p className="mt-1 text-xs font-semibold text-ink/60">Simpan total butuh internet.</p>}
      {error && <p className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}

function StockOutDialog({ batchId, item, bought, onClose }: { batchId: string; item: ShoppingItem; bought: number; onClose: () => void }) {
  const { products, notify } = useStore();
  const short = Math.max(1, item.qty - bought);
  const [selected, setSelected] = useState<string[]>(() => suggestShortage(item.orders, short));
  const candidates = products.filter((p) => p.restaurantId === item.restaurantId && p.id !== item.productId);
  const [mode, setMode] = useState<"replace" | "refund">(candidates.length ? "replace" : "refund");
  const [draft, setDraft] = useState<ReplacementDraft>(EMPTY_REPLACEMENT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const affected = item.orders.filter((o) => selected.includes(o.orderId)).reduce((s, o) => s + o.qty, 0);

  const submit = async () => {
    setError(null);
    if (!selected.length) {
      setError("Pilih minimal satu pesanan.");
      return;
    }
    const draftError = mode === "replace" ? replacementDraftError(draft, item.price, candidates) : null;
    if (draftError) {
      setError(draftError);
      return;
    }
    setBusy(true);
    try {
      const res = await stockOut(batchId, {
        productId: item.productId,
        orderIds: selected,
        stockAction: mode,
        ...(mode === "replace" ? { replacementId: draft.replacementId, resolution: draft.resolution || undefined, note: draft.note.trim() || undefined } : {}),
      });
      notify(`${res.updated} pesanan diperbarui`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Stok habis"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-12" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="button" className="btn-primary btn-sm min-h-12" onClick={submit} disabled={busy || !selected.length}>
            {busy && <Loader2 className="size-4 animate-spin" />} {mode === "replace" ? "Ganti varian" : "Refund item"}
          </button>
        </div>
      }
    >
      <p className="font-display text-lg font-bold">{item.name}</p>
      <p className="text-sm text-ink/70">
        Dibeli {bought} dari {item.qty} {item.unit}. Kurang {item.qty - bought}.
      </p>

      <p className="label mt-4">Pesanan yang kena (terbaru di atas)</p>
      <ul className="space-y-2">
        {item.orders.map((o) => {
          const on = selected.includes(o.orderId);
          return (
            <li key={o.orderId}>
              <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 border-ink px-3 py-2", on ? "bg-pink-soft" : "bg-paper")}>
                <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={on} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, o.orderId] : s.filter((x) => x !== o.orderId)))} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{o.orderId}</span>
                  <span className="text-xs text-ink/60">
                    {o.customerName} · {formatDateTime(o.createdAt)}
                  </span>
                </span>
                <span className="font-display text-lg font-bold">×{o.qty}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink/60">Terpilih {affected} {item.unit}. Ganti varian atau refund berlaku untuk seluruh item ini di pesanan yang dipilih.</p>

      <fieldset className="mt-4 space-y-2">
        <legend className="label">Tindakan</legend>
        <label className={cn("flex min-h-12 items-center gap-3 rounded-lg border-2 border-ink px-3", !candidates.length && "opacity-50")}>
          <input type="radio" name="so-mode" className="size-5 accent-[#F28AB8]" checked={mode === "replace"} disabled={!candidates.length} onChange={() => setMode("replace")} />
          <span className="text-sm font-semibold">Ganti varian (harga awal {rupiah(item.price)})</span>
        </label>
        {mode === "replace" && <ReplacementPicker candidates={candidates} itemPrice={item.price} value={draft} onChange={setDraft} />}
        {!candidates.length && <p className="text-xs text-ink/60">Gak ada produk lain dari resto ini.</p>}
        <label className="flex min-h-12 items-center gap-3 rounded-lg border-2 border-ink px-3">
          <input type="radio" name="so-mode" className="size-5 accent-[#F28AB8]" checked={mode === "refund"} onChange={() => setMode("refund")} />
          <span className="text-sm font-semibold">Refund item (dicatat pending)</span>
        </label>
      </fieldset>
      {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
    </Modal>
  );
}
