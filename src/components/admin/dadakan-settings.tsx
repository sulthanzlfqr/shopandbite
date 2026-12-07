"use client";

import { useState } from "react";
import { Loader2, Rocket, Save, Zap } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import { apiFetch, errorMessage } from "@/lib/api";
import { DADAKAN_LIMITS } from "@/lib/dadakan";
import { PRIORITAS_LIMITS } from "@/lib/prioritas";
import { numberError } from "@/lib/number-input";
import { useStore } from "@/lib/store";

export type NumberField<K extends string> = { key: K; label: string; hint: string; min: number; max: number; currency?: boolean };

type Draft<K extends string> = { toggle: boolean; values: Record<K, number | null> };

export function SettingsNumberPanel<K extends string>({
  icon,
  title,
  description,
  toggleLabel,
  toggle,
  values,
  fields,
  ready,
  bodyKey,
  toggleKey,
  savedMessage,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  toggleLabel: string;
  toggle: boolean;
  values: Record<K, number>;
  fields: NumberField<K>[];
  ready: boolean;
  bodyKey: string;
  toggleKey: string;
  savedMessage: string;
}) {
  const { notify } = useStore();
  const [draft, setDraft] = useState<Draft<K> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<K, string>>>({});
  const value: Draft<K> = draft ?? { toggle, values: { ...values } };

  const update = (patch: Partial<Draft<K>>) => {
    setError(null);
    setDraft({ ...value, ...patch, values: { ...value.values, ...(patch.values ?? {}) } });
  };

  const save = async () => {
    if (!draft) return;
    const errors: Partial<Record<K, string>> = {};
    for (const f of fields) {
      const message = numberError(draft.values[f.key], { min: f.min, max: f.max }, f.currency);
      if (message) errors[f.key] = message;
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/payment-settings", "PATCH", { [bodyKey]: { [toggleKey]: draft.toggle, ...draft.values } });
      setDraft(null);
      notify(savedMessage);
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5">
      <p className="flex items-center gap-2 font-display text-lg font-bold">{icon} {title}</p>
      <p className="mt-1 text-sm text-ink/65">{description}</p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={value.toggle} disabled={!ready} onChange={(e) => update({ toggle: e.target.checked })} />
        {toggleLabel}
      </label>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={`${bodyKey}-${f.key}`}>{f.label}</label>
            <NumberInput
              id={`${bodyKey}-${f.key}`}
              currency={f.currency}
              min={f.min}
              max={f.max}
              value={value.values[f.key]}
              disabled={!ready}
              error={fieldErrors[f.key]}
              onValueChange={(n) => update({ values: { [f.key]: n } as Record<K, number | null> })}
            />
            <p className="mt-1 text-xs text-ink/55">{f.hint}</p>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <button type="button" className="btn-primary btn-sm mt-4 min-h-11" onClick={save} disabled={draft === null || saving}>
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
      </button>
    </section>
  );
}

const FIELDS: NumberField<keyof typeof DADAKAN_LIMITS>[] = [
  { key: "minLeadHours", label: "Jeda minimal (jam)", hint: "Tanggal paling cepat yang bisa dipilih dihitung dari sekarang ditambah jeda ini.", ...DADAKAN_LIMITS.minLeadHours },
  { key: "maxDaysAhead", label: "Maksimal hari ke depan", hint: "Customer bisa pilih tanggal sampai sekian hari dari hari ini.", ...DADAKAN_LIMITS.maxDaysAhead },
  { key: "confirmHours", label: "Batas konfirmasi (jam)", hint: "Kalau admin belum terima atau tolak sampai batas ini, order otomatis dibatalkan.", ...DADAKAN_LIMITS.confirmHours },
];

export function DadakanSettingsPanel() {
  const { paymentSettings, paymentSettingsReady } = useStore();
  const d = paymentSettings.dadakan;
  return (
    <SettingsNumberPanel
      key={JSON.stringify(d)}
      icon={<Zap className="size-4 text-pink-deep" />}
      title="Order dadakan"
      description="Customer bisa pesan tanpa ikut batch dengan milih tanggal belanja sendiri. Admin terima atau tolak dulu sebelum customer bayar."
      toggleLabel="Terima order dadakan"
      toggle={d.acceptDadakan}
      values={{ minLeadHours: d.minLeadHours, maxDaysAhead: d.maxDaysAhead, confirmHours: d.confirmHours }}
      fields={FIELDS}
      ready={paymentSettingsReady}
      bodyKey="dadakan"
      toggleKey="acceptDadakan"
      savedMessage="Pengaturan order dadakan disimpan"
    />
  );
}

const PRIORITAS_FIELDS: NumberField<keyof typeof PRIORITAS_LIMITS>[] = [
  { key: "fee", label: "Biaya prioritas per order", hint: "Ditagih terpisah dari biaya jasa dan gak kepotong voucher.", currency: true, ...PRIORITAS_LIMITS.fee },
  { key: "minLeadHours", label: "Jeda minimal (jam)", hint: "Jam antar paling cepat dihitung dari sekarang ditambah jeda ini.", ...PRIORITAS_LIMITS.minLeadHours },
  { key: "maxDaysAhead", label: "Maksimal hari ke depan", hint: "Customer bisa pilih jam antar sampai sekian hari dari hari ini.", ...PRIORITAS_LIMITS.maxDaysAhead },
  { key: "confirmMinutes", label: "Batas konfirmasi (menit)", hint: "Kalau admin belum terima atau tolak sampai batas ini, order otomatis dibatalkan.", ...PRIORITAS_LIMITS.confirmMinutes },
];

export function PrioritasSettingsPanel() {
  const { paymentSettings, paymentSettingsReady } = useStore();
  const p = paymentSettings.prioritas;
  return (
    <SettingsNumberPanel
      key={JSON.stringify(p)}
      icon={<Rocket className="size-4 text-pink-deep" />}
      title="Order prioritas"
      description="Customer pilih jam paling lambat sampai. Resto harus buka sebelum jam itu, admin terima atau tolak dulu sebelum customer bayar."
      toggleLabel="Terima order prioritas"
      toggle={p.acceptPrioritas}
      values={{ fee: p.fee, minLeadHours: p.minLeadHours, maxDaysAhead: p.maxDaysAhead, confirmMinutes: p.confirmMinutes }}
      fields={PRIORITAS_FIELDS}
      ready={paymentSettingsReady}
      bodyKey="prioritas"
      toggleKey="acceptPrioritas"
      savedMessage="Pengaturan order prioritas disimpan"
    />
  );
}
