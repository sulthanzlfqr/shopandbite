import type { Metadata } from "next";
import { ReviewsPage } from "@/components/shop/reviews-page";

export const metadata: Metadata = { title: "Ulasan Pelanggan" };

export default function Page() {
  return <ReviewsPage />;
}
