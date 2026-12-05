import { Suspense } from "react";
import type { Metadata } from "next";
import { RestaurantsPage } from "@/components/shop/restaurants-page";

export const metadata: Metadata = { title: "Jelajahi Resto" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-[60vh]" />}>
      <RestaurantsPage />
    </Suspense>
  );
}
