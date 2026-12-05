import { cn } from "@/lib/format";

export function Wordmark({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1 font-display leading-none font-bold tracking-tight uppercase", className)}>
      <span className={light ? "text-cream" : "text-ink"}>Shop</span>
      <span className="font-sans text-[0.62em] font-extrabold tracking-normal text-pink-deep normal-case italic">and</span>
      <span className={light ? "text-cream" : "text-ink"}>Bite</span>
      <span className="ml-0.5 inline-block size-[0.28em] translate-y-[-0.05em] rounded-full bg-pink-deep" />
    </span>
  );
}

export function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

export function StampBadge({ className, text = "BANDUNG FOOD HUNTING · YOUR CRAVINGS · " }: { className?: string; text?: string }) {
  const repeated = text.repeat(2);
  return (
    <div className={cn("grid size-32 place-items-center", className)} aria-hidden>
      <svg viewBox="0 0 120 120" className="absolute inset-0 size-full animate-[spin_24s_linear_infinite] motion-reduce:animate-none">
        <defs>
          <path id="stamp-circle" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
        </defs>
        <circle cx="60" cy="60" r="58" className="fill-yellow stroke-ink" strokeWidth="2.5" />
        <text className="fill-ink font-display text-[10.5px] font-bold tracking-[0.12em]">
          <textPath href="#stamp-circle">{repeated}</textPath>
        </text>
      </svg>
      <span className="relative grid size-14 place-items-center rounded-full border-2 border-ink bg-pink font-display text-lg font-bold text-ink">
        BDG
      </span>
    </div>
  );
}
