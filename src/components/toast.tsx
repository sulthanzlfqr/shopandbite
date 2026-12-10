"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useStore } from "@/lib/store";

export function Toast() {
  const { toast } = useStore();
  const [shown, setShown] = useState(toast);
  const [prev, setPrev] = useState(toast);
  const [seq, setSeq] = useState(0);
  if (toast !== prev) {
    if (toast && (!prev || prev.message !== toast.message)) setSeq((n) => n + 1);
    if (toast) setShown(toast);
    setPrev(toast);
  }
  const open = !!toast;
  return (
    <div
      aria-live="polite"
      data-open={open}
      className={`toast-shell pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4 no-print ${open ? "visible opacity-100" : "invisible opacity-0"}`}
    >
      {shown && (
        <div key={seq} data-testid="toast" className="anim-toast-in flex flex-wrap items-center gap-2 rounded-md border-2 border-ink bg-yellow-soft px-4 py-3 text-sm font-semibold text-ink shadow-hard-pink">
          <span className="grid size-5 place-items-center rounded-full bg-pink-deep">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          {shown.message}
          {shown.action && (
            <button type="button" data-testid="toast-action" tabIndex={open ? undefined : -1} className="pointer-events-auto ml-1 min-h-9 rounded-md border-2 border-ink bg-green px-3 text-xs font-bold transition active:translate-x-0.5 active:translate-y-0.5" onClick={shown.action.run}>
              {shown.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
