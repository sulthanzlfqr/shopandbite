"use client";

import Image from "next/image";
import { BadgeCheck, Star } from "lucide-react";
import { cn, formatDate } from "@/lib/format";
import { averageRating, REVIEW_BADGE } from "@/lib/reviews";
import { CountUp } from "@/components/motion";
import type { Review, ReviewStats } from "@/lib/types";

export function Stars({ value, className, animate }: { value: number; className?: string; animate?: boolean }) {
  if (animate) {
    return (
      <span className={cn("inline-flex gap-0.5", className)} role="img" aria-label={`${value} dari 5 bintang`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="relative inline-grid">
            <Star className="size-4 text-ink/25" />
            {n <= Math.round(value) && <Star className="reveal-item reveal-star absolute inset-0 size-4 fill-yellow text-ink" />}
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-label={`${value} dari 5 bintang`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("size-4", n <= Math.round(value) ? "fill-yellow text-ink" : "text-ink/25")} />
      ))}
    </span>
  );
}

export function ReviewCard({ review }: { review: Review }) {
  return (
    <article className="flex h-full flex-col rounded-xl border-2 border-ink bg-paper p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display font-bold">{review.displayName}</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-pink-deep">
            <BadgeCheck className="size-3.5" /> {REVIEW_BADGE[review.source]}
          </p>
          <p data-testid="review-date" className="mt-0.5 text-xs text-ink/45">Diulas {formatDate(review.createdAt)}</p>
        </div>
        <Stars value={review.rating} />
      </div>
      <p className="mt-3 flex-1 text-sm whitespace-pre-line text-ink/80">{review.text}</p>
      {review.photoUrl && (
        <Image src={review.photoUrl} alt={`Foto dari ${review.displayName}`} width={480} height={360} className="mt-3 aspect-[4/3] w-full rounded-lg border-2 border-ink object-cover" unoptimized />
      )}
      {review.favoriteRestaurantName && <p className="mt-3 text-xs text-ink/60">Resto favorit: <span className="font-semibold text-ink">{review.favoriteRestaurantName}</span></p>}
      {review.reply && (
        <div className="mt-3 rounded-lg border-2 border-dashed border-ink bg-cream px-3 py-2 text-sm">
          <p className="text-xs font-bold text-pink-deep">Balasan Shop and Bite{review.reply.at && <span data-testid="review-reply-date" className="font-semibold text-ink/50"> · Dibalas {formatDate(review.reply.at)}</span>}</p>
          <p className="mt-0.5 text-ink/80">{review.reply.text}</p>
        </div>
      )}
    </article>
  );
}

export function RatingSummary({ stats, animate }: { stats: ReviewStats; animate?: boolean }) {
  const avg = averageRating(stats);
  return (
    <div className="flex items-center gap-4">
      <p data-testid="rating-average" className="display text-6xl tabular-nums">{animate ? <CountUp value={avg} decimals={1} /> : avg.toFixed(1)}</p>
      <div>
        <Stars value={avg} animate={animate} className="[&_svg]:size-5" />
        <p data-testid="rating-count" className="mt-1 text-sm text-ink/65">dari {animate ? <CountUp value={stats.count} /> : stats.count} ulasan</p>
      </div>
    </div>
  );
}
