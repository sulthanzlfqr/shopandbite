"use client";

import { Landmark, QrCode, Wallet } from "lucide-react";
import { BANKS, EWALLETS } from "@/lib/config";
import { cn } from "@/lib/format";
import type { PaymentMethod, PaymentType } from "@/lib/types";

const TYPES: { type: PaymentType; label: string; hint: string; icon: typeof QrCode }[] = [
  { type: "qris", label: "QRIS", hint: "Scan dari aplikasi apa aja", icon: QrCode },
  { type: "ewallet", label: "E-Wallet", hint: "GoPay, OVO, DANA, ShopeePay", icon: Wallet },
  { type: "bank", label: "Transfer Bank", hint: "BCA, Mandiri, BRI", icon: Landmark },
];

export function ProviderTile({ name, color, textColor, className }: { name: string; color: string; textColor: string; className?: string }) {
  return (
    <span className={cn("inline-grid place-items-center rounded-md px-2 font-display text-sm font-bold tracking-tight", className)} style={{ backgroundColor: color, color: textColor }}>
      {name}
    </span>
  );
}

export function PaymentPicker({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Metode pembayaran">
        {TYPES.map((t) => {
          const on = value.type === t.type;
          return (
            <button
              key={t.type}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() =>
                onChange(
                  t.type === "qris"
                    ? { type: "qris" }
                    : { type: t.type, provider: value.type === t.type ? value.provider : t.type === "ewallet" ? EWALLETS[0].code : BANKS[0].code },
                )
              }
              className={cn(
                "flex min-h-20 items-center gap-3 rounded-lg border-2 border-ink p-3 text-left transition sm:flex-col sm:items-start",
                on ? "bg-pink text-ink shadow-hard-pink" : "bg-cream hover:bg-pink-soft",
              )}
            >
              <t.icon className={cn("size-5 shrink-0", on && "text-pink-deep")} />
              <span>
                <span className="block font-display font-bold">{t.label}</span>
                <span className={cn("block text-xs", on ? "text-ink/70" : "text-ink/60")}>{t.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {value.type !== "qris" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(value.type === "ewallet" ? EWALLETS : BANKS).map((p) => {
            const on = value.provider === p.code;
            return (
              <button
                key={p.code}
                type="button"
                onClick={() => onChange({ type: value.type, provider: p.code })}
                aria-pressed={on}
                className={cn("flex min-h-14 items-center gap-2 rounded-lg border-2 p-2 text-left text-sm font-semibold transition", on ? "border-ink bg-paper shadow-hard-sm" : "border-ink/25 bg-paper hover:border-ink")}
              >
                <ProviderTile name={p.name} color={p.color} textColor={p.textColor} className="h-9 min-w-16 text-xs" />
                <span className={cn("ml-auto grid size-5 place-items-center rounded-full border-2 border-ink", on ? "bg-pink-deep" : "bg-paper")}>
                  {on && <span className="size-1.5 rounded-full bg-white" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
