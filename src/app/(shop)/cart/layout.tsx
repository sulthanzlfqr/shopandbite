import type { Metadata } from "next";
import { CatalogProvider } from "@/lib/catalog-provider";
import { getCatalog } from "@/lib/server/public-data";

export const metadata: Metadata = { title: "Keranjang", robots: { index: false, follow: false } };

export default async function CartLayout({ children }: { children: React.ReactNode }) {
  return <CatalogProvider data={await getCatalog()}>{children}</CatalogProvider>;
}
