"use client";

import { useState } from "react";
import { Loader2, Save, Trash2, Users } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import { apiFetch, errorMessage } from "@/lib/api";
import { ANTRI_LIMITS, TEMPLATE_PLACEHOLDERS } from "@/lib/antri";
import { formatDay } from "@/lib/format";
import { numberError } from "@/lib/number-input";
import { useStore } from "@/lib/store";
import type { AntriPrices, AntriSettings } from "@/lib/types";

type Draft = { acceptAntri: boolean; confirmHours: number | null; largeFrom: number | null; prices: Record<keyof AntriPrices, number | null>; holidays: string[]; rejoinMinutes: number | null; reminderTemplate: string; calledTemplate: string };

const PRICE_FIELDS: { key: keyof AntriPrices; label: string }[] = [
  { key: "weekdaySmall", label: "Weekday, rombongan kecil" },
  { key: "weekdayLarge", label: "Weekday, rombongan besar" },
  { key: "weekendSmall", label: "Weekend & tanggal merah, kecil" },
  { key: "weekendLarge", label: "Weekend & tanggal merah, besar" },
];

function toDraft(s: AntriSettings): Draft {
  return { acceptAntri: s.acceptAntri, confirmHours: s.confirmHours, largeFrom: s.largeFrom, prices: { ...s.prices }, holidays: [...s.holidays], rejoinMinutes: s.rejoinMinutes, reminderTemplate: s.reminderTemplate, calledTemplate: s.calledTemplate };
}

function AntriForm({ initial, ready }: { initial: AntriSettings; ready: boolean }) {
  const { notify } = useStore();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [dirty, setDirty] = useState(false);
  const [holiday, setHoliday] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setDirty(true); setError(null); };

  const save = async () => {
    const problems = [
      numberError(d.confirmHours, ANTRI_LIMITS.confirmHours),
      numberError(d.largeFrom, ANTRI_LIMITS.largeFrom),
      numberError(d.rejoinMinutes, ANTRI_LIMITS.rejoinMinutes),
      ...[d.reminderTemplate, d.calledTemplate].map((t) => (t.trim().length < ANTRI_LIMITS.template.min || t.trim().length > ANTRI_LIMITS.template.max ? "template" : null)),
      ...PRICE_FIELDS.map((f) => numberError(d.prices[f.key], ANTRI_LIMITS.price, true)),
    ].filter(Boolean);
    if (problems.length) return setError(`Cek lagi angka yang merah. Template pesan ${ANTRI_LIMITS.template.min}–${ANTRI_LIMITS.template.max} karakter.`);
    setSaving(true);
    try {
      await apiFetch("/api/admin/payment-settings", "PATCH", { antri: { acceptAntri: d.acceptAntri, confirmHours: d.confirmHours, largeFrom: d.largeFrom, prices: d.prices, holidays: d.holidays, rejoinMinutes: d.rejoinMinutes, reminderTemplate: d.reminderTemplate.trim(), calledTemplate: d.calledTemplate.trim() } });
      setDirty(false);
      notify("Pengaturan jasa antri disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  const addHoliday = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(holiday) || d.holidays.includes(holiday)) return;
    set({ holidays: [...d.holidays, holiday].sort() });
    setHoliday("");
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5">
      <p className="flex items-center gap-2 font-display text-lg font-bold"><Users className="size-4 text-pink-deep" /> Jasa antri</p>
      <p className="mt-1 text-sm text-ink/65">Harga dihitung server dari tanggal dan jumlah orang. Weekend = Sabtu, Minggu, dan tanggal merah di bawah.</p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={d.acceptAntri} disabled={!ready} onChange={(e) => set({ acceptAntri: e.target.checked })} /> Terima pesanan jasa antri
      </label>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="antri-confirm">Batas konfirmasi (jam)</label>
          <NumberInput id="antri-confirm" {...ANTRI_LIMITS.confirmHours} value={d.confirmHours} disabled={!ready} onValueChange={(n) => set({ confirmHours: n })} />
        </div>
        <div>
          <label className="label" htmlFor="antri-large">Rombongan besar mulai (orang)</label>
          <NumberInput id="antri-large" {...ANTRI_LIMITS.largeFrom} value={d.largeFrom} disabled={!ready} onValueChange={(n) => set({ largeFrom: n })} />
          <p className="mt-1 text-xs text-ink/55">Default 6, artinya sampai 5 orang pakai harga kecil.</p>
        </div>
        {PRICE_FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={`antri-${f.key}`}>{f.label}</label>
            <NumberInput id={`antri-${f.key}`} currency {...ANTRI_LIMITS.price} value={d.prices[f.key]} disabled={!ready} onValueChange={(n) => set({ prices: { ...d.prices, [f.key]: n } })} />
          </div>
        ))}
      </div>
      <div className="mt-5">
        <p className="label">Tanggal merah</p>
        <div className="flex gap-2">
          <input type="date" className="input min-h-11" aria-label="Tambah tanggal merah" value={holiday} disabled={!ready} onChange={(e) => setHoliday(e.target.value)} />
          <button type="button" className="btn-ghost btn-sm min-h-11 shrink-0" disabled={!holiday} onClick={addHoliday}>Tambah</button>
        </div>
        {d.holidays.length === 0 ? (
          <p className="mt-2 text-sm text-ink/60">Belum ada tanggal merah.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {d.holidays.map((h) => (
              <li key={h} className="flex items-center gap-1 rounded-full border-2 border-ink bg-cream pl-3 text-sm font-semibold">
                {formatDay(h)} {h.slice(0, 4)}
                <button type="button" className="grid min-h-11 min-w-11 place-items-center" aria-label={`Hapus ${h}`} onClick={() => set({ holidays: d.holidays.filter((x) => x !== h) })}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-5 space-y-4">
        <div className="max-w-xs">
          <label className="label" htmlFor="antri-rejoin">Batas minta masuk antrian lagi (menit setelah hangus)</label>
          <NumberInput id="antri-rejoin" {...ANTRI_LIMITS.rejoinMinutes} value={d.rejoinMinutes} disabled={!ready} onValueChange={(n) => set({ rejoinMinutes: n })} />
        </div>
        <div>
          <label className="label" htmlFor="antri-reminder-tpl">Template pengingat 30 menit</label>
          <textarea id="antri-reminder-tpl" className="input min-h-28" maxLength={ANTRI_LIMITS.template.max} value={d.reminderTemplate} disabled={!ready} onChange={(e) => set({ reminderTemplate: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="antri-called-tpl">Template giliran dipanggil</label>
          <textarea id="antri-called-tpl" className="input min-h-28" maxLength={ANTRI_LIMITS.template.max} value={d.calledTemplate} disabled={!ready} onChange={(e) => set({ calledTemplate: e.target.value })} />
        </div>
        <p className="text-xs text-ink/60">Placeholder: {TEMPLATE_PLACEHOLDERS.join(", ")}. {"{jam}"} diisi jam datang customer.</p>
      </div>
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <button type="button" className="btn-primary btn-sm mt-4 min-h-11" onClick={save} disabled={!dirty || saving}>
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
      </button>
    </section>
  );
}

export function AntriSettingsPanel() {
  const { paymentSettings, paymentSettingsReady } = useStore();
  return <AntriForm key={JSON.stringify(paymentSettings.antri) + String(paymentSettingsReady)} initial={paymentSettings.antri} ready={paymentSettingsReady} />;
}
