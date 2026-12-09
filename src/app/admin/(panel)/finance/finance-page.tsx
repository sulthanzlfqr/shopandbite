"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader, StatCard } from "@/components/admin/admin-shell";
import { NumberInput } from "@/components/number-input";
import { batchLabel } from "@/lib/availability";
import { cn, formatDate, rupiah } from "@/lib/format";
import { newId, useStore } from "@/lib/store";
import { statsExpenses, statsOrders } from "@/lib/stats-scope";
import { effectiveTotals, itemRefundTotal } from "@/lib/order-rules";
import { chargesOf, chargeTotals } from "@/lib/price-adjust";
import { effectiveVoucherDiscount, netJastip } from "@/lib/vouchers";
import { DADAKAN_KEY_PREFIX, ORDER_TYPE_LABEL, orderTypeOf, PRIORITAS_KEY_PREFIX, shoppingKeyLabel } from "@/lib/dadakan";
import type { Order, OrderType } from "@/lib/types";

export default function FinancePage() {
  const { orders: allOrders, batches, expenses: allExpenses, addExpense, removeExpense, notify, orderWindowDays, statsStartDate } = useStore();
  const orders = statsOrders(allOrders, statsStartDate);
  const expenses = statsExpenses(allExpenses, statsStartDate);
  const [batchId, setBatchId] = useState("all");
  const [type, setType] = useState<OrderType | "all">("all");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const expenseType = (e: { batchId?: string }): OrderType => (e.batchId?.startsWith(DADAKAN_KEY_PREFIX) ? "dadakan" : e.batchId?.startsWith(PRIORITAS_KEY_PREFIX) ? "prioritas" : "batch");
  const inScope = <T extends { batchId?: string }>(x: T) => batchId === "all" || x.batchId === batchId;
  const revenueOf = (o: Order) => netJastip(o, effectiveTotals(o).jastip) + (o.priorityFee ?? 0) + (o.queueFee ?? 0);
  const paid = orders.filter((o) => o.paymentStatus === "paid" && o.status !== "cancelled" && inScope(o) && (type === "all" || orderTypeOf(o) === type));
  const scopedExpenses = expenses.filter((e) => inScope(e) && (type === "all" || expenseType(e) === type));
  const flexRows = (["dadakan", "prioritas", "antri"] as const).map((t) => {
    const os = orders.filter((o) => orderTypeOf(o) === t && o.paymentStatus === "paid" && o.status !== "cancelled");
    const j = os.reduce((s, o) => s + revenueOf(o), 0);
    const e = expenses.filter((x) => expenseType(x) === t).reduce((s, x) => s + x.amount, 0);
    return { type: t, label: ORDER_TYPE_LABEL[t], orders: os.length, cost: os.reduce((s, o) => s + effectiveTotals(o).subtotal, 0), tax: os.reduce((s, o) => s + effectiveTotals(o).tax, 0), j, e, profit: j - e };
  });

  const productCost = paid.reduce((s, o) => s + effectiveTotals(o).subtotal, 0);
  const taxHeld = paid.reduce((s, o) => s + effectiveTotals(o).tax, 0);
  const jastip = paid.reduce((s, o) => s + revenueOf(o), 0);
  const voucherTotal = paid.reduce((s, o) => s + effectiveVoucherDiscount(o, effectiveTotals(o).jastip), 0);
  const itemRefunds = paid.reduce((s, o) => s + itemRefundTotal(o), 0);
  const opex = scopedExpenses.reduce((s, e) => s + e.amount, 0);
  const extra = paid.reduce((acc, o) => {
    const t = chargeTotals(o);
    return { paid: acc.paid + t.paid, outstanding: acc.outstanding + t.outstanding, waived: acc.waived + t.waived, count: acc.count + chargesOf(o).length };
  }, { paid: 0, outstanding: 0, waived: 0, count: 0 });
  const cashIn = productCost + taxHeld + jastip - extra.waived - extra.outstanding;
  const profit = jastip - opex - extra.waived;
  const margin = jastip > 0 ? Math.round((profit / jastip) * 100) : 0;

  const perBatch = batches
    .map((b) => {
      const os = orders.filter((o) => o.batchId === b.id && o.paymentStatus === "paid" && o.status !== "cancelled");
      const j = os.reduce((s, o) => s + netJastip(o, effectiveTotals(o).jastip), 0);
      const e = expenses.filter((x) => x.batchId === b.id).reduce((s, x) => s + x.amount, 0);
      return { b, orders: os.length, cost: os.reduce((s, o) => s + effectiveTotals(o).subtotal, 0), tax: os.reduce((s, o) => s + effectiveTotals(o).tax, 0), j, e, profit: j - e };
    })
    .sort((a, b) => b.b.number - a.b.number);

  const add = (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = amount ?? 0;
    if (label.trim().length < 3) return setError("Keterangan minimal 3 karakter");
    if (!(n > 0)) return setError("Nominal harus lebih dari 0");
    setError(null);
    addExpense({ id: newId("e"), label: label.trim(), amount: n, batchId: batchId === "all" ? undefined : batchId });
    setLabel("");
    setAmount(null);
    notify("Pengeluaran ditambahkan");
  };

  const share = (v: number) => (cashIn > 0 ? `${(v / cashIn) * 100}%` : "0%");

  return (
    <>
      <PageHeader
        kicker="Finance"
        title="Finance"
        actions={
          <>
            <select className="input min-h-11 w-auto" value={type} onChange={(e) => { const v = e.target.value as OrderType | "all"; setType(v); if (v !== "all" && v !== "batch") setBatchId("all"); }} aria-label="Pilih tipe order">
              <option value="all">Semua tipe</option>
              <option value="batch">Batch saja</option>
              <option value="dadakan">Dadakan saja</option>
              <option value="prioritas">Prioritas saja</option>
              <option value="antri">Jasa antri saja</option>
            </select>
            <select className="input min-h-11 w-auto" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Pilih batch" disabled={type !== "all" && type !== "batch"}>
              <option value="all">Semua batch</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)}</option>)}
            </select>
          </>
        }
      />

      <p data-testid="stats-start" className="mb-4 text-sm text-ink/60">Angka dihitung mulai {formatDate(statsStartDate)} (bisa diubah di Settings) dari order {orderWindowDays} hari terakhir, tanpa order tes.</p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-6">
        <StatCard label="Total product cost" value={rupiah(productCost)} hint="uang titipan, dibelanjakan" />
        <StatCard label="PPN titipan" value={rupiah(taxHeld)} hint="dibayar ke resto, bukan pendapatan" />
        <StatCard label="Revenue jasa" value={rupiah(jastip)} hint={voucherTotal > 0 ? `bersih, udah dipotong voucher ${rupiah(voucherTotal)}` : "biaya jasa + prioritas + antri"} tone="pink" />
        <StatCard label="Refund item" value={rupiah(itemRefunds)} hint="stok habis, dikembalikan" />
        <StatCard label="Operational expenses" value={rupiah(opex)} hint={`${scopedExpenses.length} catatan`} tone="yellow" />
        <StatCard label="Estimated profit" value={rupiah(profit)} hint={`margin ${margin}% dari biaya jasa`} tone="ink" />
      </div>

      {extra.count > 0 && (
        <section className="panel mt-6 grid gap-3 p-5 sm:grid-cols-3">
          <div>
            <p className="kicker text-[10px] text-pink-deep">Kekurangan bayar lunas</p>
            <p className="font-display text-xl font-bold tabular-nums">{rupiah(extra.paid)}</p>
          </div>
          <div>
            <p className="kicker text-[10px] text-pink-deep">Belum lunas</p>
            <p className="font-display text-xl font-bold tabular-nums">{rupiah(extra.outstanding)}</p>
            <p className="text-xs text-ink/60">masih ditalangin dulu</p>
          </div>
          <div>
            <p className="kicker text-[10px] text-pink-deep">Dibebaskan</p>
            <p className="font-display text-xl font-bold tabular-nums">{rupiah(extra.waived)}</p>
            <p className="text-xs text-ink/60">ngurangin profit</p>
          </div>
        </section>
      )}

      <section className="panel mt-6 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold uppercase">Komposisi uang masuk</h2>
          <p className="text-sm text-ink/60">Total diterima {rupiah(cashIn)} dari {paid.length} order paid</p>
        </div>
        <div className="mt-5 flex h-10 overflow-hidden rounded-md border-2 border-ink text-[11px] font-bold">
          <div className="flex items-center overflow-hidden bg-cream-dark px-2 whitespace-nowrap" style={{ width: share(productCost) }}>Product cost</div>
          {taxHeld > 0 && <div className="flex items-center overflow-hidden border-l-2 border-ink bg-cream px-2 whitespace-nowrap" style={{ width: share(taxHeld) }}>PPN</div>}
          <div className="flex items-center overflow-hidden border-l-2 border-ink bg-pink-strong px-2 whitespace-nowrap text-ink" style={{ width: share(jastip) }}>Biaya jasa</div>
        </div>
        <p className="mt-3 text-sm text-ink/70">
          Product cost dan PPN adalah uang customer yang dipakai belanja dan dibayar ke toko, <strong>bukan pendapatan</strong>. PPN cuma muncul buat resto yang harga menunya belum termasuk PPN. Ongkir dibayar customer langsung ke kurir, jadi gak masuk sini. Profit dihitung dari biaya jasa dikurangi biaya operasional. Item yang direfund karena stok habis dan potongan voucher udah dikurangi.
        </p>
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section className="panel overflow-hidden">
          <h2 className="border-b-2 border-ink px-5 py-4 font-display text-lg font-bold uppercase">Per batch</h2>
          <ul className="divide-y-2 divide-ink/15 md:hidden">
            {[
              ...perBatch.map((r) => ({ key: r.b.id, label: `#${r.b.number} ${r.b.name}`, active: batchId === r.b.id, ...r })),
              ...flexRows.filter((r) => r.orders + r.e > 0).map((r) => ({ key: r.type, active: type === r.type, ...r })),
            ].map((r) => (
              <li key={r.key} className={cn("px-5 py-4", r.active && "bg-yellow/30")}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 font-semibold">{r.label}</p>
                  <p className={cn("shrink-0 font-display text-lg font-bold tabular-nums", r.profit < 0 && "text-red-700")}>{rupiah(r.profit)}</p>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums">
                  <dt className="text-ink/60">Order</dt><dd className="text-right">{r.orders}</dd>
                  <dt className="text-ink/60">Product cost</dt><dd className="text-right text-ink/60">{rupiah(r.cost)}</dd>
                  <dt className="text-ink/60">PPN titipan</dt><dd className="text-right text-ink/60">{rupiah(r.tax)}</dd>
                  <dt className="text-ink/60">Biaya jasa</dt><dd className="text-right text-pink-deep">{rupiah(r.j)}</dd>
                  <dt className="text-ink/60">Opex</dt><dd className="text-right">-{rupiah(r.e)}</dd>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] text-sm">

              <thead className="bg-cream text-[11px] tracking-wider uppercase">
                <tr className="text-right">
                  <th className="px-4 py-3 text-left">Batch</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Product cost</th>
                  <th className="px-4 py-3">PPN titipan</th>
                  <th className="px-4 py-3">Biaya jasa</th>
                  <th className="px-4 py-3">Opex</th>
                  <th className="px-4 py-3">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15 text-right tabular-nums">
                {perBatch.map((r) => (
                  <tr key={r.b.id} className={cn(batchId === r.b.id && "bg-yellow/30")}>
                    <td className="px-4 py-3 text-left font-semibold">#{r.b.number} {r.b.name}</td>
                    <td className="px-4 py-3">{r.orders}</td>
                    <td className="px-4 py-3 text-ink/60">{rupiah(r.cost)}</td>
                    <td className="px-4 py-3 text-ink/60">{rupiah(r.tax)}</td>
                    <td className="px-4 py-3 text-pink-deep">{rupiah(r.j)}</td>
                    <td className="px-4 py-3">-{rupiah(r.e)}</td>
                    <td className={cn("px-4 py-3 font-display font-bold", r.profit < 0 && "text-red-700")}>{rupiah(r.profit)}</td>
                  </tr>
                ))}
                {flexRows.filter((r) => r.orders + r.e > 0).map((r) => (
                  <tr key={r.type} className={cn(type === r.type && "bg-yellow/30")}>
                    <td className="px-4 py-3 text-left font-semibold">{r.label}</td>
                    <td className="px-4 py-3">{r.orders}</td>
                    <td className="px-4 py-3 text-ink/60">{rupiah(r.cost)}</td>
                    <td className="px-4 py-3 text-ink/60">{rupiah(r.tax)}</td>
                    <td className="px-4 py-3 text-pink-deep">{rupiah(r.j)}</td>
                    <td className="px-4 py-3">-{rupiah(r.e)}</td>
                    <td className={cn("px-4 py-3 font-display font-bold", r.profit < 0 && "text-red-700")}>{rupiah(r.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel p-5">
          <h2 className="font-display text-lg font-bold uppercase">Operational expenses</h2>
          <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[1fr_140px_auto]">
            <input className="input" placeholder="Bensin, packaging, parkir..." value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Keterangan pengeluaran" />
            <NumberInput currency required={false} showError={false} placeholder="0" value={amount} onValueChange={setAmount} aria-label="Nominal" />
            <button type="submit" className="btn-dark min-h-12 px-4" aria-label="Tambah pengeluaran"><Plus className="size-4" /></button>
          </form>
          {error && <p className="mt-2 text-xs font-medium text-red-700">{error}</p>}
          <p className="mt-2 text-xs text-ink/50">{batchId === "all" ? "Pilih batch di atas untuk mengaitkan pengeluaran ke batch tertentu." : "Pengeluaran baru dikaitkan ke batch terpilih."}</p>
          <ul className="mt-4 divide-y divide-ink/15">
            {scopedExpenses.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{e.label}</p>
                  <p className="text-xs text-ink/50">{e.batchId ? (expenseType(e) !== "batch" ? shoppingKeyLabel(e.batchId, batches) : `Batch #${batches.find((b) => b.id === e.batchId)?.number ?? "?"}`) : "Umum"}</p>
                </div>
                <span className="tabular-nums">{rupiah(e.amount)}</span>
                <button type="button" onClick={() => removeExpense(e.id)} aria-label={`Hapus ${e.label}`} className="grid size-11 place-items-center rounded-md text-ink/50 hover:bg-cream hover:text-ink"><Trash2 className="size-4" /></button>
              </li>
            ))}
            {scopedExpenses.length === 0 && <li className="py-4 text-sm text-ink/50">Belum ada pengeluaran.</li>}
          </ul>
        </section>
      </div>
    </>
  );
}
