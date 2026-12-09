import { tsToLocal } from "./data/convert";
import type { Review, ReviewStats } from "./types";

export function reviewFromDoc(id: string, d: Record<string, unknown>): Review {
  const reply = d.reply as { text?: string; at?: string } | null | undefined;
  return {
    id,
    source: d.source === "invite" ? "invite" : "order",
    displayName: String(d.displayName ?? "Pelanggan"),
    rating: Number(d.rating ?? 0),
    text: String(d.text ?? ""),
    favoriteRestaurantId: typeof d.favoriteRestaurantId === "string" ? d.favoriteRestaurantId : undefined,
    favoriteRestaurantName: typeof d.favoriteRestaurantName === "string" ? d.favoriteRestaurantName : undefined,
    photoUrl: typeof d.photoUrl === "string" ? d.photoUrl : undefined,
    hasPhoto: d.hasPhoto === true,
    status: d.status === "published" || d.status === "hidden" ? d.status : "pending",
    hiddenReason: (d.hiddenReason as Review["hiddenReason"]) ?? undefined,
    reply: reply?.text ? { text: reply.text, at: reply.at ? tsToLocal(reply.at) : "" } : null,
    createdAt: tsToLocal(d.createdAt),
    publishedAt: d.publishedAt ? tsToLocal(d.publishedAt) : undefined,
  };
}

export function statsFromDoc(d: Record<string, unknown> | undefined): ReviewStats {
  const byRating: Record<string, number> = {};
  const raw = d?.byRating && typeof d.byRating === "object" ? (d.byRating as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === "number") byRating[k] = v;
  return { count: Number(d?.count ?? 0), sum: Number(d?.sum ?? 0), byRating };
}

export const REVIEWS_PAGE_SIZE = 20;

export type ReviewFilter = { rating: number | null; restaurant: string };

export function parseReviewQuery(params: Record<string, string | string[] | undefined>) {
  const one = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
  };
  const page = Number.parseInt(one("page") ?? "1", 10);
  const rating = Number.parseInt(one("rating") ?? "", 10);
  const restaurant = one("resto") ?? "";
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    filter: { rating: rating >= 1 && rating <= 5 ? rating : null, restaurant: /^[A-Za-z0-9_-]{1,100}$/.test(restaurant) ? restaurant : "" } as ReviewFilter,
  };
}

export function paginateReviews(reviews: Review[], filter: ReviewFilter, page: number, size = REVIEWS_PAGE_SIZE) {
  const filtered = reviews.filter((r) => (filter.rating === null || r.rating === filter.rating) && (!filter.restaurant || r.favoriteRestaurantId === filter.restaurant));
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(Math.max(1, page), totalPages);
  return { items: filtered.slice((current - 1) * size, current * size), page: current, totalPages, total: filtered.length };
}

export function reviewRestaurants(reviews: Review[]) {
  const m = new Map<string, string>();
  for (const r of reviews) if (r.favoriteRestaurantId && r.favoriteRestaurantName) m.set(r.favoriteRestaurantId, r.favoriteRestaurantName);
  return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function reviewsHref(filter: ReviewFilter, page = 1) {
  const params = new URLSearchParams();
  if (filter.rating !== null) params.set("rating", String(filter.rating));
  if (filter.restaurant) params.set("resto", filter.restaurant);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/ulasan?${qs}` : "/ulasan";
}
