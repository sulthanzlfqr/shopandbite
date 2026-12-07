"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, MapPin, Printer, RotateCcw, ShoppingBasket } from "lucide-react";
import { PageHeader } from "@/components/admin/admin-shell";
import { EmptyState } from "@/components/ui";
import { Wordmark } from "@/components/brand";
import { batchLabel, openBatches } from "@/lib/availability";
import { cn, formatDay, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { activeItems } from "@/lib/order-rules";
import { deliveredLines } from "@/lib/shortage";
import { dadakanDays, shoppingKeyLabel, shoppingKeyOf, shoppingPath } from "@/lib/dadakan";

type Row = { productId: string; name: string; price: number; qty: number; orders: number };

export default function ShoppingListPage() {
  const { batches, orders, checklist, toggleChecklist, resetChecklist } = useStore();
  const [choice, setChoice] = useState<string | null>(null);
  const batchId = choice ?? openBatches(batches)[0]?.id ?? batches[0]?.id ?? "";
  const days = dadakanDays(orders);
  const title = shoppingKeyLabel(batchId, batches);
  const batch = batches.find((b) => b.id === batchId);
  const shoppingDate = batch?.shoppingDate ?? days.find((d) => d.key === batchId)?.date;

  const paidOrders = orders.filter((o) => shoppingKeyOf(o) === batchId && o.paymentStatus === "paid" && o.status !== "cancelled");
  const pendingCount = orders.filter((o) => shoppingKeyOf(o) === batchId && o.status !== "cancelled" && o.paymentStatus !== "paid" && o.paymentStatus !== "refunded").length;

  const byStore = new Map<string, Map<string, Row>>();
  const boxOrders = new Map<string, number>();
  for (const o of paidOrders) {
    for (const rid of o.boxRestaurantIds ?? []) {
      const name = o.items.find((i) => i.restaurantId === rid)?.restaurantName;
      if (name) boxOrders.set(name, (boxOrders.get(name) ?? 0) + 1);
    }
    for (const i of activeItems(o)) {
      const store = byStore.get(i.restaurantName) ?? new Map<string, Row>();
      for (const l of deliveredLines(i)) {
        const row = store.get(l.productId) ?? { productId: l.productId, name: l.name, price: l.price, qty: 0, orders: 0 };
        row.qty += l.qty;
        row.orders += 1;
        store.set(l.productId, row);
      }
      byStore.set(i.restaurantName, store);
    }
  }
  const groups = Array.from(byStore.entries())
    .map(([store, rows]) => ({ store, rows: Array.from(rows.values()), total: Array.from(rows.values()).reduce((s, r) => s + r.price * r.qty, 0) }))
    .sort((a, b) => a.store.localeCompare(b.store));

  const checked = checklist[batchId] ?? [];
  const allKeys = groups.flatMap((g) => g.rows.map((r) => `${g.store}::${r.productId}`));
  const doneCount = allKeys.filter((k) => checked.includes(k)).length;
  const grandTotal = groups.reduce((s, g) => s + g.total, 0);
  const totalQty = groups.reduce((s, g) => s + g.rows.reduce((x, r) => x + r.qty, 0), 0);

  return (
    <>
      <PageHeader
        kicker="Shopping list generator"
        title="Shopping List"
        actions={
          <>
            {batchId && (
              <Link href={shoppingPath(batchId)} className="btn-primary btn-sm min-h-11">
                <ShoppingBasket className="size-4" /> Mode belanja
              </Link>
            )}
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => resetChecklist(batchId)} disabled={doneCount === 0}>
              <RotateCcw className="size-4" /> Reset ceklis
            </button>
            <button type="button" className="btn-dark btn-sm min-h-11" onClick={() => window.print()} disabled={groups.length === 0}>
              <Printer className="size-4" /> Print
            </button>
          </>
        }
      />

      <div className="panel mb-6 grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-end no-print">
        <div>
          <label htmlFor="sl-batch" className="label">Batch atau tanggal dadakan</label>
          <select id="sl-batch" className="input" value={batchId} onChange={(e) => setChoice(e.target.value)}>
            <optgroup label="Batch">
              {batches.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)} ({b.status})</option>)}
            </optgroup>
            {days.length > 0 && (
              <optgroup label="Order dadakan">
                {days.map((d) => <option key={d.key} value={d.key}>{shoppingKeyLabel(d.key, batches)} ({d.paid} lunas{d.unpaid ? `, ${d.unpaid} belum` : ""})</option>)}
              </optgroup>
            )}
          </select>
        </div>
        <p className="text-xs text-ink/60 sm:max-w-64">Hanya dari order dengan payment <strong>Paid</strong>. {pendingCount > 0 && `${pendingCount} order lain belum lunas & tidak dihitung.`} Item yang habis ditandai lewat detail order (ganti varian atau refund), item refund gak masuk daftar.</p>
      </div>

      <div className="mb-6 hidden print:block">
        <Wordmark className="text-2xl" />
        <p className="mt-2 font-display text-xl font-bold">Shopping list · {title}</p>
        <p className="text-sm">Belanja {shoppingDate && formatDay(shoppingDate)} · {paidOrders.length} order paid · {totalQty} item · {rupiah(grandTotal)}</p>
      </div>

      {groups.length === 0 ? (
        <EmptyState title="Belum ada yang dibelanjakan" body="Belum ada order Paid di batch ini. Verifikasi pembayaran dulu di menu Orders." />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 no-print">
            {[
              ["Toko", String(groups.length)],
              ["Total item", String(totalQty)],
              ["Order paid", String(paidOrders.length)],
              ["Modal belanja", rupiah(grandTotal)],
            ].map(([l, v]) => (
              <div key={l} className="panel p-4">
                <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">{l}</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums">{v}</p>
              </div>
            ))}
          </div>

          <div className="mb-6 no-print">
            <div className="flex justify-between text-sm font-semibold">
              <span>Progress belanja</span>
              <span>{doneCount}/{allKeys.length}</span>
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-paper">
              <div className="h-full bg-pink-deep transition-all" style={{ width: `${allKeys.length ? (doneCount / allKeys.length) * 100 : 0}%` }} />
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {groups.map((g) => {
              const storeDone = g.rows.every((r) => checked.includes(`${g.store}::${r.productId}`));
              return (
                <section key={g.store} className={cn("panel print-plain break-inside-avoid overflow-hidden", storeDone && "opacity-70")}>
                  <header className={cn("flex items-center justify-between gap-3 border-b-2 border-ink px-4 py-3", storeDone ? "bg-green/25" : "bg-yellow")}>
                    <p className="flex items-center gap-2 font-display text-lg font-bold">
                      <MapPin className="size-4" /> {g.store}
                      {boxOrders.get(g.store) ? <span className="rounded-full border-2 border-ink bg-paper px-2 text-[11px]">{boxOrders.get(g.store)} order pakai box</span> : null}
                    </p>
                    <p className="font-display font-bold tabular-nums">{rupiah(g.total)}</p>
                  </header>
                  <ul className="divide-y divide-ink/15">
                    {g.rows.map((r) => {
                      const key = `${g.store}::${r.productId}`;
                      const done = checked.includes(key);
                      return (
                        <li key={key}>
                          <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-cream">
                            <input type="checkbox" className="peer sr-only" checked={done} onChange={() => toggleChecklist(batchId, key)} />
                            <span className={cn("grid size-7 shrink-0 place-items-center rounded-md border-2 border-ink peer-focus-visible:ring-4 peer-focus-visible:ring-pink-deep/30", done ? "bg-pink text-ink" : "bg-paper")}>
                              {done && <Check className="size-4" strokeWidth={3} />}
                            </span>
                            <span className={cn("min-w-0 flex-1", done && "text-ink/50 line-through")}>
                              <span className="block font-semibold">{r.name}</span>
                              <span className="text-xs text-ink/60">{rupiah(r.price)} / pcs · dari {r.orders} order</span>
                            </span>
                            <span className="text-right">
                              <span className="block font-display text-xl font-bold">×{r.qty}</span>
                              <span className="text-xs tabular-nums text-ink/60">{rupiah(r.price * r.qty)}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          <div className="mt-6 flex items-center justify-between rounded-xl border-2 border-ink bg-ink p-5 text-cream print-plain">
            <p className="font-display font-bold uppercase">Total modal belanja</p>
            <p className="font-display text-2xl font-bold tabular-nums">{rupiah(grandTotal)}</p>
          </div>
        </>
      )}
    </>
  );
}
