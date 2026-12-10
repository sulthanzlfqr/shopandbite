"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn, orderIdFromLocation } from "@/lib/format";
import { useWaLink } from "@/lib/use-wa";
import { customerTemplateFor } from "@/lib/wa-templates";
import { CHAT_BUTTON_POSITION, chatButtonLift } from "@/lib/chat-button";
import { useStore } from "@/lib/store";
import { prefersReducedMotion } from "@/lib/motion";
import { sessionStore, WA_BOUNCE_KEY } from "@/lib/motion-utils";

const BOUNCE_AFTER_MS = 3500;

export function AdminChatButton() {
  const pathname = usePathname();
  const search = useSearchParams();
  const { cartCount, orders } = useStore();
  const waHref = useWaLink();
  const ref = useRef<HTMLAnchorElement>(null);
  const hidden = pathname.startsWith("/admin");

  useEffect(() => {
    if (hidden || prefersReducedMotion()) return;
    const store = sessionStore();
    try {
      if (!store || store.getItem(WA_BOUNCE_KEY)) return;
    } catch {
      return;
    }
    const id = setTimeout(() => {
      try {
        store.setItem(WA_BOUNCE_KEY, "1");
      } catch {}
      ref.current?.classList.add("anim-bounce-once");
    }, BOUNCE_AFTER_MS);
    return () => clearTimeout(id);
  }, [hidden]);

  if (hidden) return null;
  const orderId = orderIdFromLocation(pathname, search);
  const order = orderId ? orders.find((o) => o.id === orderId) : undefined;
  const href = order ? waHref(customerTemplateFor(order), order) : orderId ? waHref("c-ask-order", null, { orderId }) : waHref("c-general");

  return (
    <a
      ref={ref}
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat admin"
      data-testid="chat-admin-button"
      title="Chat admin"
      className={cn(
        "fixed right-4 z-30 grid size-14 place-items-center rounded-full border-2 border-ink bg-green text-ink shadow-hard transition hover:-translate-y-0.5 hover:bg-[#a6dcb8] active:translate-x-0.5 active:translate-y-0.5 active:shadow-hard-sm no-print sm:right-6",
        CHAT_BUTTON_POSITION[chatButtonLift(pathname, cartCount)],
      )}
    >
      <MessageCircle className="size-6" strokeWidth={2.4} />
    </a>
  );
}
