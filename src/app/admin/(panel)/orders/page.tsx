import { Suspense } from "react";
import { OrdersManager } from "@/components/admin/orders-manager";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OrdersManager />
    </Suspense>
  );
}
