"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn, orderIdFromLocation } from "@/lib/format";
import { useWaLink } from "@/lib/use-wa";
import { customerTemplateFor } from "@/lib/wa-templates";
import { CHAT_BUTTON_POSITION, chatButtonLift } from "@/lib/chat-button";
import { useStore } from "@/lib/store";

export function AdminChatButton() {
  const pathname = usePathname();
  const search = useSearchParams();
  const { cartCount, orders } = useStore();
  const waHref = useWaLink();
  if (pathname.startsWith("/admin")) return null;
  const orderId = orderIdFromLocation(pathname, search);
  const order = orderId ? orders.find((o) => o.id === orderId) : undefined;
  const href = order ? waHref(customerTemplateFor(order), order) : orderId ? waHref("c-ask-order", null, { orderId }) : waHref("c-general");

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat admin"
      data-testid="chat-admin-button"
      title="Chat admin"
      className={cn(
        "fixed right-4 z-30 grid size-14 place-items-center rounded-full border-2 border-ink bg-green text-ink shadow-hard transition hover:-translate-y-0.5 hover:bg-[#a6dcb8] no-print sm:right-6",
        CHAT_BUTTON_POSITION[chatButtonLift(pathname, cartCount)],
      )}
    >
      <MessageCircle className="size-6" strokeWidth={2.4} />
    </a>
  );
}
