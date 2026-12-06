"use client";

import { cn, rupiah } from "@/lib/format";
import { visibleGroups, type ModifierSelection } from "@/lib/modifiers";
import type { ModifierGroup } from "@/lib/types";

export function pruneSelection(groups: ModifierGroup[], selection: ModifierSelection): ModifierSelection {
  let current = selection;
  for (let i = 0; i < groups.length; i++) {
    const shown = new Set(visibleGroups(groups, current).map((g) => g.id));
    const next = Object.fromEntries(Object.entries(current).filter(([k, v]) => shown.has(k) && v.length));
    if (Object.keys(next).length === Object.keys(current).length) return next;
    current = next;
  }
  return current;
}

export function ModifierPicker({ groups, value, onChange, idPrefix }: { groups: ModifierGroup[]; value: ModifierSelection; onChange: (next: ModifierSelection) => void; idPrefix: string }) {
  const shown = visibleGroups(groups, value);
  const toggle = (g: ModifierGroup, optionId: string) => {
    const current = value[g.id] ?? [];
    const picked = g.multi ? (current.includes(optionId) ? current.filter((x) => x !== optionId) : [...current, optionId]) : current.includes(optionId) && !g.required ? [] : [optionId];
    onChange(pruneSelection(groups, { ...value, [g.id]: picked }));
  };
  return (
    <div className="space-y-3">
      {shown.map((g) => (
        <fieldset key={g.id}>
          <legend className="text-xs font-bold">
            {g.name} <span className="font-medium text-ink/60">{g.required ? "· wajib" : "· opsional"}{g.multi ? " · bisa lebih dari satu" : ""}</span>
          </legend>
          <div className="mt-1.5 flex flex-wrap gap-2" role={g.multi ? "group" : "radiogroup"} aria-label={g.name}>
            {g.options.map((o) => {
              const on = (value[g.id] ?? []).includes(o.id);
              return (
                <button
                  key={o.id}
                  id={`${idPrefix}-${g.id}-${o.id}`}
                  type="button"
                  role={g.multi ? "checkbox" : "radio"}
                  aria-checked={on}
                  onClick={() => toggle(g, o.id)}
                  className={cn("min-h-11 rounded-full border-2 border-ink px-3 text-sm font-semibold", on ? "bg-pink shadow-hard-sm" : "bg-paper")}
                >
                  {o.name}
                  {o.price > 0 && <span className="ml-1 text-xs text-ink/70">+{rupiah(o.price)}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
