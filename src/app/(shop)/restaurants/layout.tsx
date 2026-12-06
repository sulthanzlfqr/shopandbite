import { CatalogProvider } from "@/lib/catalog-provider";
import { getCatalog } from "@/lib/server/public-data";

export default async function RestaurantsLayout({ children }: { children: React.ReactNode }) {
  return <CatalogProvider data={await getCatalog()}>{children}</CatalogProvider>;
}
