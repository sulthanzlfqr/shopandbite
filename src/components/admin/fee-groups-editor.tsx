"use client";

import { Plus, Trash2 } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import { FEE_UNITS, MAX_FEE_GROUPS, MAX_FEE_TIERS, tierRangesText, validateFeeGroups } from "@/lib/fees";
import type { FeeGroup, FeeUnit } from "@/lib/types";

export type FeeTierDraft = { minQty: number | null; amount: number | null };
export type FeeGroupDraft = { id: string; name: string; unit: FeeUnit; tiers: FeeTierDraft[] };

export function toDrafts(groups: FeeGroup[] | undefined): FeeGroupDraft[] {
  return (groups ?? []).map((g) => ({ id: g.id, name: g.name, unit: g.unit, tiers: g.tiers.map((t) => ({ minQty: t.minQty, amount: t.amount })) }));
}

export function draftError(draft: FeeGroupDraft) {
  if (!draft.name.trim()) return "Isi nama grup.";
  const qtys = draft.tiers.map((t) => t.minQty);
  if (draft.tiers.some((t) => t.minQty === null || t.amount === null)) return "Isi semua minimal qty dan nominal.";
  if (qtys[0] !== 1) return "Tingkatan pertama harus mulai dari 1.";
  for (let i = 1; i < qtys.length; i++) if ((qtys[i] as number) <= (qtys[i - 1] as number)) return "Minimal qty harus unik dan urut naik.";
  return null;
}

export function draftPreview(draft: FeeGroupDraft) {
  if (draftError(draft)) return null;
  return tierRangesText({ unit: draft.unit, tiers: draft.tiers.map((t) => ({ minQty: t.minQty as number, amount: t.amount as number })) });
}

export function fromDrafts(drafts: FeeGroupDraft[]): FeeGroup[] | { error: string } {
  for (const d of drafts) {
    const problem = draftError(d);
    if (problem) return { error: `${d.name.trim() || "Grup tanpa nama"}: ${problem}` };
  }
  return validateFeeGroups(drafts.map((d) => ({ id: d.id || undefined, name: d.name, unit: d.unit, tiers: d.tiers.map((t) => ({ minQty: t.minQty, amount: t.amount })) })));
}

export function FeeGroupsEditor({ value, onChange, error }: { value: FeeGroupDraft[]; onChange: (next: FeeGroupDraft[]) => void; error?: string | null }) {
  const update = (index: number, patch: Partial<FeeGroupDraft>) => onChange(value.map((g, i) => (i === index ? { ...g, ...patch } : g)));
  const updateTier = (index: number, tierIndex: number, patch: Partial<FeeTierDraft>) => update(index, { tiers: value[index].tiers.map((t, j) => (j === tierIndex ? { ...t, ...patch } : t)) });
  const addGroup = () => onChange([...value, { id: "", name: "", unit: "cup", tiers: [{ minQty: 1, amount: null }] }]);
  const addTier = (index: number) => {
    const tiers = value[index].tiers;
    const last = tiers[tiers.length - 1]?.minQty ?? 0;
    update(index, { tiers: [...tiers, { minQty: last + 1, amount: null }] });
  };
  return (
    <div data-testid="fee-groups-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label mb-0">Grup biaya jasa bertingkat</p>
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={addGroup} disabled={value.length >= MAX_FEE_GROUPS}>
          <Plus className="size-4" /> Tambah grup
        </button>
      </div>
      <p className="mt-1 text-xs text-ink/55">Contoh grup Cup: 1 cup Rp15.000, mulai 4 cup Rp10.000. Tarif dihitung dari total qty semua menu di grup yang sama dalam satu order, dan semua item di grup kena tarif itu.</p>
      {value.length === 0 && <p className="mt-2 text-xs text-ink/55">Belum ada grup. Menu tanpa grup tetap pakai aturan biaya jasa di atas.</p>}
      <ul className="mt-3 space-y-3">
        {value.map((g, i) => {
          const problem = draftError(g);
          return (
            <li key={i} className="rounded-md border-2 border-ink/30 bg-paper p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
                <div>
                  <label className="label" htmlFor={`fg-name-${i}`}>Nama grup</label>
                  <input id={`fg-name-${i}`} className="input" value={g.name} maxLength={40} placeholder="Cup, Botol liter, Box" onChange={(e) => update(i, { name: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor={`fg-unit-${i}`}>Satuan</label>
                  <select id={`fg-unit-${i}`} className="input" value={g.unit} onChange={(e) => update(i, { unit: e.target.value as FeeUnit })}>
                    {FEE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <button type="button" className="grid size-11 place-items-center self-end rounded-md border-2 border-ink/30 text-ink/60 hover:border-ink hover:text-ink" aria-label={`Hapus grup ${g.name || i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {g.tiers.map((t, j) => (
                  <div key={j} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <div>
                      <label className="label text-[11px]" htmlFor={`fg-${i}-min-${j}`}>Mulai qty</label>
                      <NumberInput id={`fg-${i}-min-${j}`} min={1} max={1000} value={t.minQty} disabled={j === 0} showError={false} onValueChange={(n) => updateTier(i, j, { minQty: n })} />
                    </div>
                    <div>
                      <label className="label text-[11px]" htmlFor={`fg-${i}-amt-${j}`}>Biaya jasa per {g.unit}</label>
                      <NumberInput id={`fg-${i}-amt-${j}`} currency min={0} max={10_000_000} value={t.amount} showError={false} onValueChange={(n) => updateTier(i, j, { amount: n })} />
                    </div>
                    <button type="button" className="grid size-11 place-items-center rounded-md text-ink/50 hover:bg-cream hover:text-ink disabled:opacity-30" aria-label={`Hapus tingkatan ${j + 1}`} disabled={j === 0} onClick={() => update(i, { tiers: g.tiers.filter((_, k) => k !== j) })}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button type="button" className="mt-2 min-h-11 text-xs font-semibold underline underline-offset-4 disabled:opacity-40" onClick={() => addTier(i)} disabled={g.tiers.length >= MAX_FEE_TIERS}>
                + Tambah tingkatan
              </button>
              {problem ? (
                <p className="mt-1 text-xs font-medium text-red-700">{problem}</p>
              ) : (
                <p data-testid="fee-tier-preview" className="mt-2 rounded-md bg-pink-soft px-3 py-2 text-xs font-semibold">Pratinjau: {draftPreview(g)}</p>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}

export function TaxFields({ excluded, ratePct, onExcludedChange, onRateChange, error }: { excluded: boolean; ratePct: number | null; onExcludedChange: (v: boolean) => void; onRateChange: (v: number | null) => void; error?: string | null }) {
  return (
    <fieldset className="rounded-lg border-2 border-ink p-4" data-testid="tax-fields">
      <legend className="label -ml-1 px-1">PPN</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" className="size-4 accent-[#F28AB8]" checked={excluded} onChange={(e) => onExcludedChange(e.target.checked)} />
        Harga menu belum termasuk PPN
      </label>
      {excluded && (
        <div className="mt-2 max-w-[200px]">
          <label className="label" htmlFor="rf-tax-rate">Tarif PPN (%)</label>
          <NumberInput id="rf-tax-rate" min={0} max={50} value={ratePct} onValueChange={onRateChange} error={error} />
        </div>
      )}
      <p className="mt-1 text-xs text-ink/55">Kalau dicentang, customer bayar PPN dari harga produk resto ini (gak dari biaya jasa, prioritas, atau ongkir). PPN dibulatkan ke atas sesuai pengaturan di Settings.</p>
    </fieldset>
  );
}
