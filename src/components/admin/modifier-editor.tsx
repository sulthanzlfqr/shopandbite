"use client";

import { Plus, Trash2 } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import type { ModifierGroup } from "@/lib/types";

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

export function ModifierEditor({ value, onChange }: { value: ModifierGroup[]; onChange: (next: ModifierGroup[]) => void }) {
  const set = (i: number, patch: Partial<ModifierGroup>) => onChange(value.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  const remove = (i: number) => {
    const gone = value[i].id;
    onChange(value.filter((_, j) => j !== i).map((g) => (g.showWhen?.groupId === gone ? { ...g, showWhen: null } : g)));
  };
  return (
    <div className="space-y-3">
      {value.map((g, i) => {
        const parents = value.filter((p) => p.id !== g.id);
        return (
          <div key={g.id} className="rounded-lg border-2 border-ink bg-cream p-3">
            <div className="flex gap-2">
              <input className="input min-h-11 flex-1" aria-label="Nama grup varian" placeholder="Nama grup, mis. Suhu" value={g.name} maxLength={40} onChange={(e) => set(i, { name: e.target.value })} />
              <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label={`Hapus grup ${g.name || ""}`} onClick={() => remove(i)}><Trash2 className="size-4" /></button>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={g.required} onChange={(e) => set(i, { required: e.target.checked })} /> Wajib dipilih</label>
              <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-[#F28AB8]" checked={g.multi} onChange={(e) => set(i, { multi: e.target.checked })} /> Bisa pilih lebih dari satu</label>
            </div>
            <ul className="mt-2 space-y-2">
              {g.options.map((o, k) => (
                <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_110px_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_130px_auto]">
                  <input className="input min-h-11" aria-label="Nama pilihan" placeholder="Pilihan, mis. Dingin" value={o.name} maxLength={40} onChange={(e) => set(i, { options: g.options.map((x, m) => (m === k ? { ...x, name: e.target.value } : x)) })} />
                  <NumberInput currency required={false} showError={false} aria-label="Harga tambahan" placeholder="0" value={o.price} onValueChange={(n) => set(i, { options: g.options.map((x, m) => (m === k ? { ...x, price: n ?? 0 } : x)) })} />
                  <button type="button" className="btn-ghost btn-sm min-h-11 min-w-11" aria-label={`Hapus pilihan ${o.name || ""}`} onClick={() => set(i, { options: g.options.filter((_, m) => m !== k) })}><Trash2 className="size-4" /></button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn-ghost btn-sm mt-2 min-h-11" onClick={() => set(i, { options: [...g.options, { id: uid("o"), name: "", price: 0 }] })}><Plus className="size-4" /> Tambah pilihan</button>
            {parents.length > 0 && (
              <div className="mt-2">
                <label className="label text-xs" htmlFor={`sw-${g.id}`}>Tampil cuma kalau dipilih</label>
                <select
                  id={`sw-${g.id}`}
                  className="input min-h-11 text-sm"
                  value={g.showWhen ? `${g.showWhen.groupId}::${g.showWhen.optionId}` : ""}
                  onChange={(e) => {
                    const [groupId, optionId] = e.target.value.split("::");
                    set(i, { showWhen: groupId && optionId ? { groupId, optionId } : null });
                  }}
                >
                  <option value="">Selalu tampil</option>
                  {parents.flatMap((p) => p.options.map((o) => <option key={`${p.id}-${o.id}`} value={`${p.id}::${o.id}`}>{p.name || "Grup"}: {o.name || "Pilihan"}</option>))}
                </select>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => onChange([...value, { id: uid("g"), name: "", required: false, multi: false, options: [{ id: uid("o"), name: "", price: 0 }], showWhen: null }])}>
        <Plus className="size-4" /> Tambah grup varian
      </button>
    </div>
  );
}
