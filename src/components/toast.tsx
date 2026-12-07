"use client";

import { Check } from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";

export function Toast() {
  const { toast } = useStore();
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4 transition-all duration-200 no-print",
        toast ? "translate-y-0 opacity-100" : "-translate-y-4 opacity-0",
      )}
    >
      {toast && (
        <div data-testid="toast" className="flex flex-wrap items-center gap-2 rounded-md border-2 border-ink bg-yellow-soft px-4 py-3 text-sm font-semibold text-ink shadow-hard-pink">
          <span className="grid size-5 place-items-center rounded-full bg-pink-deep">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          {toast.message}
          {toast.action && (
            <button type="button" data-testid="toast-action" className="pointer-events-auto ml-1 min-h-9 rounded-md border-2 border-ink bg-green px-3 text-xs font-bold" onClick={toast.action.run}>
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
