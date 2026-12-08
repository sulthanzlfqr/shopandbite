import { Suspense } from "react";
import ClientPage from "./shopping-list-page";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ClientPage />
    </Suspense>
  );
}
