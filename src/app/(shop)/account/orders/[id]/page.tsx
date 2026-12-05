import { Suspense } from "react";
import type { Metadata } from "next";
import { ORDERS } from "@/lib/mock-data";
import { AccountOrderDetail } from "@/components/account/account-pages";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Detail Pesanan" };

export function generateStaticParams() {
  return ORDERS.filter((o) => o.customerId).map((o) => ({ id: o.id }));
}

async function Detail({ params }: Props) {
  const { id } = await params;
  return <AccountOrderDetail key={id} id={decodeURIComponent(id)} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <Detail params={params} />
    </Suspense>
  );
}
