import { Suspense } from "react";
import { MenuManager } from "@/components/admin/menu-manager";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <MenuManager />
    </Suspense>
  );
}
