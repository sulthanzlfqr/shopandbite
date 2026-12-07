import { redirect } from "next/navigation";

export const instant = false;

export default function ProductsRedirect() {
  redirect("/admin/menu");
}
