"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { RestaurantCard } from "@/components/shop/restaurant-bits";
import { EmptyState } from "@/components/ui";
import { categoryCountLabel, categoryStats, FOOD_CATEGORIES, parseCategoryParam, restaurantIdsInCategory } from "@/lib/food-categories";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { FoodCategory, Restaurant } from "@/lib/types";

function ParamsSync({ onSync }: { onSync: (q: string, category: FoodCategory | "all") => void }) {
  const params = useSearchParams();
  const pq = params.get("q") ?? "";
  const pc = parseCategoryParam(params) ?? "all";
  useEffect(() => {
    onSync(pq, pc);
  }, [pq, pc, onSync]);
  return null;
}

function Row({ title, note, items }: { title: string; note?: string; items: Restaurant[] }) {
  if (!items.length) return null;
  return (
    <section className="mt-12 first:mt-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <h2 className="display text-3xl sm:text-4xl">{title}</h2>
        {note && <p className="text-sm text-ink/60">{note}</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        {items.map((r) => (
          <RestaurantCard key={r.id} restaurant={r} />
        ))}
      </div>
    </section>
  );
}

export function RestaurantsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { restaurants, products } = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategoryState] = useState<FoodCategory | "all">("all");

  const [onSync] = useState(() => (q: string, c: FoodCategory | "all") => {
    setQuery(q);
    setCategoryState(c);
  });

  const setCategory = (next: FoodCategory | "all") => {
    setCategoryState(next);
    const qs = new URLSearchParams(window.location.search);
    qs.delete("category");
    const slug = FOOD_CATEGORIES.find((c) => c.name === next)?.slug;
    if (slug) qs.set("kategori", slug);
    else qs.delete("kategori");
    const s = qs.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const stats = useMemo(() => categoryStats(restaurants, products), [restaurants, products]);
  const inCategory = useMemo(() => (category === "all" ? null : restaurantIdsInCategory(restaurants, products, category)), [restaurants, products, category]);
  const chips = FOOD_CATEGORIES.filter((c) => stats[c.name].restaurants > 0 || c.name === category);

  const filtering = query.trim() !== "" || category !== "all";

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return restaurants
      .filter((r) => !inCategory || inCategory.has(r.id))
      .filter((r) => {
        if (!q) return true;
        const menu = products.filter((p) => p.restaurantId === r.id).map((p) => p.name).join(" ");
        return `${r.name} ${r.description} ${r.category} ${r.location} ${menu}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));
  }, [restaurants, products, query, inCategory]);

  const matchedMenus = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6);
  }, [products, query]);

  const featured = restaurants.filter((r) => r.featured);
  const popular = restaurants.filter((r) => r.popular);
  const recent = [...restaurants].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);

  return (
    <div className="pb-24 md:pb-0">
      <Suspense fallback={null}>
        <ParamsSync onSync={onSync} />
      </Suspense>
      <section className="grid-pink border-b-2 border-ink">
        <div className="mx-auto max-w-7xl px-4 pt-10 pb-8 sm:px-6 lg:px-8 lg:pt-14">
          <div className="max-w-2xl rounded-xl border-2 border-ink bg-cream p-5 shadow-hard sm:p-7">
            <p className="kicker text-pink-deep">Jelajahi resto</p>
            <h1 className="display mt-3 text-5xl sm:text-6xl lg:text-7xl">Jelajahi tempat favorit</h1>
            <p className="mt-3 text-ink/70">Pilih tempatnya dulu, baru lihat menunya. Semua yang ada di sini kami belanjain langsung di Bandung.</p>
          </div>
          <div className="relative mt-6 max-w-2xl">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink/50" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari resto atau makanan favoritmu..."
              aria-label="Cari resto atau makanan"
              className="input pl-12 shadow-hard-sm"
            />
          </div>
        </div>
        <div className="mx-auto max-w-7xl">
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-6 sm:px-6 lg:px-8">
            {(["all", ...chips.map((c) => c.name)] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                data-testid="category-chip"
                aria-pressed={category === c}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold whitespace-nowrap transition",
                  category === c ? "bg-pink text-ink" : "bg-cream hover:bg-yellow",
                )}
              >
                {c === "all" ? "Semua" : c}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        {filtering ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-ink/70">
                <strong className="font-display text-base text-ink">{results.length}</strong> resto ditemukan
                {query.trim() && <> buat “{query.trim()}”</>}
                {category !== "all" && <> di <strong>{category}</strong> <span data-testid="category-summary" className="text-ink/55">({categoryCountLabel(stats[category])})</span></>}
              </p>
              <button type="button" onClick={() => { setQuery(""); setCategoryState("all"); router.replace(pathname, { scroll: false }); }} className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-ink bg-paper px-3 text-xs font-bold uppercase">
                <X className="size-3.5" /> Reset
              </button>
            </div>
            {matchedMenus.length > 0 && (
              <div className="mb-8 flex flex-wrap gap-2">
                {matchedMenus.map((m) => {
                  const r = restaurants.find((x) => x.id === m.restaurantId);
                  return (
                    <span key={m.id} className="rounded-full border-2 border-dashed border-ink bg-paper px-3 py-1.5 text-xs font-semibold">
                      {m.name} <span className="text-ink/50">· {r?.name}</span>
                    </span>
                  );
                })}
              </div>
            )}
            {results.length === 0 ? (
              <EmptyState title="Belum ketemu nih" body="Coba kata kunci lain atau pilih kategori yang beda." />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                {results.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} />
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <Row title="Pilihan Shop and Bite" note={`${featured.length} tempat`} items={featured} />
            <Row title="Favorit kami" items={popular} />
            <Row title="Baru masuk daftar" items={recent} />
            <Row title="Semua resto" note={`${restaurants.length} tempat`} items={[...restaurants].sort((a, b) => a.name.localeCompare(b.name))} />
            {restaurants.length === 0 && <EmptyState title="Belum ada resto" body="Admin belum nambahin tempat. Cek lagi nanti ya." />}
          </>
        )}
      </div>
    </div>
  );
}
