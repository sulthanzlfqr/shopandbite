import type { Metadata } from "next";
import { JasaAntriPage } from "@/components/shop/jasa-antri-page";
import { getQueuePlaces } from "@/lib/server/public-data";

export const metadata: Metadata = {
  title: "Jasa Antri",
  description: "Kami antrikan namamu buat dine in di resto Bandung yang antriannya panjang. Cek harga jasa antri weekday dan weekend, daftar tempat, lalu kamu tinggal datang.",
};

export default async function Page() {
  return <JasaAntriPage places={await getQueuePlaces()} />;
}
