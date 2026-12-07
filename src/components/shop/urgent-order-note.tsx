import Link from "next/link";
import { ArrowRight, MessageCircle, Zap } from "lucide-react";
import { InstagramIcon } from "@/components/brand";
import { CONTACT, instagramUrl } from "@/lib/config";
import { cn } from "@/lib/format";
import { useWaLink } from "@/lib/use-wa";

export const URGENT_ORDER_TEXT = "Butuh dadakan di luar batch? Masukin menunya ke keranjang, lalu pilih \"Order dadakan\" di checkout dan tentuin tanggal belanjanya. Admin cek dulu bisa atau gaknya, dan kamu baru bayar setelah dikonfirmasi.";
export const URGENT_CLOSED_TEXT = "Order dadakan lagi gak dibuka. Ikut batch yang lagi buka dulu ya.";
export const URGENT_QUESTION_TEXT = `Ada pertanyaan? Chat admin lewat WhatsApp atau DM Instagram @${CONTACT.instagram}.`;

export function UrgentOrderNote({ className, compact, enabled = true }: { className?: string; compact?: boolean; enabled?: boolean }) {
  const waHref = useWaLink();
  return (
    <div className={cn("rounded-xl border-2 border-ink bg-paper p-4 text-ink", compact ? "max-w-xl" : "sm:p-5", className)}>
      <p className="flex items-start gap-2 text-sm font-semibold">
        <Zap className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {enabled ? URGENT_ORDER_TEXT : URGENT_CLOSED_TEXT}
      </p>
      <p className="mt-1.5 pl-6 text-xs text-ink/65">{URGENT_QUESTION_TEXT}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {enabled && (
          <Link href="/restaurants" className="btn-primary btn-sm min-h-11">
            Pilih menu <ArrowRight className="size-4" />
          </Link>
        )}
        <a href={waHref("c-ask-urgent")} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11">
          <MessageCircle className="size-4" /> WhatsApp
        </a>
        <a href={instagramUrl(CONTACT.instagram)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11">
          <InstagramIcon className="size-4" /> Instagram
        </a>
      </div>
    </div>
  );
}
