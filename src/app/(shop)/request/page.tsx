import type { Metadata } from "next";
import { RequestPage } from "@/components/shop/request-page";
import { getPublicRequests } from "@/lib/server/public-data";

export const metadata: Metadata = { title: "Request Resto", description: "Request resto favoritmu buat dijastipin Shop and Bite dan kasih vote." };

export default async function Page() {
  return <RequestPage initial={await getPublicRequests()} />;
}
