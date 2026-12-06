import type { Metadata } from "next";
import { RequestPage } from "@/components/shop/request-page";

export const metadata: Metadata = { title: "Request Resto" };

export default function Page() {
  return <RequestPage />;
}
