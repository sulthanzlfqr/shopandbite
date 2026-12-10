"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

const openModals: symbol[] = [];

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
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const id = Symbol("modal");
    openModals.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openModals[openModals.length - 1] === id) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      openModals.splice(openModals.indexOf(id), 1);
      if (!openModals.length) document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="anim-fade-in absolute inset-0 bg-ink/60" onClick={onClose} />
      <div
        className={cn(
          "anim-sheet-up relative flex max-h-[92dvh] w-full flex-col overflow-hidden border-2 border-ink bg-cream",
          side
            ? "sm:anim-slide-left rounded-t-2xl sm:fixed sm:inset-y-0 sm:right-0 sm:max-h-none sm:max-w-xl sm:rounded-none sm:border-y-0 sm:border-r-0"
            : "sm:anim-pop-scale rounded-t-2xl sm:max-w-2xl sm:rounded-2xl",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b-2 border-ink bg-paper px-5 py-4">
          <p className="font-display text-xl font-bold uppercase">{title}</p>
          <button type="button" onClick={onClose} aria-label="Tutup" className="grid size-11 place-items-center rounded-md border-2 border-ink bg-cream hover:bg-yellow">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t-2 border-ink bg-paper px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
