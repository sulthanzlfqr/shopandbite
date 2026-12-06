"use client";

import { useState } from "react";
import { Loader2, Save, Zap } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/api";
import { DADAKAN_LIMITS } from "@/lib/dadakan";
import { useStore } from "@/lib/store";
import type { DadakanSettings } from "@/lib/types";

const FIELDS: { key: keyof typeof DADAKAN_LIMITS; label: string; hint: string }[] = [
  { key: "minLeadHours", label: "Jeda minimal (jam)", hint: "Tanggal paling cepat yang bisa dipilih dihitung dari sekarang ditambah jeda ini." },
  { key: "maxDaysAhead", label: "Maksimal hari ke depan", hint: "Customer bisa pilih tanggal sampai sekian hari dari hari ini." },
  { key: "confirmHours", label: "Batas konfirmasi (jam)", hint: "Kalau admin belum terima atau tolak sampai batas ini, order otomatis dibatalkan." },
];

export function DadakanSettingsPanel() {
  const { paymentSettings, paymentSettingsReady, notify } = useStore();
  const [draft, setDraft] = useState<DadakanSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = draft ?? paymentSettings.dadakan;

  const update = (patch: Partial<DadakanSettings>) => {
    setError(null);
    setDraft({ ...value, ...patch });
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/payment-settings", "PATCH", { dadakan: draft });
      setDraft(null);
      notify("Pengaturan order dadakan disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5">
      <p className="flex items-center gap-2 font-display text-lg font-bold"><Zap className="size-4 text-pink-deep" /> Order dadakan</p>
      <p className="mt-1 text-sm text-ink/65">Customer bisa pesan tanpa ikut batch dengan milih tanggal belanja sendiri. Admin terima atau tolak dulu sebelum customer bayar.</p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={value.acceptDadakan} disabled={!paymentSettingsReady} onChange={(e) => update({ acceptDadakan: e.target.checked })} />
        Terima order dadakan
      </label>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={`dadakan-${f.key}`}>{f.label}</label>
            <input
              id={`dadakan-${f.key}`}
              type="number"
              className="input"
              min={DADAKAN_LIMITS[f.key].min}
              max={DADAKAN_LIMITS[f.key].max}
              step={1}
              value={value[f.key]}
              disabled={!paymentSettingsReady}
              onChange={(e) => update({ [f.key]: Number(e.target.value) })}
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
