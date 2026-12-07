import { Suspense } from "react";
import { ShoppingMode } from "@/components/admin/shopping-mode";

export const instant = false;

export default function Page({ params }: PageProps<"/admin/shopping/[batchId]">) {
  return <Suspense fallback={null}>{params.then(({ batchId }) => <ShoppingMode batchId={decodeURIComponent(batchId)} />)}</Suspense>;
}
