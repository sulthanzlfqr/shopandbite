import { Suspense } from "react";
import type { Metadata } from "next";
import { TrackPage } from "@/components/shop/track-page";

export const metadata: Metadata = { title: "Track Order", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <TrackPage />
    </Suspense>
  );
}
