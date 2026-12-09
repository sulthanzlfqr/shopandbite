import { Suspense } from "react";
import type { Metadata } from "next";
import { TrackPage } from "@/components/shop/track-page";
import { NAV } from "@/lib/navigation";

export const metadata: Metadata = { title: NAV.track.label, robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <TrackPage />
    </Suspense>
  );
}
