import type { Metadata } from "next";
import { AccountOrdersPage } from "@/components/account/account-pages";

export const metadata: Metadata = { title: "Pesanan Saya" };

export default function Page() {
  return <AccountOrdersPage />;
}
