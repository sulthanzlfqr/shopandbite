import { CatalogProvider } from "@/lib/catalog-provider";
import { getCatalog } from "@/lib/server/public-data";

export default async function InviteLayout({ children }: { children: React.ReactNode }) {
  const { restaurants } = await getCatalog();
  return <CatalogProvider data={{ restaurants }}>{children}</CatalogProvider>;
}
