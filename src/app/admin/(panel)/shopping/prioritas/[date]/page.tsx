import { Suspense } from "react";
import { ShoppingMode } from "@/components/admin/shopping-mode";
import { prioritasShoppingKey } from "@/lib/dadakan";

export const instant = false;

export default function Page({ params }: PageProps<"/admin/shopping/prioritas/[date]">) {
  return <Suspense fallback={null}>{params.then(({ date }) => <ShoppingMode batchId={prioritasShoppingKey(decodeURIComponent(date))} />)}</Suspense>;
}
