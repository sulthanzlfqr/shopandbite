"use client";

import { useMemo, useState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { Modal } from "@/components/modal";
import { NumberInput } from "@/components/number-input";
import { EMPTY_REPLACEMENT, ReplacementPicker, replacementDraftError, type ReplacementDraft } from "@/components/admin/replacement-picker";
import { errorMessage } from "@/lib/api";
import { ORDER_TYPE_LABEL } from "@/lib/dadakan";
import { allocateStock, type AllocationPayload } from "@/lib/data/shopping";
import { openWaSheet } from "@/lib/wa-sheet";
import { cn, rupiah } from "@/lib/format";
import { allocationError, allocationRank, defaultAllocation, shortageRefundFor, shortageWarnings, type AllocationOrder } from "@/lib/shortage";
import type { ShoppingItem } from "@/lib/shopping";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";
import { stockAskLabel, stockAskStatus } from "@/lib/owner-actions";
import { useNowMs } from "@/lib/use-mounted";

type RowDraft = { mode: "refund" | "substitute"; subQty: number | null; replacement: ReplacementDraft };

const EMPTY_ROW: RowDraft = { mode: "refund", subQty: null, replacement: EMPTY_REPLACEMENT };

export function AllocateDialog({ batchId, item, initialBought, onClose }: { batchId: string; item: ShoppingItem; initialBought: number; onClose: () => void }) {
  const { products, orders, restaurants, notify } = useStore();
  const nowMs = useNowMs();
  const refs: AllocationOrder[] = useMemo(
    () => item.orders.map((o) => ({ orderId: o.orderId, customerName: o.customerName, qty: o.qty, orderType: o.orderType ?? "batch", paidAt: o.paidAt ?? o.createdAt, createdAt: o.createdAt })).sort(allocationRank),
    [item.orders],
  );
  const total = refs.reduce((s, o) => s + o.qty, 0);
  const [bought, setBought] = useState<number | null>(Math.min(initialBought, total));
  const [alloc, setAlloc] = useState<Record<string, number | null>>(() => defaultAllocation(refs, Math.min(initialBought, total)));
  const [rows, setRows] = useState<Record<string, RowDraft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const candidates = products.filter((p) => p.restaurantId === item.restaurantId && p.id !== item.productId);
  const drinkIds = useMemo(() => new Set(products.filter((p) => p.isDrink).map((p) => p.id)), [products]);

  const changeBought = (v: number | null) => {
    setBought(v);
    if (v !== null) setAlloc(defaultAllocation(refs, Math.min(Math.max(0, v), total)));
  };
  const row = (id: string) => rows[id] ?? EMPTY_ROW;
  const setRow = (id: string, patch: Partial<RowDraft>) => setRows((r) => ({ ...r, [id]: { ...row(id), ...patch } }));
  const numericAlloc = Object.fromEntries(refs.map((o) => [o.orderId, alloc[o.orderId] ?? -1]));
  const sum = refs.reduce((s, o) => s + Math.max(0, alloc[o.orderId] ?? 0), 0);

  const preview = (o: AllocationOrder) => {
    const order = orders.find((x) => x.id === o.orderId);
    const got = alloc[o.orderId] ?? 0;
    const short = o.qty - got;
    const r = row(o.orderId);
    const subQty = r.mode === "substitute" ? Math.min(short, r.subQty ?? 0) : 0;
    const orderItem = order?.items.find((i) => i.productId === item.productId);
    const refund = order && orderItem ? shortageRefundFor(order, orderItem, short - subQty) : 0;
    const sub = r.mode === "substitute" ? candidates.find((p) => p.id === r.replacement.replacementId) : undefined;
    const simulated: Order | null = order && orderItem
      ? { ...order, items: order.items.map((i) => (i.productId === item.productId ? { ...i, fulfilledQty: got, shortage: short > 0 ? { qty: short, resolution: sub ? "substitute" : "refund", refundQty: short - subQty, refundAmount: refund, substitute: sub ? { productId: sub.id, name: sub.name, price: sub.price, qty: subQty } : null, status: "pending", at: "", by: "" } : null } : i)) }
      : null;
    return { short, refund, warnings: simulated ? shortageWarnings(simulated, restaurants, drinkIds) : [] };
  };

  const submit = async () => {
    setError(null);
    if (bought === null) return setError("Isi jumlah yang dibeli.");
    const problem = allocationError(refs, bought, numericAlloc);
    if (problem) return setError(problem);
    const payload: AllocationPayload[] = [];
    for (const o of refs) {
      const got = alloc[o.orderId] ?? 0;
      const short = o.qty - got;
      const r = row(o.orderId);
      if (short > 0 && r.mode === "substitute") {
        const draftError = replacementDraftError(r.replacement, item.price, candidates);
        if (draftError) return setError(`${o.orderId}: ${draftError}`);
        if (!r.subQty || r.subQty < 1 || r.subQty > short) return setError(`${o.orderId}: jumlah pengganti 1 sampai ${short}.`);
        payload.push({ orderId: o.orderId, qty: got, substitute: { productId: r.replacement.replacementId, qty: r.subQty, ...(r.replacement.resolution ? { resolution: r.replacement.resolution } : {}), ...(r.replacement.note.trim() ? { note: r.replacement.note.trim() } : {}) } });
      } else payload.push({ orderId: o.orderId, qty: got });
    }
    setBusy(true);
    try {
      const res = await allocateStock(batchId, { productId: item.productId, bought, allocations: payload });
      const shortIds = payload.filter((p) => p.qty < (refs.find((o) => o.orderId === p.orderId)?.qty ?? 0)).map((p) => p.orderId);
      notify(`Stok ${item.name} dibagi ke ${res.updated} pesanan`);
      onClose();
      if (shortIds.length) openWaSheet({ orderIds: shortIds, templateId: "a-shortage", followUp: true });
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pembagian stok."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Bagi stok"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className={cn("mr-auto text-sm font-semibold tabular-nums", bought !== null && sum !== bought && "text-red-700")}>Alokasi {sum} / dibeli {bought ?? 0}</span>
          <button type="button" className="btn-ghost btn-sm min-h-12" onClick={onClose} disabled={busy}>Batal</button>
          <button type="button" data-testid="allocate-submit" className="btn-primary btn-sm min-h-12" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Simpan pembagian
          </button>
        </div>
      }
    >
      <div data-testid="allocate-dialog">
        <p className="font-display text-lg font-bold">{item.name}</p>
        <p className="text-sm text-ink/70">Dibutuhkan {total} {item.unit} dari {refs.length} pesanan. Prioritas dapat duluan, lalu yang bayar paling awal.</p>
        <div className="mt-3 max-w-40">
          <label className="label" htmlFor="alloc-bought">Jumlah dibeli</label>
          <NumberInput id="alloc-bought" value={bought} min={0} max={total} required onValueChange={changeBought} />
        </div>
        <ul className="mt-4 space-y-3">
          {refs.map((o) => {
            const p = preview(o);
            const r = row(o.orderId);
            return (
              <li key={o.orderId} data-testid="allocate-row" data-order={o.orderId} className={cn("rounded-lg border-2 border-ink p-3", p.short > 0 ? "bg-pink-soft" : "bg-paper")}>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{o.orderId}</p>
                    <p className="text-xs text-ink/65">{o.customerName} · {ORDER_TYPE_LABEL[o.orderType]} · pesan {o.qty}</p>
                  </div>
                  <div className="w-28">
                    <label className="sr-only" htmlFor={`alloc-${o.orderId}`}>Dapat buat {o.orderId}</label>
                    <NumberInput id={`alloc-${o.orderId}`} value={alloc[o.orderId] ?? null} min={0} max={o.qty} required onValueChange={(v) => setAlloc((a) => ({ ...a, [o.orderId]: v }))} />
                  </div>
                </div>
                {p.short > 0 && (() => {
                  const order = orders.find((x) => x.id === o.orderId);
                  const orderItem = order?.items.find((i) => i.productId === item.productId);
                  if (!order || !orderItem) return null;
                  const ask = stockAskStatus(order, orderItem, nowMs);
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button type="button" data-testid="stock-ask" className="btn-primary btn-sm min-h-11 !bg-green" onClick={() => openWaSheet({ orderIds: [o.orderId], templateId: "a-stock-ask", stockAsk: { productId: item.productId, shortQty: p.short } })}>
                        <MessageCircle className="size-4" /> Chat customer soal stok
                      </button>
                      <span data-testid="stock-ask-status" data-state={ask.state} className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold", ask.state === "waiting" ? "bg-yellow" : ask.state === "overdue" ? "bg-red-100" : "bg-paper")}>{stockAskLabel(ask)}</span>
                    </div>
                  );
                })()}
                {p.short > 0 && (
                  <div className="mt-2 space-y-2 text-sm">
                    <p className="font-semibold">Kurang {p.short}. Penanganan:</p>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Penanganan ${o.orderId}`}>
                      <button type="button" role="radio" aria-checked={r.mode === "refund"} className={cn("min-h-11 rounded-md border-2 border-ink px-3 text-xs font-bold", r.mode === "refund" ? "bg-pink" : "bg-paper")} onClick={() => setRow(o.orderId, { mode: "refund" })}>Refund</button>
                      <button type="button" role="radio" aria-checked={r.mode === "substitute"} disabled={!candidates.length} className={cn("min-h-11 rounded-md border-2 border-ink px-3 text-xs font-bold disabled:opacity-40", r.mode === "substitute" ? "bg-pink" : "bg-paper")} onClick={() => setRow(o.orderId, { mode: "substitute", subQty: r.subQty ?? p.short })}>Ganti varian</button>
                    </div>
                    {r.mode === "substitute" && (
                      <div className="space-y-2 rounded-md border-2 border-dashed border-ink p-2">
                        <ReplacementPicker candidates={candidates} itemPrice={item.price} qty={r.subQty ?? undefined} value={r.replacement} onChange={(next) => setRow(o.orderId, { replacement: next })} />
                        <label className="label" htmlFor={`sub-qty-${o.orderId}`}>Jumlah pengganti (sisanya refund)</label>
                        <div className="w-28"><NumberInput id={`sub-qty-${o.orderId}`} value={r.subQty} min={1} max={p.short} onValueChange={(v) => setRow(o.orderId, { subQty: v })} /></div>
                      </div>
                    )}
                    {p.refund > 0 && <p className="text-xs font-semibold text-red-700">Refund {rupiah(p.refund)}</p>}
                    {p.warnings.map((w) => <p key={w} className="text-xs font-semibold">⚠️ {w}</p>)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
