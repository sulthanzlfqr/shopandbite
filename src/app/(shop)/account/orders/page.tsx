import type { Metadata } from "next";
import { AccountOrdersPage } from "@/components/account/account-pages";
import { NAV } from "@/lib/navigation";

export const metadata: Metadata = { title: NAV.orders.label };

export default function Page() {
  return <AccountOrdersPage />;
}
