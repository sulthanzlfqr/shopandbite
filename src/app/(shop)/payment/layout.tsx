import type { Metadata } from "next";
import { CustomerOrdersProvider } from "@/lib/orders-provider";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PaymentLayout({ children }: { children: React.ReactNode }) {
  return <CustomerOrdersProvider>{children}</CustomerOrdersProvider>;
}
