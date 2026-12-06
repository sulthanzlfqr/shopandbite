import type { Metadata } from "next";
import { JasaAntriPage } from "@/components/shop/jasa-antri-page";

export const metadata: Metadata = { title: "Jasa Antri", description: "Kami antrikan namamu buat dine in di resto yang antriannya panjang. Kamu tinggal datang." };

export default function Page() {
  return <JasaAntriPage />;
}
