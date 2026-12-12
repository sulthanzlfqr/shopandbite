"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Clock, Info, MapPin, Search, ShoppingBag, Tag } from "lucide-react";
import { InstagramIcon } from "@/components/brand";
import { instagramUrl } from "@/lib/config";
import { feeRuleSummary } from "@/lib/fees";
import { chargesTax, ratePercent, restaurantTax } from "@/lib/tax";
import { MenuItemCard, RestaurantCover, RestaurantLogo } from "@/components/shop/restaurant-bits";
import { EmptyState } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { cn, formatDay, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useNowIso } from "@/lib/use-mounted";
import { BatchDeadlineText, BatchStateText, useBatchState } from "@/components/shop/batch-deadline";
import { dayKeyOf, hoursRows, parseOpeningHours, summarizeHours } from "@/lib/opening-hours";

export function RestaurantDetail({ slug }: { slug: string }) {
  const { restaurants, products, cartLines, cartTotals, hydrated, paymentSettings } = useStore();
  const nowIso = useNowIso();
  const batchInfo = useBatchState();
  const restaurant = restaurants.find((r) => r.slug === slug);
  const [tab, setTab] = useState("Semua");
  const [q, setQ] = useState("");

  const menu = useMemo(() => (restaurant ? products.filter((p) => p.restaurantId === restaurant.id) : []), [products, restaurant]);

  if (!restaurant) {
    if (!hydrated) return <div className="h-[70vh]" />;
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Resto tidak ditemukan" body="Mungkin udah gak ada di daftar kami." action={<Link href="/restaurants" className="btn-primary mt-2">Jelajahi resto</Link>} />
      </div>
    );
  }

  const active = batchInfo.kind === "open" ? batchInfo.batch : undefined;
  const cats = ["Semua", ...restaurant.menuCategories.filter((c) => menu.some((p) => p.category === c)), ...Array.from(new Set(menu.map((p) => p.category))).filter((c) => !restaurant.menuCategories.includes(c))];
  const query = q.trim().toLowerCase();
  const visible = menu.filter((p) => (tab === "Semua" || p.category === tab) && (!query || `${p.name} ${p.description}`.toLowerCase().includes(query)));
  const grouped = tab === "Semua" && !query ? cats.slice(1).map((c) => ({ c, items: visible.filter((p) => p.category === c) })) : [{ c: tab === "Semua" ? "Hasil pencarian" : tab, items: visible }];
  const here = cartLines.filter((l) => l.product.restaurantId === restaurant.id);
  const hereCount = here.reduce((s, l) => s + l.qty, 0);
  const allCount = cartLines.reduce((s, l) => s + l.qty, 0);
  const allTotal = cartTotals.total;
  const hasDemo = menu.some((p) => p.isDemo);
  const feeSummary = feeRuleSummary(restaurant, { hasDrinks: menu.some((p) => p.isDrink && !p.feeGroupId && !p.feeOverride), drinkFee: paymentSettings.pricing.drinkFee });
  const openingHours = parseOpeningHours(restaurant.openingHours);
  const today = nowIso ? dayKeyOf(nowIso.slice(0, 10)) : null;

  return (
    <div className="pb-40 md:pb-0">
      <div className="relative border-b-2 border-ink">
        <RestaurantCover restaurant={restaurant} priority bare className="h-56 w-full sm:h-72 lg:h-80" />
        <div className="absolute top-4 left-4 sm:left-6 lg:left-8">
          <Link href="/restaurants" className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-ink bg-cream px-3 text-sm font-semibold shadow-hard-sm">
            <ArrowLeft className="size-4" /> Semua resto
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="relative -mt-10 rounded-2xl border-2 border-ink bg-paper p-5 shadow-hard sm:-mt-14 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <RestaurantLogo restaurant={restaurant} className="size-16 text-xl sm:size-20 sm:text-2xl" />
              <div className="min-w-0">
                <h1 className="display text-4xl sm:text-5xl">{restaurant.name}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-full bg-pink-soft px-2.5 py-0.5 font-semibold">{restaurant.category}</span>
                  <span className="inline-flex items-center gap-1 text-ink/70"><MapPin className="size-3.5" /> {restaurant.location}</span>
                  <span className={cn("rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-bold", restaurant.isAvailable ? "bg-green" : "bg-cream text-ink/60")}>
                    {restaurant.isAvailable ? "Bisa dipesan" : "Lagi tutup"}
                  </span>
                </p>
                <p className="mt-3 max-w-2xl text-ink/75">{restaurant.description}</p>
                {(restaurant.address || restaurant.hours || openingHours) && (
                  <ul className="mt-3 space-y-1 text-sm text-ink/70">
                    {restaurant.address && <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {restaurant.address}</li>}
                    {openingHours ? (
                      <li>
                        <details className="group">
                          <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 py-1">
                            <Clock className="mt-0.5 size-4 shrink-0 text-pink-deep" />
                            <span><span className="font-semibold text-ink">Jam buka</span> · {summarizeHours(openingHours)} <span className="text-xs underline underline-offset-2 group-open:hidden">lihat</span></span>
                          </summary>
                          <dl className="mt-1 ml-6 grid max-w-xs grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
                            {hoursRows(openingHours).map((row) => (
                              <div key={row.key} className={cn("contents", today === row.key && "font-bold text-ink")}>
                                <dt>{row.label}</dt>
                                <dd className="tabular-nums">{row.text}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      </li>
                    ) : (
                      restaurant.hours && <li className="flex items-start gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-pink-deep" /> Jam toko: {restaurant.hours}</li>
                    )}
                  </ul>
                )}
              </div>
            </div>
            <div className="shrink-0 rounded-xl border-2 border-ink bg-yellow-soft p-4 text-ink lg:w-72">
              <p className="kicker text-[10px] text-pink-deep">Info batch</p>
              {active ? (
                <>
                  <p className="mt-1 font-display text-lg font-bold">{batchLabel(active)}</p>
                  <p className="mt-2 flex items-center gap-2 text-sm text-ink/80"><CalendarDays className="size-4 text-pink-deep" /> Belanja {formatDay(active.shoppingDate)}</p>
                  <p className="mt-1 text-xs text-ink/60"><BatchDeadlineText batch={active} strongClassName="font-normal" /></p>
                </>
              ) : (
                <p className="mt-1 text-sm text-ink/75"><BatchStateText /></p>
              )}
            </div>
          </div>
          {restaurant.instagram && (
            <div className="mt-5 flex flex-col gap-3 rounded-lg border-2 border-ink bg-paper px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-sm font-semibold">
                <InstagramIcon className="mt-0.5 size-4 shrink-0 text-pink-deep" /> Foto produk lengkap cek langsung di Instagram @{restaurant.instagram} ya
              </p>
              <a href={instagramUrl(restaurant.instagram)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11 shrink-0">
                Buka Instagram <ArrowUpRight className="size-4" />
              </a>
            </div>
          )}
          {feeSummary && (
            <p className="mt-5 flex items-start gap-2 rounded-lg border-2 border-ink bg-pink-soft px-3 py-2 text-sm font-semibold">
              <Tag className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {feeSummary}
            </p>
          )}
          {chargesTax(restaurant) && (
            <p data-testid="tax-note" className="mt-3 flex items-start gap-2 rounded-lg border-2 border-ink bg-paper px-3 py-2 text-sm font-semibold">
              <Info className="mt-0.5 size-4 shrink-0 text-pink-deep" /> Harga menu belum termasuk PPN {ratePercent(restaurantTax(restaurant).rate)}. PPN dihitung dari harga produk, bukan dari biaya jasa.
            </p>
          )}

          {restaurant.notes && (
            <p className="mt-5 flex items-start gap-2 rounded-lg border-2 border-ink bg-yellow/40 px-3 py-2 text-sm">
              <Info className="mt-0.5 size-4 shrink-0" /> {restaurant.notes}
            </p>
          )}
          {hasDemo && (
            <p className="mt-5 flex items-start gap-2 rounded-lg border-2 border-dashed border-ink/40 bg-cream px-3 py-2 text-xs text-ink/70">
              <Info className="mt-0.5 size-3.5 shrink-0" /> Menu dan harga di halaman ini masih contoh buat prototype, belum menu resmi dari {restaurant.name}.
            </p>
          )}
        </div>

        <div className="sticky top-16 z-20 -mx-4 mt-8 border-y-2 border-ink bg-cream/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border-2 sm:px-3 lg:top-24">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative md:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink/50" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cari menu di ${restaurant.name}`} aria-label="Cari menu" className="input min-h-11 pl-10 text-sm" />
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {cats.map((c) => (
                <button key={c} type="button" onClick={() => setTab(c)} aria-pressed={tab === c} className={cn("min-h-10 shrink-0 rounded-full border-2 border-ink px-3.5 text-sm font-bold whitespace-nowrap", tab === c ? "bg-pink-strong text-ink" : "bg-paper hover:bg-pink-soft")}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-10 py-8 lg:grid-cols-[1fr_320px]">
          <div>
            {visible.length === 0 ? (
              <EmptyState title="Menu gak ketemu" body="Coba kata kunci lain atau pilih kategori lain." />
            ) : (
              grouped.filter((g) => g.items.length).map((g) => (
                <section key={g.c} className="mb-8">
                  <h2 className="flex items-center gap-3 font-display text-2xl font-bold">
                    {g.c} <span className="rounded-full bg-yellow-soft px-2 text-xs text-ink">{g.items.length}</span>
                  </h2>
                  <div className="mt-2 divide-y-2 divide-dashed divide-ink/20 border-t-2 border-ink">
                    {g.items.map((p) => (
                      <MenuItemCard key={p.id} product={p} restaurant={restaurant} />
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
          <aside className="hidden lg:block">
            <div className="sticky top-48 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
              <p className="font-display text-lg font-bold">Keranjangmu</p>
              {allCount === 0 ? (
                <p className="mt-2 text-sm text-ink/60">Belum ada menu. Tambahin dulu yuk.</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-ink/70">{hereCount} item dari {restaurant.name}{allCount > hereCount && ` · ${allCount - hereCount} dari resto lain`}</p>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {here.map((l) => (
                      <li key={l.productId} className="flex justify-between gap-2"><span className="truncate">{l.qty}× {l.product.name}</span><span className="tabular-nums">{rupiah((l.product.price + (cartTotals.fees[l.productId]?.amount ?? l.product.jastipFee)) * l.qty)}</span></li>
                    ))}
                  </ul>
                  <Link href="/cart" className="btn-primary mt-4 w-full">Lihat keranjang · {rupiah(allTotal)}</Link>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>

      {allCount > 0 && (
        <div data-mobile-action-bar className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 px-3 pb-3 md:bottom-4 lg:hidden">
          <Link href="/cart" className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl border-2 border-ink bg-pink-strong px-4 py-3 text-ink shadow-hard">
            <span className="flex items-center gap-2 font-display font-bold">
              <ShoppingBag className="size-5" /> {allCount} item
            </span>
            <span className="flex items-center gap-1.5 font-display font-bold tabular-nums">
              {rupiah(allTotal)} <ArrowRight className="size-4" />
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
