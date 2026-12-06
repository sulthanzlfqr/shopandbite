"use client";

import { Landmark, QrCode } from "lucide-react";
import { BANK_COLORS } from "@/lib/config";
import { cn } from "@/lib/format";
import type { PaymentMethod, PaymentSettings } from "@/lib/types";

export function ProviderTile({ name, color, textColor, className }: { name: string; color: string; textColor: string; className?: string }) {
  return (
    <span className={cn("inline-grid place-items-center rounded-md px-2 font-display text-sm font-bold tracking-tight", className)} style={{ backgroundColor: color, color: textColor }}>
      {name}
    </span>
  );
}

export function BankTile({ code, name, className }: { code: string; name: string; className?: string }) {
  const c = BANK_COLORS[code] ?? { color: "#3D2E36", textColor: "#FFF2D9" };
  return <ProviderTile name={name} color={c.color} textColor={c.textColor} className={className} />;
}

export function PaymentPicker({ value, onChange, settings }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void; settings: PaymentSettings }) {
  const banks = settings.bankAccounts;
  const types = [
    ...(banks.length ? [{ type: "bank" as const, label: "Transfer Bank", hint: banks.map((b) => b.name).join(", "), icon: Landmark }] : []),
    ...(settings.qrisImageUrl ? [{ type: "qris" as const, label: "QRIS", hint: "Scan dari aplikasi apa aja", icon: QrCode }] : []),
  ];

  if (!types.length) {
    return <p className="rounded-lg border-2 border-dashed border-ink p-4 text-sm">Metode pembayaran belum diatur admin. Chat admin dulu ya.</p>;
  }

  return (
    <div className="space-y-4">
      <div className={cn("grid gap-2", types.length > 1 && "sm:grid-cols-2")} role="radiogroup" aria-label="Metode pembayaran">
        {types.map((t) => {
          const on = value.type === t.type;
          return (
            <button
              key={t.type}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(t.type === "qris" ? { type: "qris" } : { type: "bank", provider: value.type === "bank" && banks.some((b) => b.code === value.provider) ? value.provider : banks[0].code })}
              className={cn(
                "flex min-h-20 items-center gap-3 rounded-lg border-2 border-ink p-3 text-left transition",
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
      {value.type === "bank" && banks.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {banks.map((b) => {
            const on = value.provider === b.code;
            return (
              <button
                key={b.code}
                type="button"
                onClick={() => onChange({ type: "bank", provider: b.code })}
                aria-pressed={on}
                className={cn("flex min-h-14 items-center gap-2 rounded-lg border-2 p-2 text-left text-sm font-semibold transition", on ? "border-ink bg-paper shadow-hard-sm" : "border-ink/25 bg-paper hover:border-ink")}
              >
                <BankTile code={b.code} name={b.name} className="h-9 min-w-16 text-xs" />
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
