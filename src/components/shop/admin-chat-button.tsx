"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { adminChatMessage, cn, orderIdFromLocation, waLink } from "@/lib/format";
import { useStore } from "@/lib/store";

export function AdminChatButton() {
  const pathname = usePathname();
  const search = useSearchParams();
  const { cartCount } = useStore();
  if (pathname.startsWith("/admin")) return null;
  const orderId = orderIdFromLocation(pathname, search);
  const raised = cartCount > 0 && (pathname === "/cart" || pathname.startsWith("/restaurants/"));

  return (
    <a
      href={waLink(adminChatMessage(orderId))}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat admin"
      title="Chat admin"
      className={cn(
        "fixed right-4 z-30 grid size-14 place-items-center rounded-full border-2 border-ink bg-green text-ink shadow-hard transition hover:-translate-y-0.5 hover:bg-[#a6dcb8] no-print sm:right-6",
        raised ? "bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24 lg:bottom-6" : "bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6",
      )}
    >
      <MessageCircle className="size-6" strokeWidth={2.4} />
    </a>
  );
}
