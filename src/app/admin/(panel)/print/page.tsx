import { Suspense } from "react";
import { PrintLabels } from "@/components/admin/print-labels";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PrintLabels />
    </Suspense>
  );
}
