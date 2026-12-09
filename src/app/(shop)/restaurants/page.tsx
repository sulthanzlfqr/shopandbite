import type { Metadata } from "next";
import { RestaurantsPage } from "@/components/shop/restaurants-page";

export const metadata: Metadata = {
  title: "Jelajahi Resto",
  description: "Daftar resto dan jajanan Bandung yang bisa kami belanjain buat kamu, lengkap dengan kategori dan menu pilihan. Pesan lewat batch jastip atau order dadakan.",
};

export default function Page() {
  return <RestaurantsPage />;
}
