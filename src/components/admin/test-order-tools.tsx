"use client";

import { useState } from "react";
import { FlaskConical, Loader2, MessageCircle, Trash2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";
import { openWaSheet } from "@/lib/wa-sheet";
import type { BulkOrderAction, BulkOrderResult } from "@/lib/store-context";
import { DELETE_MANY_WORD, deleteConfirmOk, deleteConfirmWord, isTestOrder, TEST_BADGE } from "@/lib/test-orders";
import type { Order } from "@/lib/types";

export function TestBadge({ order, className }: { order: { isTest?: boolean | null }; className?: string }) {
  if (!isTestOrder(order)) return null;
  return (
    <span data-testid="test-badge" className={cn("inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink bg-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-cream", className)}>
      <FlaskConical className="size-3" /> {TEST_BADGE}
    </span>
  );
}

function summarize(results: BulkOrderResult[], done: string) {
  const ok = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const fileErrors = results.reduce((s, r) => s + (r.fileErrors ?? 0), 0);
  const parts = [`${ok} order ${done}`];
  if (failed.length) parts.push(`${failed.length} gagal: ${failed.map((f) => `${f.id} (${f.error ?? "gagal"})`).join(", ")}`);
  if (fileErrors) parts.push(`${fileErrors} file gagal dihapus dari storage`);
  return parts.join(" · ");
}

export function DeleteOrdersDialog({
  ids,
  open,
  onClose,
  onDone,
  allTest,
}: {
  ids: string[];
  open: boolean;
  onClose: () => void;
  onDone?: () => void;
  allTest?: boolean;
}) {
  const { bulkOrders, deleteOrder, notify } = useStore();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const word = allTest ? DELETE_MANY_WORD : deleteConfirmWord(ids);
  const ready = allTest ? typed.trim() === word : deleteConfirmOk(ids, typed);

  const close = () => {
    if (busy) return;
    setTyped("");
    setError(null);
    onClose();
  };

  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      if (allTest) {
        const results = await bulkOrders("delete-all-test", [], typed.trim());
        notify(results.length ? summarize(results, "tes dihapus permanen") : "Gak ada order tes yang perlu dihapus");
      } else if (ids.length === 1) {
        await deleteOrder(ids[0], typed.trim());
        notify(`${ids[0]} dihapus permanen`);
      } else {
        notify(summarize(await bulkOrders("delete", ids, typed.trim()), "dihapus permanen"));
      }
      setTyped("");
      onDone?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Gagal menghapus. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={allTest ? "Hapus semua order tes" : ids.length === 1 ? `Hapus permanen ${ids[0]}` : `Hapus permanen ${ids.length} order`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost min-h-11" onClick={close} disabled={busy}>Batal</button>
          <button type="button" data-testid="confirm-delete" className="btn-primary min-h-11 !bg-red-600 !text-white" onClick={run} disabled={!ready || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Hapus permanen
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p>
          {allTest ? "Semua order yang ditandai order tes" : ids.length === 1 ? "Order ini" : `${ids.length} order ini`} bakal dihapus permanen beserta bukti bayar, klaim referensi/hash bukti, ulasan, catatan internal, dan pemakaian voucher (kuota voucher dikembalikan). Kapasitas batch ikut dikembalikan. Tindakan ini gak bisa dibatalkan.
        </p>
        {!allTest && ids.length > 1 && <p className="max-h-28 overflow-auto rounded-md bg-cream px-3 py-2 font-mono text-xs break-all">{ids.join(", ")}</p>}
        <label className="label" htmlFor="delete-confirm">Ketik <span className="font-mono font-bold">{word}</span> untuk konfirmasi</label>
        <input id="delete-confirm" className="input min-h-11 font-mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        {error && <p role="alert" className="font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

export function SelectionBar({ ids, onClear, onDone }: { ids: string[]; onClear: () => void; onDone: () => void }) {
  const { bulkOrders, notify } = useStore();
  const [busy, setBusy] = useState<BulkOrderAction | null>(null);
  const [deleting, setDeleting] = useState(false);
  if (!ids.length) return null;

  const mark = async (action: "mark-test" | "unmark-test") => {
    setBusy(action);
    try {
      notify(summarize(await bulkOrders(action, ids), action === "mark-test" ? "ditandai order tes" : "batal ditandai tes"));
      onDone();
    } catch (err) {
      notify(errorMessage(err, "Gagal memproses order"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div data-testid="selection-bar" className="sticky bottom-20 z-30 mt-4 flex flex-wrap items-center gap-2 rounded-xl border-2 border-ink bg-paper p-3 shadow-hard md:bottom-4">
        <p className="mr-auto text-sm font-bold">{ids.length} dipilih</p>
        <button type="button" data-testid="selection-wa" className="btn-primary btn-sm min-h-11 !bg-green" disabled={!!busy} onClick={() => openWaSheet({ orderIds: ids })}>
          <MessageCircle className="size-4" /> Kirim WA
        </button>
        <button type="button" className="btn-ghost btn-sm min-h-11" disabled={!!busy} onClick={() => mark("mark-test")}>
          {busy === "mark-test" ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Tandai order tes
        </button>
        <button type="button" className="btn-ghost btn-sm min-h-11" disabled={!!busy} onClick={() => mark("unmark-test")}>
          {busy === "unmark-test" ? <Loader2 className="size-4 animate-spin" /> : null} Batal tandai tes
        </button>
        <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600 !text-white" disabled={!!busy} onClick={() => setDeleting(true)}>
          <Trash2 className="size-4" /> Hapus permanen
        </button>
        <button type="button" className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4" onClick={onClear}>Batal pilih</button>
      </div>
      <DeleteOrdersDialog ids={ids} open={deleting} onClose={() => setDeleting(false)} onDone={onDone} />
    </>
  );
}

export function DrawerTestSection({ order, onDeleted }: { order: Order; onDeleted: () => void }) {
  const { adminOrderAction, notify } = useStore();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const test = isTestOrder(order);

  const toggle = async () => {
    setBusy(true);
    try {
      await adminOrderAction(order.id, { action: "mark-test", isTest: !test });
      notify(test ? `${order.id} bukan order tes lagi` : `${order.id} ditandai sebagai order tes`);
    } catch (err) {
      notify(errorMessage(err, "Gagal mengubah tanda order tes"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-testid="test-order-section" className="rounded-lg border-2 border-dashed border-ink bg-paper p-4">
      <p className="kicker text-[10px] text-pink-deep">Order tes & hapus</p>
      <p className="mt-1 text-sm text-ink/70">
        {test ? "Order ini ditandai order tes: gak dihitung di Overview, Finance, statistik, kuota voucher, kapasitas batch, dan ulasan terverifikasi." : "Tandai kalau ini order percobaan supaya gak masuk hitungan statistik, voucher, dan kapasitas batch."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={toggle} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} {test ? "Batalkan tanda order tes" : "Tandai sebagai order tes"}
        </button>
        <button type="button" className="btn-primary btn-sm min-h-11 !bg-red-600 !text-white" onClick={() => setDeleting(true)}>
          <Trash2 className="size-4" /> Hapus permanen
        </button>
      </div>
      <DeleteOrdersDialog ids={[order.id]} open={deleting} onClose={() => setDeleting(false)} onDone={onDeleted} />
    </section>
  );
}

export function TestOrdersSettingsPanel() {
  const { orders, orderWindowDays } = useStore();
  const [open, setOpen] = useState(false);
  const count = orders.filter(isTestOrder).length;
  return (
    <section data-testid="test-orders-settings" className="panel mt-6 max-w-2xl p-5">
      <p className="font-display text-lg font-bold">Order tes</p>
      <p className="mt-1 text-sm text-ink/65">
        Hapus permanen semua order yang ditandai order tes, termasuk bukti bayar, ulasan, catatan internal, dan pemakaian voucher. Order yang bukan order tes gak ikut terhapus.
      </p>
      <p className="mt-2 text-sm font-semibold">{count} order tes di {orderWindowDays} hari terakhir yang kelihatan di daftar Orders</p>
      <button type="button" className="btn-primary btn-sm mt-4 min-h-11 !bg-red-600 !text-white" onClick={() => setOpen(true)}>
        <Trash2 className="size-4" /> Hapus semua order tes
      </button>
      <DeleteOrdersDialog ids={[]} allTest open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
