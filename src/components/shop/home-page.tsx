"use client";

import { flexibleOrdering } from "@/lib/payment-settings";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Clock,
  CreditCard,
  Search,
  ShoppingBag,
  Store,
  Truck,
  ClipboardCheck,
  Upload,
} from "lucide-react";
import { UrgentOrderNote } from "@/components/shop/urgent-order-note";
import { HomeReviews } from "@/components/shop/home-reviews";
import { HomeJasaAntri } from "@/components/shop/home-jasa-antri";
import { InstagramIcon, StampBadge } from "@/components/brand";
import { MenuItemCard, RestaurantCard, RestaurantCover, RestaurantLogo } from "@/components/shop/restaurant-bits";
import { BatchStatusBadge, SectionHeading, Sticker } from "@/components/ui";
import { categoryCountLabel, categoryHref, categoryStats, FOOD_CATEGORIES } from "@/lib/food-categories";
import { batchLabel, getAvailability, isPurchasable, openBatches } from "@/lib/availability";
import { CONTACT, instagramUrl } from "@/lib/config";
import { cn, formatDay, shortDate } from "@/lib/format";
import { useStore } from "@/lib/store";
import { BATCH_STILL_OPEN, productAvailableInBatch } from "@/lib/batch-availability";
import { BatchDeadlineText, useBatchDeadlinePassed } from "@/components/shop/batch-deadline";
import type { Batch, Review, ReviewStats } from "@/lib/types";

const steps = [
  { icon: Store, title: "Pilih resto", body: "Jelajahi tempat jajan favorit di Bandung." },
  { icon: ShoppingBag, title: "Pilih menu", body: "Masukin menu ke keranjang. Harga produk dan biaya jasa ditulis terpisah." },
  { icon: ClipboardCheck, title: "Checkout", body: "Pilih ikut batch yang lagi buka, order dadakan di tanggal yang kamu mau, atau order prioritas kalau mau diantar di jam tertentu. Baca ketentuan, terus pilih alamat atau ambil sendiri." },
  { icon: CreditCard, title: "Bayar", body: "Transfer bank atau QRIS. Order dadakan dan prioritas baru dibayar setelah dikonfirmasi admin. Ongkir gak termasuk ya." },
  { icon: Upload, title: "Upload bukti", body: "Upload bukti bayar di halaman pesanan. WhatsApp buat konfirmasi atau kalau ada kendala." },
  { icon: Truck, title: "Terima pesanan", body: "Kami belanja di hari belanja batch, tanggal dadakan, atau sebelum jam antar prioritas yang dikonfirmasi, packing rapi, terus kirim ke kamu. Kalau ada item habis dan diganti varian beda harga, selisihnya ditagih atau direfund." },
];

function DeadlineCell({ batch }: { batch: Batch }) {
  const passed = useBatchDeadlinePassed(batch);
  return (
    <div data-testid="batch-deadline-cell" className="rounded-lg border-2 border-ink bg-paper p-3">
      <dt className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-ink/60 uppercase"><Clock className="size-3.5" />Deadline</dt>
      {passed ? (
        <dd className="mt-1 font-display text-lg leading-tight font-bold">{BATCH_STILL_OPEN}</dd>
      ) : (
        <>
          <dd className="mt-1 font-display text-lg font-bold">{formatDay(batch.deadline)}</dd>
          <dd className="text-xs text-ink/60">pukul {batch.deadline.slice(11, 16)} WIB</dd>
        </>
      )}
    </div>
  );
}

export function HomePage({ reviews, reviewStats }: { reviews: Review[]; reviewStats: ReviewStats }) {
  const router = useRouter();
  const { restaurants, products, batches, paymentSettings } = useStore();
  const acceptDadakan = flexibleOrdering(paymentSettings);
  const [q, setQ] = useState("");
  const active = openBatches(batches)[0];
  const upcoming = batches.filter((b) => b.status === "closed").sort((a, b) => a.shoppingDate.localeCompare(b.shoppingDate))[0];
  const featured = restaurants.filter((r) => r.featured);
  const featuredList = featured.length ? featured : restaurants;
  const filled = active ? Math.max(0, active.orderCount ?? 0) : 0;
  const pct = active ? Math.min(100, Math.round((filled / active.capacity) * 100)) : 0;
  const catStats = useMemo(() => categoryStats(restaurants, products), [restaurants, products]);
  const heroCategories = FOOD_CATEGORIES.filter((c) => catStats[c.name].restaurants > 0).slice(0, 5);

  const groups = restaurants.map((r) =>
    products
      .filter((p) => p.restaurantId === r.id && p.isAvailable)
      .sort((a, b) => Number(!!b.popular) - Number(!!a.popular))
      .slice(0, 2)
      .sort((a, b) => Number(isPurchasable(getAvailability(b, batches, undefined, r, acceptDadakan))) - Number(isPurchasable(getAvailability(a, batches, undefined, r, acceptDadakan))))
      .map((p) => ({ p, r })),
  );
  const popular: { p: (typeof products)[number]; r: (typeof restaurants)[number] }[] = [];
  for (let i = 0; popular.length < 12 && groups.some((g) => g[i]); i++) {
    for (const g of groups) if (g[i] && popular.length < 12) popular.push(g[i]);
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/restaurants?q=${encodeURIComponent(q.trim())}` : "/restaurants");
  };

  const collage = featuredList.slice(0, 3);

  return (
    <>
      <section className="grid-pink relative overflow-hidden border-b-2 border-ink">
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pt-8 pb-14 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pt-14 lg:pb-20">
          <div className="min-w-0 lg:col-span-7">
            <Sticker tone="cream" className="-rotate-2">
              <span className="size-2 rounded-full bg-green" /> Bandung Food Hunting
            </Sticker>
            <h1 className="display mt-6 text-[15vw] sm:text-7xl lg:text-[5.2rem] xl:text-[6rem]">
              Lagi <span className="outline-ink text-yellow">ngidam</span> apa hari ini?
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink/85 sm:text-xl">
              Jajan favorit dari Bandung? Tinggal pilih, <strong className="text-ink">biar kami yang cariin.</strong>
            </p>

            <form onSubmit={submit} className="mt-7 flex max-w-xl items-stretch gap-2 rounded-xl border-2 border-ink bg-paper p-1.5 shadow-hard">
              <label htmlFor="home-search" className="sr-only">Cari resto atau makanan</label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink/50" />
                <input
                  id="home-search"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cari resto atau makanan favoritmu..."
                  className="h-12 w-full rounded-md bg-transparent pr-2 pl-11 text-base outline-none placeholder:text-ink/45"
                />
              </div>
              <button type="submit" className="btn-primary min-h-12 px-4 sm:px-6">
                <span className="hidden sm:inline">Cari</span>
                <ArrowRight className="size-5 sm:hidden" />
              </button>
            </form>
            <div className="no-scrollbar mt-4 -mr-4 flex gap-2 overflow-x-auto pr-4 sm:mr-0 sm:flex-wrap sm:pr-0">
              {heroCategories.map((c) => (
                <Link key={c.name} href={categoryHref(c)} data-testid="hero-category" className="shrink-0 rounded-full border-2 border-ink bg-paper px-3 py-1.5 text-sm font-semibold transition hover:bg-yellow">
                  {c.name}
                </Link>
              ))}
            </div>

            {active && (
              <Link href="/#jadwal" className="group mt-8 flex max-w-xl items-stretch overflow-hidden rounded-lg border-2 border-ink bg-paper shadow-hard transition hover:-translate-y-0.5">
                <div className="grid w-20 shrink-0 place-items-center border-r-2 border-ink bg-green text-center text-ink sm:w-24">
                  <div>
                    <p className="font-display text-3xl leading-none font-bold">{shortDate(active.shoppingDate).day}</p>
                    <p className="font-display text-xs font-bold tracking-widest">{shortDate(active.shoppingDate).month}</p>
                  </div>
                </div>
                <div className="flex-1 p-4">
                  <div className="flex items-center gap-2">
                    <span className="relative flex size-2.5">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-pink-deep opacity-60 motion-reduce:animate-none" />
                      <span className="relative inline-flex size-2.5 rounded-full bg-pink-deep" />
                    </span>
                    <p className="kicker text-pink-deep">Batch lagi buka</p>
                  </div>
                  <p className="mt-1 font-display text-lg font-bold">{batchLabel(active)}</p>
                  <p className="mt-0.5 text-sm text-ink/70">
                    <BatchDeadlineText batch={active} strongClassName="text-ink" className="text-ink" />
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full border border-ink bg-cream">
                      <div className="h-full bg-pink-strong" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs font-semibold whitespace-nowrap">sisa {active.capacity - filled} slot</span>
                  </div>
                </div>
              </Link>
            )}
          </div>

          <div className="relative hidden sm:block lg:col-span-5">
            <div className="relative mx-auto aspect-[4/5] max-w-md lg:mt-2 lg:max-w-none">
              {collage.map((r, i) => (
                <Link
                  key={r.id}
                  href={`/restaurants/${r.slug}`}
                  className={cn(
                    "absolute overflow-hidden rounded-2xl border-2 border-ink bg-paper p-2 shadow-hard transition hover:z-10 hover:rotate-0",
                    i === 0 && "top-0 left-0 w-[70%] -rotate-3",
                    i === 1 && "top-[30%] right-0 w-[58%] rotate-[4deg]",
                    i === 2 && "bottom-0 left-[8%] w-[56%] rotate-[-2deg]",
                  )}
                >
                  <RestaurantCover restaurant={r} className="aspect-[4/3] w-full rounded-lg border-2 border-ink" priority={i === 0} />
                  <div className="flex items-center gap-2 px-1 pt-2 pb-0.5">
                    <RestaurantLogo restaurant={r} className="size-7 text-[10px]" />
                    <p className="truncate font-display text-sm font-bold">{r.name}</p>
                  </div>
                </Link>
              ))}
              <StampBadge className="absolute -right-3 -bottom-6 z-20 size-28 sm:size-32" />
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-ink bg-paper py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            kicker="Tempat favorit"
            title={<>Jelajahi <span className="text-pink-deep">tempat favorit</span></>}
            action={
              <Link href="/restaurants" className="btn-ghost btn-sm min-h-11">
                Lihat semua resto <ArrowRight className="size-4" />
              </Link>
            }
          />
          <div className="no-scrollbar -mx-4 mt-10 flex snap-x snap-mandatory scroll-pl-4 gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 xl:grid-cols-5 [&>*]:min-w-0">
            {featuredList.map((r) => (
              <div key={r.id} className="w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none">
                <RestaurantCard restaurant={r} compact />
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-col items-start gap-3 rounded-xl border-2 border-dashed border-ink bg-cream p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-lg font-bold">Resto favoritmu belum ada?</p>
              <p className="text-sm text-ink/70">Request aja, terus ajak temen vote biar cepet masuk batch.</p>
            </div>
            <Link href="/request" className="btn-primary btn-sm min-h-11 shrink-0">
              Request resto <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      {popular.length > 0 && (
        <section className="border-b-2 border-ink py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <SectionHeading kicker="Menu andalan" title={<>Satu gigitan dari <span className="text-pink-deep">tiap resto</span></>} />
            <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6 [&>*]:min-w-0">
              {popular.slice(0, popular.length - (popular.length % 2)).map(({ p, r }) => (
                <MenuItemCard key={p.id} product={p} restaurant={r} layout="tile" />
              ))}
            </div>
            <p className="mt-6 text-xs text-ink/55">Harga ikut menu toko dan bisa berubah sewaktu-waktu. Biaya jasa ditulis terpisah.</p>
          </div>
        </section>
      )}

      <section className="border-b-2 border-ink bg-paper py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading kicker="Kategori" title="Mau ngemil apa hari ini?" />
          <div className="mt-10 grid grid-cols-2 border-t-2 border-l-2 border-ink md:grid-cols-3">
            {FOOD_CATEGORIES.map((c) => {
              const stat = catStats[c.name];
              const card = "group relative flex min-h-36 min-w-0 flex-col justify-between border-r-2 border-b-2 border-ink p-4 sm:min-h-44 sm:p-6";
              const body = (
                <div className="min-w-0">
                  <p className="display text-2xl break-words sm:text-4xl">{c.name}</p>
                  <p className="mt-1 text-xs text-ink/70 sm:text-sm">{c.blurb}</p>
                  <p data-testid="category-count" className="mt-1 text-xs font-bold sm:text-sm">{stat.restaurants > 0 ? categoryCountLabel(stat) : "Segera hadir"}</p>
                </div>
              );
              if (stat.restaurants === 0) {
                return (
                  <div key={c.name} data-testid="category-card" data-category={c.slug} aria-disabled="true" className={cn(card, c.tone, "cursor-default")}>
                    <div className="flex items-start justify-end">
                      <span className="rounded-full border-2 border-ink bg-paper px-2 py-0.5 text-[10px] font-bold uppercase sm:text-xs">Segera</span>
                    </div>
                    <div className="opacity-70">{body}</div>
                  </div>
                );
              }
              return (
                <Link key={c.name} href={categoryHref(c)} data-testid="category-card" data-category={c.slug} className={cn(card, c.tone, "transition")}>
                  <div className="flex items-start justify-end">
                    <ArrowUpRight className="size-5 transition group-hover:rotate-45" />
                  </div>
                  {body}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <HomeReviews reviews={reviews} stats={reviewStats} />

      <section id="cara-pesan" className="grid-pink scroll-mt-24 border-b-2 border-ink py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-block rounded-xl border-2 border-ink bg-cream px-5 py-4 shadow-hard">
            <p className="kicker mb-2 text-pink-deep">Cara pesan</p>
            <h2 className="display text-4xl sm:text-5xl lg:text-6xl">
              Enam langkah, <span className="text-green-deep">nol antri.</span>
            </h2>
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className={cn("relative flex gap-4 rounded-xl border-2 border-ink p-5 sm:flex-col sm:p-6", i === 3 ? "bg-yellow" : "bg-cream")}>
                <span className="display text-5xl text-pink-deep sm:text-6xl">{i + 1}</span>
                <div>
                  <div className="flex items-center gap-2">
                    <s.icon className="size-5" />
                    <h3 className="font-display text-xl font-bold">{s.title}</h3>
                  </div>
                  <p className="mt-2 text-sm text-ink/75">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-2xl rounded-lg bg-cream/90 px-4 py-3 text-sm text-ink/80">
            Upload bukti bayar di website ya. Status baru jadi <strong>Lunas</strong> setelah admin verifikasi.
          </p>
        </div>
      </section>

      <section id="jadwal" className="scroll-mt-24 border-b-2 border-ink bg-yellow-soft py-16 text-ink lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="kicker mb-3 text-pink-deep">Jadwal jastip</p>
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="display text-5xl sm:text-6xl lg:text-7xl">
                Kapan kami <span className="text-pink-deep">hunting?</span>
              </h2>
              <p className="mt-5 max-w-md text-ink/70">
                Kami belanja per batch. Order ditutup pas deadline, terus kami turun hunting di hari belanja dan kirim maksimal H+1.
              </p>
            </div>
            <div className="space-y-4 lg:col-span-7">
              {active ? (
                <div className="rounded-xl border-2 border-cream bg-cream p-5 text-ink sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-display text-2xl font-bold sm:text-3xl">{batchLabel(active)}</p>
                    <BatchStatusBadge value={active.status} />
                  </div>
                  <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
                    <DeadlineCell batch={active} />
                    <div className="rounded-lg border-2 border-ink bg-paper p-3">
                      <dt className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-ink/60 uppercase"><CalendarDays className="size-3.5" />Hari belanja</dt>
                      <dd className="mt-1 font-display text-lg font-bold">{formatDay(active.shoppingDate)}</dd>
                      <dd className="text-xs text-ink/60">kirim H+1</dd>
                    </div>
                    <div className="col-span-2 rounded-lg border-2 border-ink bg-green p-3 sm:col-span-1">
                      <dt className="text-[11px] font-bold tracking-wider uppercase">Slot tersisa</dt>
                      <dd className="mt-1 font-display text-lg font-bold">{active.capacity - filled} / {active.capacity}</dd>
                      <dd className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/20"><div className="h-full bg-pink-strong" style={{ width: `${pct}%` }} /></dd>
                    </div>
                  </dl>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-ink/70">{products.filter((p) => productAvailableInBatch(p, restaurants.find((r) => r.id === p.restaurantId), active)).length} menu bisa dipesan di batch ini</p>
                    <Link href="/restaurants" className="btn-primary">
                      Pesan sekarang <ArrowRight className="size-4" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border-2 border-dashed border-ink/50 p-7 text-ink/80">
                  Belum ada batch yang buka. {acceptDadakan ? "Kamu tetap bisa pesan lewat order dadakan atau prioritas di checkout." : `Follow @${CONTACT.instagram} biar gak ketinggalan info batch berikutnya.`}
                </div>
              )}
              <UrgentOrderNote enabled={paymentSettings.dadakan.acceptDadakan} />
              {upcoming && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-ink/40 p-5">
                  <div>
                    <p className="kicker text-pink-deep">Segera dibuka</p>
                    <p className="mt-1 font-display text-xl font-bold">{batchLabel(upcoming)}</p>
                    <p className="text-sm text-ink/60">Belanja {formatDay(upcoming.shoppingDate)} · order dibuka sebelum {formatDay(upcoming.deadline)}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <HomeJasaAntri antri={paymentSettings.antri} />

      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading kicker="Ikutin hunting kami" title="Main ke Instagram" />
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {[
              { handle: CONTACT.instagram, title: "Shop and Bite", body: "Info batch, menu baru, sama keseruan hunting tiap minggu.", tone: "bg-pink" },
              { handle: CONTACT.ownerInstagram, title: "Owner", body: "Kenalan sama yang tiap batch antri buat kamu.", tone: "bg-yellow" },
            ].map((ig) => (
              <a key={ig.handle} href={instagramUrl(ig.handle)} target="_blank" rel="noreferrer" className={cn("group flex items-center gap-4 rounded-xl border-2 border-ink p-5 shadow-hard transition hover:-translate-y-1 sm:p-6", ig.tone)}>
                <span className="grid size-16 shrink-0 place-items-center rounded-full border-2 border-ink bg-cream">
                  <InstagramIcon className="size-7" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold tracking-wider uppercase opacity-70">{ig.title}</p>
                  <p className="truncate font-display text-2xl font-bold sm:text-3xl">@{ig.handle}</p>
                  <p className="mt-1 text-sm opacity-80">{ig.body}</p>
                </div>
                <ArrowUpRight className="size-6 shrink-0 transition group-hover:rotate-45" />
              </a>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
