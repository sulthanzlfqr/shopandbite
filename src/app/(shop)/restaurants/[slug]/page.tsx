import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RestaurantDetail } from "@/components/shop/restaurant-detail";
import { getCatalog } from "@/lib/server/public-data";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const { restaurants } = await getCatalog();
  const slugs = restaurants.map((r) => ({ slug: r.slug })).filter((r) => r.slug);
  return slugs.length ? slugs : [{ slug: "resto" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { restaurants } = await getCatalog();
  const r = restaurants.find((x) => x.slug === slug);
  if (!r) return { title: "Resto gak ketemu", robots: { index: false } };
  const description = r.description ? r.description.slice(0, 160) : `Jastip ${r.name} dari Shop and Bite.`;
  const image = r.coverImage || r.logo;
  return { title: r.name, description, openGraph: { title: r.name, description, images: image ? [image] : undefined } };
}

async function Detail({ params }: Props) {
  const { slug } = await params;
  const { restaurants } = await getCatalog();
  if (!restaurants.some((r) => r.slug === slug)) notFound();
  return <RestaurantDetail key={slug} slug={slug} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <Detail params={params} />
    </Suspense>
  );
}
