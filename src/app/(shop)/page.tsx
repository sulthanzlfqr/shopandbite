import { HomePage } from "@/components/shop/home-page";
import { CatalogProvider } from "@/lib/catalog-provider";
import { homeCatalog } from "@/lib/home-catalog";
import { getCatalog, getPublishedReviews } from "@/lib/server/public-data";

export default async function Page() {
  const [catalog, { reviews, stats }] = await Promise.all([getCatalog(), getPublishedReviews()]);
  return (
    <CatalogProvider data={homeCatalog(catalog)}>
      <HomePage reviews={reviews.slice(0, 6)} reviewStats={stats} />
    </CatalogProvider>
  );
}
