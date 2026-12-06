import { CustomerOrdersProvider } from "@/lib/orders-provider";

export default function PaymentLayout({ children }: { children: React.ReactNode }) {
  return <CustomerOrdersProvider>{children}</CustomerOrdersProvider>;
}
