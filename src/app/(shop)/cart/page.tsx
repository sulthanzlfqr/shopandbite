"use client";

import { flexibleOrdering } from "@/lib/payment-settings";
import { RestaurantNoteField } from "@/components/shop/restaurant-note-field";
import Link from "next/link";
import { useState } from "react";
import { ModifierModal } from "@/components/shop/modifier-modal";
import { needsModifiers, selectionExtra, selectionLabel } from "@/lib/modifiers";
import { AlertTriangle, ArrowRight, Info, Trash2 } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { RestaurantLogo } from "@/components/shop/restaurant-bits";
import { EmptyState, QtyStepper, SummaryRow } from "@/components/ui";
import { PageSkeleton } from "@/components/motion";
import { orderOptionLabel } from "@/lib/availability";
import { productOrderOption } from "@/lib/batch-availability";
import { cartIssues } from "@/lib/cart-check";
import { boxEligible, formatFee } from "@/lib/fees";
import { groupHint, groupRateText } from "@/lib/pricing";
import { ratePercent } from "@/lib/tax";
import { SHIPPING_NOTE } from "@/lib/config";
import { rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";

export default function CartPage() {
  const { cartLines, cartTotals, cartCount, setQty, removeFromCart, batches, hydrated, boxRestaurantIds, setUseBox, paymentSettings, setCartModifiers } = useStore();
  const [picking, setPicking] = useState<string | null>(null);
  const pickingLine = cartLines.find((l) => l.productId === picking);
  const missingModifiers = cartLines.filter((l) => needsModifiers(l.product.modifiers, l.modifiers));
  const acceptDadakan = flexibleOrdering(paymentSettings);
  const { unavailable, rules } = cartIssues(cartLines, batches, boxRestaurantIds, acceptDadakan);
  const blocked = unavailable.length > 0 || rules.length > 0 || missingModifiers.length > 0;
  const grand = cartTotals.total;
  const feeOf = (productId: string) => cartTotals.fees[productId]?.amount ?? 0;

  const groups = Array.from(
    cartLines.reduce((map, l) => {
      const key = l.product.restaurantId;
      map.set(key, [...(map.get(key) ?? []), l]);
      return map;
    }, new Map<string, typeof cartLines>()),
  ).map(([id, lines]) => {
    const tax = cartTotals.taxes.find((t) => t.restaurantId === id && !t.pricesIncludeTax && t.taxAmount > 0) ?? null;
    return {
      id,
      restaurant: lines[0].restaurant,
      lines,
      tax,
      feeGroups: cartTotals.groups.filter((x) => x.restaurantId === id),
      subtotal: lines.reduce((s, l) => s + (l.product.price + selectionExtra(l.product.modifiers, l.modifiers) + feeOf(l.productId)) * l.qty, 0) + (tax?.taxAmount ?? 0),
    };
  });

  if (!hydrated) return <PageSkeleton />;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 pb-44 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Keranjang</p>
      <h1 className="display mt-3 text-6xl sm:text-7xl">
        Keranjang <span className="text-pink-deep">({cartCount})</span>
      </h1>

      {cartLines.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            title="Masih kosong nih"
            body="Belum ada jajanan di keranjang. Yuk cari tempat favoritmu dulu."
            action={<Link href="/restaurants" className="btn-primary mt-2">Jelajahi resto</Link>}
          />
        </div>
      ) : (
        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-5">
            <div className="flex gap-3 rounded-lg border-2 border-ink bg-paper p-4 text-sm">
              <Info className="size-5 shrink-0 text-pink-deep" />
              <p>
                Satu pesanan bisa berisi menu dari beberapa resto. Di checkout kamu pilih mau ikut batch yang lagi buka atau order dadakan di tanggal yang kamu mau.
              </p>
            </div>
            {groups.map((g) => (
              <section key={g.id} className="overflow-hidden rounded-xl border-2 border-ink bg-paper">
                <header className="flex items-center justify-between gap-3 border-b-2 border-ink bg-pink-soft px-4 py-3">
                  <Link href={g.restaurant ? `/restaurants/${g.restaurant.slug}` : "/restaurants"} className="flex min-w-0 items-center gap-3">
                    {g.restaurant && <RestaurantLogo restaurant={g.restaurant} className="size-9 text-xs" />}
                    <span className="truncate font-display text-lg font-bold uppercase">{g.restaurant?.name ?? "Resto"}</span>
                  </Link>
                  <span className="shrink-0 text-xs font-semibold text-ink/70">{g.lines.reduce((s, l) => s + l.qty, 0)} item</span>
                </header>
                {boxEligible(g.restaurant) && (
                  <label className="flex min-h-11 items-center gap-3 border-b-2 border-ink/15 px-4 py-2 text-sm font-semibold">
                    <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={boxRestaurantIds.includes(g.id)} onChange={(e) => setUseBox(g.id, e.target.checked)} />
                    Pakai box
                    <span className="text-xs font-normal text-ink/60">isi {g.restaurant?.feeRule.boxMultiple} pcs, total harus kelipatan {g.restaurant?.feeRule.boxMultiple}</span>
                  </label>
                )}
                {rules.filter((r) => r.restaurantId === g.id).map((r) => (
                  <p key={r.kind} className="flex items-center gap-2 border-b-2 border-ink/15 bg-yellow px-4 py-2 text-sm font-semibold">
                    <AlertTriangle className="size-4 shrink-0" /> {r.message}
                  </p>
                ))}
                <ul className="divide-y-2 divide-ink/15">
                  {g.lines.map((l) => {
                    const bad = unavailable.includes(l);
                    return (
                      <li key={l.productId} className="flex gap-4 p-4">
                        <FoodImage src={l.product.image} alt={l.product.name} label="" tone={g.restaurant?.tone} className="size-20 shrink-0 rounded-lg border-2 border-ink sm:size-24" />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-display text-base leading-tight font-bold sm:text-lg">{l.product.name}</p>
                              <p className="mt-0.5 text-xs text-ink/60">{orderOptionLabel(productOrderOption(l.product, l.restaurant, batches, acceptDadakan))}</p>
                              {(l.product.modifiers?.length ?? 0) > 0 && (
                                <button type="button" onClick={() => setPicking(l.productId)} className={`mt-1 block min-h-9 text-left text-xs font-semibold underline underline-offset-4 ${missingModifiers.includes(l) ? "text-red-700" : ""}`}>
                                  {selectionLabel(l.product.modifiers, l.modifiers) ? `${selectionLabel(l.product.modifiers, l.modifiers)} · ubah` : "Pilih varian dulu"}
                                </button>
                              )}
                            </div>
                            <button type="button" onClick={() => removeFromCart(l.productId)} aria-label={`Hapus ${l.product.name}`} className="grid size-11 shrink-0 place-items-center rounded-md border-2 border-transparent text-ink/60 transition hover:border-ink hover:bg-cream hover:text-ink">
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                          {bad && (
                            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                              <AlertTriangle className="size-3.5" /> Udah gak bisa dipesan
                            </p>
                          )}
                          <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-3">
                            <QtyStepper value={l.qty} onChange={(v) => setQty(l.productId, v)} size="sm" />
                            <div className="text-right text-xs text-ink/60">
                              <p>{rupiah(l.product.price + selectionExtra(l.product.modifiers, l.modifiers))} + Biaya jasa {formatFee(feeOf(l.productId), cartTotals.fees[l.productId]?.unit ?? l.product.feeUnit)}</p>
                              <p className="font-display text-base font-bold text-ink tabular-nums">{rupiah((l.product.price + selectionExtra(l.product.modifiers, l.modifiers) + feeOf(l.productId)) * l.qty)}</p>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {g.feeGroups.map((fg) => (
                  <div key={fg.groupId} data-testid="fee-group-hint" className="border-t-2 border-ink/15 px-4 py-2 text-xs">
                    <p className="font-semibold">{groupRateText(fg)}</p>
                    {groupHint(fg) && <p className="mt-0.5 font-semibold text-pink-deep">{groupHint(fg)}</p>}
                  </div>
                ))}
                {g.tax && (
                  <div data-testid="tax-row" className="flex items-center justify-between gap-3 border-t-2 border-ink/15 px-4 py-2 text-sm">
                    <span className="min-w-0">PPN {ratePercent(g.tax.taxRate)} ({g.restaurant?.name})</span>
                    <span className="shrink-0 tabular-nums">{rupiah(g.tax.taxAmount)}</span>
                  </div>
                )}
                <RestaurantNoteField restaurantId={g.id} restaurantName={g.restaurant?.name ?? "resto"} className="border-t-2 border-ink/15 px-4 pt-3 pb-1" />
                <div className="flex items-center justify-between border-t-2 border-dashed border-ink px-4 py-3 text-sm">
                  <span>Subtotal {g.restaurant?.name}</span>
                  <strong className="font-display text-base tabular-nums">{rupiah(g.subtotal)}</strong>
                </div>
              </section>
            ))}
            <Link href="/restaurants" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
              + Tambah dari resto lain
            </Link>
          </div>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
              <p className="font-display text-xl font-bold uppercase">Ringkasan</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {groups.map((g) => (
                  <li key={g.id} className="flex justify-between gap-3"><span className="truncate">{g.restaurant?.name}</span><span className="tabular-nums">{rupiah(g.subtotal)}</span></li>
                ))}
              </ul>
              <div className="my-4 border-t-2 border-dashed border-ink" />
              <div className="space-y-2.5">
                <SummaryRow label="Subtotal produk" value={rupiah(cartTotals.subtotal)} />
                {cartTotals.tax > 0 && <SummaryRow label="PPN" value={rupiah(cartTotals.tax)} />}
                <SummaryRow label="Total biaya jasa" value={rupiah(cartTotals.jastip)} />
              </div>

              <div className="my-4 border-t-2 border-dashed border-ink" />
              <SummaryRow label="Total" value={rupiah(grand)} strong />
              <p className="mt-2 text-xs text-ink/60">{SHIPPING_NOTE}</p>
              <Link
                href={blocked ? "#" : "/checkout"}
                aria-disabled={blocked}
                onClick={(e) => blocked && e.preventDefault()}
                className={`btn-primary mt-5 hidden w-full md:flex ${blocked ? "pointer-events-none opacity-40" : ""}`}
              >
                Lanjut checkout <ArrowRight className="size-4" />
              </Link>
            </div>
          </aside>
        </div>
      )}

      {cartLines.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t-2 border-ink bg-cream px-4 py-3 md:hidden">
          <div className="flex-1">
            <p className="text-[11px] font-bold text-ink/60 uppercase">Total</p>
            <p className="font-display text-lg leading-tight font-bold tabular-nums">{rupiah(grand)}</p>
          </div>
          <Link href={blocked ? "#" : "/checkout"} onClick={(e) => blocked && e.preventDefault()} className={`btn-primary min-h-12 ${blocked ? "pointer-events-none opacity-40" : ""}`}>
            Checkout <ArrowRight className="size-4" />
          </Link>
        </div>
      )}
      {pickingLine && (
        <ModifierModal
          product={pickingLine.product}
          initial={pickingLine.modifiers}
          confirmLabel="Simpan"
          onClose={() => setPicking(null)}
          onConfirm={(sel) => {
            setCartModifiers(pickingLine.productId, sel);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}
