import { Suspense } from "react";
import type { Metadata } from "next";
import { ReviewsPage } from "@/components/shop/reviews-page";
import { paginateReviews, parseReviewQuery, reviewRestaurants } from "@/lib/review-doc";
import { getPublishedReviews } from "@/lib/server/public-data";

export const metadata: Metadata = { title: "Ulasan Pelanggan", description: "Ulasan jujur dari pelanggan jastip Shop and Bite." };

async function Reviews({ searchParams }: { searchParams: PageProps<"/ulasan">["searchParams"] }) {
  const { page, filter } = parseReviewQuery(await searchParams);
  const { reviews, stats } = await getPublishedReviews();
  const result = paginateReviews(reviews, filter, page);
  return <ReviewsPage stats={stats} reviews={result.items} page={result.page} totalPages={result.totalPages} total={result.total} filter={filter} restaurants={reviewRestaurants(reviews)} hasAny={reviews.length > 0} />;
}

export default function Page({ searchParams }: PageProps<"/ulasan">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[70vh] max-w-6xl px-4 pt-8"><p className="text-sm text-ink/60">Lagi memuat...</p></div>}>
      <Reviews searchParams={searchParams} />
    </Suspense>
  );
}
