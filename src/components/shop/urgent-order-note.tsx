import { MessageCircle, Zap } from "lucide-react";
import { InstagramIcon } from "@/components/brand";
import { CONTACT, instagramUrl } from "@/lib/config";
import { cn, waLink } from "@/lib/format";

export const URGENT_ORDER_TEXT = `Butuh dadakan hari ini? Bisa order tanpa ikut batch kok. Chat admin dulu lewat WhatsApp atau DM Instagram @${CONTACT.instagram} buat cek kesediaannya ya.`;

export function UrgentOrderNote({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("rounded-xl border-2 border-ink bg-paper p-4 text-ink", compact ? "max-w-xl" : "sm:p-5", className)}>
      <p className="flex items-start gap-2 text-sm font-semibold">
        <Zap className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {URGENT_ORDER_TEXT}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={waLink("Halo admin Shop and Bite, aku mau order dadakan hari ini di luar batch. Masih bisa gak?")} target="_blank" rel="noreferrer" className="btn-primary btn-sm min-h-10 !bg-green">
          <MessageCircle className="size-4" /> WhatsApp
        </a>
        <a href={instagramUrl(CONTACT.instagram)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-10">
          <InstagramIcon className="size-4" /> Instagram
        </a>
      </div>
    </div>
  );
}
