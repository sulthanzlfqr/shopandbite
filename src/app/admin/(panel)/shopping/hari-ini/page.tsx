import { Suspense } from "react";
import { CombinedShopping } from "@/components/admin/combined-shopping";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <CombinedShopping />
    </Suspense>
  );
}
