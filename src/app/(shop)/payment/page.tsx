import { Suspense } from "react";
import type { Metadata } from "next";
import { PaymentPage } from "@/components/shop/payment-page";

export const metadata: Metadata = { title: "Payment" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <PaymentPage />
    </Suspense>
  );
}
