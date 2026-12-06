import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { RatingSummary, ReviewCard } from "@/components/shop/review-bits";
import { ReviewRestaurantFilter } from "@/components/shop/review-filter";
import { cn } from "@/lib/format";
import { reviewsHref, type ReviewFilter } from "@/lib/review-doc";
import type { Review, ReviewStats } from "@/lib/types";

type Props = {
  stats: ReviewStats;
  reviews: Review[];
  page: number;
  totalPages: number;
  total: number;
  filter: ReviewFilter;
  restaurants: { id: string; name: string }[];
  hasAny: boolean;
};

export function ReviewsPage({ stats, reviews, page, totalPages, total, filter, restaurants, hasAny }: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Ulasan pelanggan</p>
      <h1 className="display mt-1 text-5xl sm:text-6xl">Kata mereka</h1>
      {stats.count > 0 && <div className="mt-6"><RatingSummary stats={stats} /></div>}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {[null, 5, 4, 3, 2, 1].map((n) => (
          <Link
            key={n ?? "all"}
            href={reviewsHref({ ...filter, rating: n })}
            aria-current={filter.rating === n ? "true" : undefined}
            className={cn("inline-flex min-h-11 items-center rounded-full border-2 border-ink px-4 text-sm font-bold", filter.rating === n ? "bg-pink" : "bg-paper hover:bg-pink-soft")}
          >
            {n === null ? "Semua" : `${n} ★`}
            {n !== null ? <span className="ml-1 opacity-60">{stats.byRating[String(n)] ?? 0}</span> : null}
          </Link>
        ))}
        {restaurants.length > 0 && <ReviewRestaurantFilter restaurants={restaurants} filter={filter} />}
      </div>

      <div className="mt-6">
        {reviews.length === 0 ? (
          <EmptyState title="Belum ada ulasan di sini" body={hasAny ? "Coba ganti filternya." : "Ulasan dari pelanggan bakal muncul di sini."} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((r) => (
              <ReviewCard key={r.id} review={r} />
            ))}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <nav aria-label="Halaman ulasan" className="mt-8 flex items-center justify-center gap-3">
          {page > 1 ? (
            <Link href={reviewsHref(filter, page - 1)} className="btn-ghost btn-sm min-h-11"><ChevronLeft className="size-4" /> Sebelumnya</Link>
          ) : (
            <span className="btn-ghost btn-sm min-h-11 pointer-events-none opacity-40"><ChevronLeft className="size-4" /> Sebelumnya</span>
          )}
          <span className="text-sm font-semibold">Halaman {page} dari {totalPages} · {total} ulasan</span>
          {page < totalPages ? (
            <Link href={reviewsHref(filter, page + 1)} className="btn-ghost btn-sm min-h-11">Berikutnya <ChevronRight className="size-4" /></Link>
          ) : (
            <span className="btn-ghost btn-sm min-h-11 pointer-events-none opacity-40">Berikutnya <ChevronRight className="size-4" /></span>
          )}
        </nav>
      )}
    </div>
  );
}
