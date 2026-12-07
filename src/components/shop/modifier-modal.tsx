"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { ModifierPicker } from "@/components/shop/modifier-picker";
import { chooseModifiers, type ModifierSelection } from "@/lib/modifiers";
import { rupiah } from "@/lib/format";
import type { Product } from "@/lib/types";

export function ModifierModal({ product, initial, confirmLabel, onConfirm, onClose }: { product: Product; initial?: ModifierSelection; confirmLabel: string; onConfirm: (selection: ModifierSelection) => void; onClose: () => void }) {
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
        <ModifierPicker groups={groups} value={value} onChange={(next) => { setValue(next); setError(null); }} idPrefix={`mod-${product.id}`} />
        {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
