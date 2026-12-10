"use client";

import { FlipDigits } from "@/components/motion";
import { useBatchDeadlinePassed } from "@/components/shop/batch-deadline";
import { cn } from "@/lib/format";
import { useSecondNow } from "@/lib/motion";
import { countdownParts, jakartaMs } from "@/lib/motion-utils";
import type { Batch } from "@/lib/types";

const UNITS = [
  { key: "days", label: "hari" },
  { key: "hours", label: "jam" },
  { key: "minutes", label: "menit" },
  { key: "seconds", label: "detik" },
] as const;

export function BatchCountdown({ batch, className }: { batch: Pick<Batch, "status" | "deadline">; className?: string }) {
  const now = useSecondNow();
  const passed = useBatchDeadlinePassed(batch);
  const target = jakartaMs(batch.deadline);
  if (batch.status !== "open" || passed || target === null) return null;
  const parts = now ? countdownParts(target - now) : null;
  return (
    <div data-testid="batch-countdown" className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">Order tutup dalam</p>
      <div className="flex items-start gap-1.5" role="timer" aria-live="off">
        {UNITS.map((u, i) => (
          <div key={u.key} className="flex items-start gap-1.5">
            <div className="flex flex-col items-center">
              <FlipDigits
                value={parts ? parts[u.key] : "--"}
                className="gap-0.5 font-display text-lg leading-none font-bold"
                cellClassName="h-8 w-6 place-items-center rounded-md border-2 border-ink bg-paper shadow-hard-sm"
              />
              <span className="mt-1 text-[10px] font-semibold text-ink/55">{u.label}</span>
            </div>
            {i < UNITS.length - 1 && <span aria-hidden className="pt-1 font-display text-lg font-bold">:</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
