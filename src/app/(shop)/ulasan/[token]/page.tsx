import { Suspense } from "react";
import type { Metadata } from "next";
import { InviteReviewPage } from "@/components/shop/invite-review-page";

export const metadata: Metadata = { title: "Kasih Ulasan", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page({ params }: PageProps<"/ulasan/[token]">) {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      {params.then(({ token }) => (
        <InviteReviewPage token={token} />
      ))}
    </Suspense>
  );
}
