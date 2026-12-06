"use client";

import { useRouter } from "next/navigation";
import { reviewsHref, type ReviewFilter } from "@/lib/review-doc";

export function ReviewRestaurantFilter({ restaurants, filter }: { restaurants: { id: string; name: string }[]; filter: ReviewFilter }) {
  const router = useRouter();
  return (
    <select aria-label="Filter resto favorit" className="input ml-auto w-auto min-w-48" value={filter.restaurant} onChange={(e) => router.push(reviewsHref({ ...filter, restaurant: e.target.value }))}>
      <option value="">Semua resto</option>
      {restaurants.map((r) => (
        <option key={r.id} value={r.id}>{r.name}</option>
      ))}
    </select>
  );
}
