import { Suspense } from "react";
import { ShoppingMode } from "@/components/admin/shopping-mode";
import { dadakanShoppingKey } from "@/lib/dadakan";

export const instant = false;

export default function Page({ params }: PageProps<"/admin/shopping/dadakan/[date]">) {
  return <Suspense fallback={null}>{params.then(({ date }) => <ShoppingMode batchId={dadakanShoppingKey(decodeURIComponent(date))} />)}</Suspense>;
}
