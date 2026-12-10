"use client";

import { useEffect, useState } from "react";
import { FlipDigits } from "@/components/motion";
import { cn } from "@/lib/format";
import { prefersReducedMotion, useInView } from "@/lib/motion";
import { queueTicket } from "@/lib/motion-utils";

const START = 12;
const EVERY_MS = 2600;

export function QueueTicket({ className }: { className?: string }) {
  const [ref, visible] = useInView<HTMLDivElement>({ once: false });
  const [n, setN] = useState(START);
  useEffect(() => {
    if (!visible || prefersReducedMotion()) return;
    const id = setInterval(() => {
      if (!document.hidden) setN((x) => x + 1);
    }, EVERY_MS);
    return () => clearInterval(id);
  }, [visible]);
  const [prefix, digits] = queueTicket(n).split("-");
  return (
    <div ref={ref} aria-hidden data-testid="queue-ticket" data-offscreen={visible ? undefined : ""} className={cn("relative inline-flex -rotate-2 items-stretch rounded-lg border-2 border-ink bg-yellow shadow-hard", className)}>
      <div className="flex flex-col justify-center px-4 py-3">
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase">Nomor antrian</p>
        <p className="mt-1 flex items-baseline font-display text-4xl leading-none font-bold">
          <span>{prefix}-</span>
          <FlipDigits value={digits} cellClassName="w-[0.62em] place-items-center" />
        </p>
      </div>
      <div className="flex w-20 flex-col items-center justify-center border-l-2 border-dashed border-ink bg-paper px-2 text-center">
        <span className="relative mb-1 flex size-2.5">
          <span className="loop loop-ping absolute inline-flex size-full rounded-full bg-pink-deep opacity-60" />
          <span className="relative inline-flex size-2.5 rounded-full bg-pink-deep" />
        </span>
        <p className="text-[10px] leading-tight font-bold uppercase">Kami yang antri</p>
      </div>
      <span className="absolute top-1/2 -left-2 size-4 -translate-y-1/2 rounded-full border-2 border-ink bg-paper [clip-path:inset(0_0_0_50%)]" />
      <span className="absolute top-1/2 -right-2 size-4 -translate-y-1/2 rounded-full border-2 border-ink bg-paper [clip-path:inset(0_50%_0_0)]" />
    </div>
  );
}
