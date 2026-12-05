import type { Metadata } from "next";
import { AccountPage } from "@/components/account/account-pages";

export const metadata: Metadata = { title: "Akun Saya" };

export default function Page() {
  return <AccountPage />;
}
