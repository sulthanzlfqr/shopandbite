"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { ModifierPicker } from "@/components/shop/modifier-picker";
import { chooseModifiers, type ModifierSelection } from "@/lib/modifiers";
import { rupiah } from "@/lib/format";
import { productFeeLabel } from "@/lib/fees";
import { useStore } from "@/lib/store";
import { taxBadge } from "@/lib/tax";
import type { Product } from "@/lib/types";

export function ModifierModal({ product, initial, confirmLabel, onConfirm, onClose }: { product: Product; initial?: ModifierSelection; confirmLabel: string; onConfirm: (selection: ModifierSelection) => void; onClose: () => void }) {
  const { restaurants } = useStore();
  const restaurant = restaurants.find((r) => r.id === product.restaurantId);
  const badge = taxBadge(restaurant);
  const groups = product.modifiers ?? [];
  const [value, setValue] = useState<ModifierSelection>(initial ?? {});
  const [error, setError] = useState<string | null>(null);
  const check = chooseModifiers(groups, value);
  const extra = "error" in check ? 0 : check.extra;
  const submit = () => {
    if ("error" in check) return setError(check.error);
    onConfirm(value);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={product.name}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" data-testid="modifier-confirm" className="btn-primary btn-sm min-h-11" onClick={submit}>{confirmLabel} · {rupiah(product.price + extra)}</button>
        </div>
      }
    >
      <div data-testid="modifier-modal">
        <p className="mb-3 flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-display text-base font-bold tabular-nums">{rupiah(product.price + extra)}</span>
          {badge && <span className="text-[11px] font-semibold text-ink/60">{badge}</span>}
          <span className="text-xs text-ink/60">{productFeeLabel(product, restaurant)}</span>
        </p>

        <ModifierPicker groups={groups} value={value} onChange={(next) => { setValue(next); setError(null); }} idPrefix={`mod-${product.id}`} />
        {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
