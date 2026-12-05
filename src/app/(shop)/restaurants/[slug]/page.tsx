import { Suspense } from "react";
import type { Metadata } from "next";
import { RESTAURANTS } from "@/lib/mock-data";
import { RestaurantDetail } from "@/components/shop/restaurant-detail";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return RESTAURANTS.map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const r = RESTAURANTS.find((x) => x.slug === slug);
  return { title: r ? r.name : "Resto" };
}

async function Detail({ params }: Props) {
  const { slug } = await params;
  return <RestaurantDetail key={slug} slug={slug} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <Detail params={params} />
    </Suspense>
  );
}
