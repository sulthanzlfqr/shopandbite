import { Suspense } from "react";
import { OrdersManager } from "@/components/admin/orders-manager";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OrdersManager />
    </Suspense>
  );
}
