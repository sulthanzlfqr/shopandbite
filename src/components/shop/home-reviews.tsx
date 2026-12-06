"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RatingSummary, ReviewCard } from "@/components/shop/review-bits";
import { SectionHeading } from "@/components/ui";
import { usePublishedReviews, useReviewStats } from "@/lib/data/reviews";

export function HomeReviews() {
  const reviews = usePublishedReviews(6);
  const stats = useReviewStats();
  if (!reviews?.length || !stats || stats.count === 0) return null;
  return (
    <section className="border-b-2 border-ink bg-cream py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          kicker="Ulasan pelanggan"
          title={<>Kata mereka yang <span className="text-pink-deep">udah jajan</span></>}
          action={
            <Link href="/ulasan" className="btn-ghost btn-sm min-h-11">
              Lihat semua ulasan <ArrowRight className="size-4" />
            </Link>
          }
        />
        <div className="mt-8">
          <RatingSummary stats={stats} />
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r) => (
            <ReviewCard key={r.id} review={r} />
          ))}
        </div>
      </div>
    </section>
  );
}
