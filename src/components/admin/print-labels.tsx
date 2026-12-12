"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { batchLabel } from "@/lib/availability";
import { dadakanDateFromKey, isDadakan, isPrioritas, scheduledDateOf, shoppingKeyLabel } from "@/lib/dadakan";
import { toLocalIso } from "@/lib/data/convert";
import { markPrinted } from "@/lib/data/shopping";
import { cn, formatDate, formatDateTime, ORDER_STATUS_ID, rupiah, shortDate } from "@/lib/format";
import { CHARGE_STATUS_LABEL, chargeTotals, outstandingCharges } from "@/lib/price-adjust";
import { combinedDateOf, combinedLabel } from "@/lib/shopping-hub";
import { adminOrderPath, chunk, FORMAT_STORAGE_KEY, isPrintFormat, labelGroups, notaLines, PRINT_FILTERS, PRINT_FORMATS, printableOrders, type PrintFilter, type PrintFormat } from "@/lib/print";
import { SHIPPING_NOTE } from "@/lib/config";
import { useStore } from "@/lib/store";
import type { Batch, Order, Product } from "@/lib/types";

const DEFAULT_FORMAT: PrintFormat = "thermal";
const formatListeners = new Set<() => void>();
let memoryFormat: PrintFormat | null = null;

function readFormat(): PrintFormat {
  if (memoryFormat) return memoryFormat;
  try {
    const value = window.localStorage.getItem(FORMAT_STORAGE_KEY);
    return isPrintFormat(value) ? value : DEFAULT_FORMAT;
  } catch {
    return DEFAULT_FORMAT;
  }
}

function writeFormat(format: PrintFormat) {
  try {
    window.localStorage.setItem(FORMAT_STORAGE_KEY, format);
    memoryFormat = null;
  } catch {
    memoryFormat = format;
  }
  formatListeners.forEach((l) => l());
}

function subscribeFormat(cb: () => void) {
  formatListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    formatListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

type Cell = { kind: "label" | "nota"; order: Order };

function sheetsFor(orders: Order[], format: PrintFormat, withNota: boolean) {
  const cells: Cell[] = orders.flatMap((order) => (withNota ? [{ kind: "label" as const, order }, { kind: "nota" as const, order }] : [{ kind: "label" as const, order }]));
  return chunk(cells, PRINT_FORMATS[format].perPage);
}

export function PrintSheets({
  orders,
  format,
  withNota,
  batches,
  products,
  qr,
}: {
  orders: Order[];
  format: PrintFormat;
  withNota: boolean;
  batches: Batch[];
  products: Product[];
  qr: Record<string, string>;
}) {
  const spec = PRINT_FORMATS[format];
  const sheets = sheetsFor(orders, format, withNota);
  return (
    <div className="print-area mt-6 flex flex-col items-center gap-6 overflow-x-auto pb-6 print:mt-0 print:block print:gap-0 print:overflow-visible print:p-0">
      <style>{`@page { size: ${spec.page}; margin: 0; }`}</style>
      {sheets.map((sheet, i) => (
        <div
          key={i}
          className={cn("print-sheet shrink-0 bg-white text-black shadow-hard print:shadow-none", format === "a4" && "grid grid-cols-2 grid-rows-2")}
          style={format === "a4" ? { width: "210mm", height: "297mm" } : { width: `${spec.width}mm`, height: `${spec.height}mm` }}
        >
          {sheet.map((cell) => (
            <div
              key={`${cell.kind}-${cell.order.id}`}
              className={cn("overflow-hidden", format === "a4" && "border border-dashed border-black/30 print:border-black/20")}
              style={{ width: `${spec.width}mm`, height: `${spec.height}mm` }}
            >
              {cell.kind === "label" ? <Label order={cell.order} batch={batches.find((b) => b.id === cell.order.batchId)} products={products} qr={qr[cell.order.id]} /> : <Nota order={cell.order} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PrintLabels() {
  const params = useSearchParams();
  const batchId = params.get("batch");
  const orderId = params.get("order");
  const { orders, batches, products, notify } = useStore();
  const format = useSyncExternalStore(subscribeFormat, readFormat, () => DEFAULT_FORMAT);
  const [filter, setFilter] = useState<PrintFilter>("all");
  const [withNota, setWithNota] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<Record<string, string>>({});

  const list = useMemo(() => printableOrders(orders, { batchId, orderId, filter, batches }), [orders, batchId, orderId, filter, batches]);
  const ids = list.map((o) => o.id).join(",");
  const sheets = sheetsFor(list, format, withNota);
  const batch = batches.find((b) => b.id === (batchId ?? list[0]?.batchId));
  const combined = batchId ? combinedDateOf(batchId) : null;
  const dadakanTitle = combined ? combinedLabel(combined) : batchId && dadakanDateFromKey(batchId) ? shoppingKeyLabel(batchId, batches) : null;
  const qrReady = list.every((o) => qr[o.id]);

  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    const origin = window.location.origin;
    Promise.all(ids.split(",").map(async (id) => [id, await QRCode.toDataURL(`${origin}${adminOrderPath(id)}`, { margin: 0, width: 240, errorCorrectionLevel: "M" })] as const))
      .then((entries) => {
        if (!cancelled) setQr((q) => ({ ...q, ...Object.fromEntries(entries) }));
      })
      .catch(() => notify("Gagal bikin QR code"));
    return () => {
      cancelled = true;
    };
  }, [ids, notify]);

  const print = async () => {
    setBusy(true);
    try {
      for (const part of chunk(list.map((o) => o.id), 300)) await markPrinted(part);
    } catch (err) {
      notify(errorMessage(err, "Gagal menandai sudah dicetak"));
    } finally {
      setBusy(false);
    }
    window.print();
  };

  return (
    <div>
      <div className="no-print mx-auto max-w-3xl">
        <Link href={orderId ? adminOrderPath(orderId) : "/admin/batches"} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink/70">
          <ArrowLeft className="size-4" /> {orderId ? "Detail order" : "Batches"}
        </Link>
        <p className="kicker text-pink-deep">Print</p>
        <h1 className="display text-3xl sm:text-4xl">Label & nota packing</h1>
        <p className="mt-1 text-sm text-ink/70">{orderId ? `Order ${orderId}` : batch ? batchLabel(batch) : dadakanTitle ?? "Pilih batch dari halaman Batches"}</p>

        <div className="panel mt-5 space-y-4 p-4">
          <div>
            <p className="label">Format</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(PRINT_FORMATS) as PrintFormat[]).map((f) => (
                <button key={f} type="button" onClick={() => writeFormat(f)} aria-pressed={format === f} className={cn("min-h-12 rounded-lg border-2 border-ink px-3 text-sm font-bold", format === f ? "bg-pink" : "bg-paper")}>
                  {PRINT_FORMATS[f].label}
                </button>
              ))}
            </div>
          </div>
          {!orderId && (
            <div>
              <p className="label">Order</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(PRINT_FILTERS) as PrintFilter[]).map((f) => (
                  <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={cn("min-h-12 rounded-lg border-2 border-ink px-3 text-sm font-bold", filter === f ? "bg-yellow" : "bg-paper")}>
                    {PRINT_FILTERS[f]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="flex min-h-12 items-center gap-3 rounded-lg border-2 border-ink bg-paper px-3 text-sm font-semibold">
            <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={withNota} onChange={(e) => setWithNota(e.target.checked)} /> Sertakan nota (rincian harga)
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold">
              {list.length} order · {sheets.length} halaman
            </p>
            <button type="button" className="btn-dark min-h-12" onClick={print} disabled={!list.length || !qrReady || busy}>
              {busy || (!qrReady && list.length) ? <Loader2 className="size-5 animate-spin" /> : <Printer className="size-5" />} Cetak
            </button>
          </div>
          <p className="text-xs text-ink/60">Di dialog print, pilih ukuran kertas yang sama, margin &quot;None&quot;, dan scale 100%. Pilih &quot;Save as PDF&quot; kalau mau simpan sebagai PDF.</p>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="no-print mx-auto mt-6 max-w-3xl">
          <EmptyState title="Gak ada order buat dicetak" body={filter === "unprinted" ? "Semua order udah pernah dicetak." : "Belum ada order yang cocok sama filter ini."} />
        </div>
      ) : (
        <PrintSheets orders={list} format={format} withNota={withNota} batches={batches} products={products} qr={qr} />
      )}
    </div>
  );
}

function Label({ order, batch, products, qr }: { order: Order; batch?: Batch; products: Product[]; qr?: string }) {
  const groups = labelGroups(order, products);
  const lines = groups.reduce((s, g) => s + g.items.length + 1 + (g.note ? 2 : 0), 0);
  const dense = lines > 14;
  return (
    <div className={cn("flex h-full flex-col p-[5mm] leading-tight", dense ? "text-[7.5pt]" : "text-[9pt]")}>
      <div className="flex items-start justify-between gap-[3mm] border-b-2 border-black pb-[2mm]">
        <div className="min-w-0">
          <p className="text-[7pt] font-bold tracking-wider uppercase">Shop and Bite{isDadakan(order) ? ` · Dadakan ${shortDate(scheduledDateOf(order))}` : isPrioritas(order) ? " · PRIORITAS" : batch ? ` · Batch #${batch.number}` : ""}</p>
          {isPrioritas(order) && order.deliverBy && (
            <p className="my-[1mm] inline-block border-2 border-black px-[2mm] py-[0.5mm] font-display text-[18pt] leading-none font-black">
              ≤ {order.deliverBy.slice(11, 16)} <span className="text-[9pt]">{formatDate(order.deliverBy)}</span>
            </p>
          )}
          <p className="font-display text-[20pt] leading-none font-bold break-all">{order.id}</p>
          <p className="mt-[1.5mm] text-[11pt] font-bold">{order.customerName}</p>
          <p className="text-[9pt]">+{order.whatsapp}</p>
        </div>
        {qr ? <Image src={qr} alt={`QR ${order.id}`} width={240} height={240} unoptimized className="size-[22mm] shrink-0" /> : <div className="size-[22mm] shrink-0 border border-black/30" />}
      </div>
      <div className="border-b border-black py-[2mm]">
        {order.delivery === "courier" ? (
          <>
            <p className="text-[8pt] font-bold uppercase">Diantar kurir</p>
            <p>{[order.addressLabel, order.address, order.city].filter(Boolean).join(", ") || "-"}</p>
          </>
        ) : (
          <p className="text-[10pt] font-bold uppercase">Ambil sendiri</p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden py-[2mm]">
        {groups.map((g) => (
          <div key={g.restaurant} className="mb-[1.5mm]">
            <p className="font-bold uppercase">{g.restaurant}</p>
            <ul>
              {g.items.map((i, idx) => (
                <li key={idx} className="flex gap-[2mm]">
                  <span className="w-[9mm] shrink-0 text-right font-bold">{i.qty}×</span>
                  <span className="min-w-0 flex-1">
                    {i.name} <span className="opacity-70">({i.unit})</span>
                    {i.modifiers && <span className="block text-[7pt]">{i.modifiers}</span>}
                    {i.ordered !== undefined && i.ordered !== i.qty && <span className="block text-[7pt] italic">dapat {i.qty} dari {i.ordered}</span>}
                    {i.replacedFrom && <span className="block text-[7pt] italic">ganti dari {i.replacedFrom}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {g.note && (
              <p data-testid="label-restaurant-note" className="mt-[0.5mm] border-2 border-black px-[1.5mm] py-[0.5mm] font-bold break-words whitespace-pre-line">
                Catatan: {g.note}
              </p>
            )}
          </div>
        ))}
      </div>
      {order.notes && (
        <p className="border-t border-black py-[1.5mm]">
          <span className="font-bold">Catatan: </span>
          {order.notes}
        </p>
      )}
      <div className="flex items-center justify-between gap-[2mm] border-t-2 border-black pt-[2mm] text-[8pt]">
        <span className="flex items-center gap-[2mm] font-bold">
          <span className="inline-block size-[4.5mm] border-2 border-black" /> Sudah dicek
        </span>
        {outstandingCharges(order).length > 0 && <span className="border-2 border-black px-[1mm] font-bold">KURANG BAYAR {rupiah(chargeTotals(order).outstanding)}</span>}
        <span className="opacity-70">{ORDER_STATUS_ID[order.status]}</span>
      </div>
    </div>
  );
}

function Nota({ order }: { order: Order }) {
  const n = notaLines(order);
  return (
    <div className="flex h-full flex-col p-[5mm] text-[8pt] leading-tight">
      <div className="border-b-2 border-black pb-[2mm]">
        <p className="text-[7pt] font-bold tracking-wider uppercase">Nota · Shop and Bite</p>
        <p className="font-display text-[14pt] leading-none font-bold">{order.id}</p>
        <p className="mt-[1mm]">
          {order.customerName} · {formatDateTime(order.createdAt)}
        </p>
      </div>
      <table className="mt-[2mm] w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left text-[7pt] uppercase">
            <th className="py-[1mm] font-bold">Item</th>
            <th className="py-[1mm] text-right font-bold">Harga</th>
            <th className="py-[1mm] text-right font-bold">Biaya jasa</th>
            <th className="py-[1mm] text-right font-bold">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {n.items.map((i) => (
            <tr key={i.productId} className={cn("align-top", i.refunded && "line-through opacity-60")}>
              <td className="py-[0.6mm] pr-[1mm]">
                {i.name} ×{i.qty}
              </td>
              <td className="py-[0.6mm] text-right tabular-nums">{rupiah(i.price)}</td>
              <td className="py-[0.6mm] text-right tabular-nums">{rupiah(i.fee)}</td>
              <td className="py-[0.6mm] text-right tabular-nums">{rupiah((i.price + i.fee) * i.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {n.restaurantNotes.length > 0 && (
        <div data-testid="nota-restaurant-notes" className="mt-[2mm] space-y-[0.6mm] border-t border-black pt-[1.5mm]">
          {n.restaurantNotes.map((r) => (
            <p key={r.restaurantId} className="break-words whitespace-pre-line">
              <span className="font-bold">Catatan {r.restaurant}: </span>
              {r.note}
            </p>
          ))}
        </div>
      )}
      <div className="mt-auto space-y-[0.8mm] border-t-2 border-black pt-[2mm]">
        <Row label="Harga produk" value={rupiah(n.subtotal)} />
        {n.taxes.map((t) => (
          <Row key={t.restaurantId} label={t.label} value={rupiah(t.amount)} />
        ))}
        <Row label="Biaya jasa" value={rupiah(n.jastip)} />

        {n.voucher && <Row label={`Voucher ${n.voucher.code}`} value={`-${rupiah(n.voucher.discount)}`} />}
        {n.legacyDelivery > 0 && <Row label="Ongkir (order lama)" value={rupiah(n.legacyDelivery)} />}
        <Row label={n.charges.length || n.priceDiff ? "Total awal dibayar" : "Total dibayar"} value={rupiah(n.total)} strong />
        {n.priceDiff !== 0 && <Row label="Selisih ganti varian" value={`${n.priceDiff > 0 ? "+" : "-"}${rupiah(Math.abs(n.priceDiff))}`} />}
        {n.charges.map((c) => (
          <Row key={c.id} label={`Tagihan tambahan (${CHARGE_STATUS_LABEL[c.status].toLowerCase()})`} value={c.status === "waived" ? `(${rupiah(c.amount)})` : `+${rupiah(c.amount)}`} />
        ))}
        {n.refunds.map((r) => (
          <Row key={r.productId} label={`Refund ${r.name}`} value={`-${rupiah(r.amount)}`} />
        ))}
        {(n.refundTotal > 0 || n.extraPaid > 0) && <Row label="Total akhir" value={rupiah(n.net)} strong />}
        {n.extraOutstanding > 0 && <Row label="Kurang bayar" value={rupiah(n.extraOutstanding)} strong />}
        <p className="pt-[1.5mm] text-[7.5pt] font-bold">{SHIPPING_NOTE}</p>
        <p className="text-[6.5pt] opacity-60">Dicetak {formatDateTime(toLocalIso(new Date()))} WIB</p>
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <p className={cn("flex justify-between gap-[2mm]", strong && "text-[10pt] font-bold")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </p>
  );
}
