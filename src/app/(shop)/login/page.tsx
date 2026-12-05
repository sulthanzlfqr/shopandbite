import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginPage } from "@/components/account/login-page";

export const metadata: Metadata = { title: "Masuk" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <LoginPage />
    </Suspense>
  );
}
