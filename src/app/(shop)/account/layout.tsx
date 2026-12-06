import { CatalogProvider } from "@/lib/catalog-provider";
import { CustomerOrdersProvider } from "@/lib/orders-provider";
import { getCatalog } from "@/lib/server/public-data";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <CatalogProvider data={await getCatalog()}>
      <CustomerOrdersProvider>{children}</CustomerOrdersProvider>
    </CatalogProvider>
  );
}
