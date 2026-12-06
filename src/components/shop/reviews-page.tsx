"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/components/ui";
import { RatingSummary, ReviewCard } from "@/components/shop/review-bits";
import { usePublishedReviews, useReviewStats } from "@/lib/data/reviews";
import { cn } from "@/lib/format";

export function ReviewsPage() {
  const reviews = usePublishedReviews(500);
  const stats = useReviewStats();
  const [rating, setRating] = useState<number | null>(null);
  const [restaurant, setRestaurant] = useState("");

  const restaurants = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of reviews ?? []) if (r.favoriteRestaurantId && r.favoriteRestaurantName) m.set(r.favoriteRestaurantId, r.favoriteRestaurantName);
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [reviews]);

  const list = (reviews ?? []).filter((r) => (rating === null || r.rating === rating) && (!restaurant || r.favoriteRestaurantId === restaurant));

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Ulasan pelanggan</p>
      <h1 className="display mt-1 text-5xl sm:text-6xl">Kata mereka</h1>
      {stats && stats.count > 0 && <div className="mt-6"><RatingSummary stats={stats} /></div>}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {[null, 5, 4, 3, 2, 1].map((n) => (
          <button key={n ?? "all"} type="button" aria-pressed={rating === n} onClick={() => setRating(n)} className={cn("min-h-11 rounded-full border-2 border-ink px-4 text-sm font-bold", rating === n ? "bg-pink" : "bg-paper hover:bg-pink-soft")}>
            {n === null ? "Semua" : `${n} ★`}
            {n !== null && stats ? <span className="ml-1 opacity-60">{stats.byRating[String(n)] ?? 0}</span> : null}
          </button>
        ))}
        {restaurants.length > 0 && (
          <select aria-label="Filter resto favorit" className="input ml-auto w-auto min-w-48" value={restaurant} onChange={(e) => setRestaurant(e.target.value)}>
            <option value="">Semua resto</option>
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-6">
        {reviews === null ? (
          <p className="text-sm text-ink/60">Lagi memuat...</p>
        ) : list.length === 0 ? (
          <EmptyState title="Belum ada ulasan di sini" body={reviews.length ? "Coba ganti filternya." : "Ulasan dari pelanggan bakal muncul di sini."} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((r) => (
              <ReviewCard key={r.id} review={r} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
