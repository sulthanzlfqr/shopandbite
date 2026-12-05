"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  side,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  side?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink/60" onClick={onClose} />
      <div
        className={cn(
          "relative flex max-h-[92dvh] w-full flex-col overflow-hidden border-2 border-ink bg-cream",
          side
            ? "rounded-t-2xl sm:fixed sm:inset-y-0 sm:right-0 sm:max-h-none sm:max-w-xl sm:rounded-none sm:border-y-0 sm:border-r-0"
            : "rounded-t-2xl sm:max-w-2xl sm:rounded-2xl",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b-2 border-ink bg-paper px-5 py-4">
          <p className="font-display text-xl font-bold uppercase">{title}</p>
          <button type="button" onClick={onClose} aria-label="Tutup" className="grid size-10 place-items-center rounded-md border-2 border-ink bg-cream hover:bg-yellow">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t-2 border-ink bg-paper px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
