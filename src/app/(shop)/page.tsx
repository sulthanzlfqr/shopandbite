import { HomePage } from "@/components/shop/home-page";
import { CatalogProvider } from "@/lib/catalog-provider";
import { getCatalog, getPublishedReviews } from "@/lib/server/public-data";

export default async function Page() {
  const [catalog, { reviews, stats }] = await Promise.all([getCatalog(), getPublishedReviews()]);
  return (
    <CatalogProvider data={catalog}>
      <HomePage reviews={reviews.slice(0, 6)} reviewStats={stats} />
    </CatalogProvider>
  );
}
