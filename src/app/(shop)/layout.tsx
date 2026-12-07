import { Suspense } from "react";
import Link from "next/link";
import { Navbar, MobileTabBar } from "@/components/shop/navbar";
import { Footer } from "@/components/shop/footer";
import { AdminChatButton } from "@/components/shop/admin-chat-button";
import { ProofReminderBanner } from "@/components/shop/proof-reminder";
import { Wordmark } from "@/components/brand";
import { CatalogProvider } from "@/lib/catalog-provider";
import { CustomerOrdersProvider } from "@/lib/orders-provider";
import { getShopShell } from "@/lib/server/public-data";

function NavFallback() {
  return (
    <header className="sticky top-0 z-40 border-t-[34px] border-b-2 border-t-ink border-b-ink bg-cream">
      <div className="mx-auto flex h-16 max-w-7xl items-center px-4 sm:px-6 lg:h-20 lg:px-8">
        <Link href="/">
          <Wordmark className="text-2xl lg:text-[1.7rem]" />
        </Link>
      </div>
    </header>
  );
}

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const shell = await getShopShell();
  return (
    <CatalogProvider data={shell}>
      <CustomerOrdersProvider>
      <Suspense fallback={<NavFallback />}>
        <Navbar />
      </Suspense>
      <Suspense fallback={null}>
        <ProofReminderBanner />
      </Suspense>
      <main className="min-h-[60vh]">{children}</main>
      <Footer />
      <Suspense fallback={null}>
        <MobileTabBar />
      </Suspense>
      <Suspense fallback={null}>
        <AdminChatButton />
      </Suspense>
      </CustomerOrdersProvider>
    </CatalogProvider>
  );
}
