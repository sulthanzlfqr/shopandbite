"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BellRing } from "lucide-react";
import { cn, orderIdFromLocation } from "@/lib/format";
import { needsProofReminder, proofReminderHref, proofReminderOrder, proofReminderText, reminderBannerVisible } from "@/lib/proof/upload-flow";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

export function ProofReminderBanner() {
  const pathname = usePathname();
  const search = useSearchParams();
  const { orders } = useStore();
  const order = proofReminderOrder(orders);
  if (!order || !reminderBannerVisible(pathname, orderIdFromLocation(pathname, search), order.id)) return null;
  return (
    <div data-testid="proof-reminder-banner" className="border-b-2 border-ink bg-yellow no-print">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <BellRing className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{proofReminderText(order.id)}</span>
        </p>
        <Link href={proofReminderHref(order.id)} className="btn-dark btn-sm min-h-11">Kirim bukti bayar</Link>
      </div>
    </div>
  );
}

export function ProofReminderInline({ order, className }: { order: Order; className?: string }) {
  if (!needsProofReminder(order)) return null;
  return (
    <div data-testid="proof-reminder" className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-yellow px-3 py-2", className)}>
      <p className="flex min-w-0 items-center gap-2 text-sm font-semibold"><BellRing className="size-4 shrink-0" /> <span className="min-w-0 break-words">{proofReminderText(order.id)}</span></p>
      <Link href={proofReminderHref(order.id)} className="btn-dark btn-sm min-h-11">Kirim bukti bayar</Link>
    </div>
  );
}
