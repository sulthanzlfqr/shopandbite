"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import { apiFetch, errorMessage } from "@/lib/api";
import { numberError } from "@/lib/number-input";
import { AUTO_COMPLETE_LIMITS } from "@/lib/order-complete";
import { useStore } from "@/lib/store";

export function OrderCompleteSettingsPanel() {
  const { paymentSettings, paymentSettingsReady, notify } = useStore();
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = draft === undefined ? paymentSettings.autoCompleteDays : draft;

  const save = async () => {
    const problem = numberError(value, AUTO_COMPLETE_LIMITS);
    if (problem || value === null) return setError(problem ?? "Isi jumlah hari.");
    setSaving(true);
    try {
      await apiFetch("/api/admin/payment-settings", "PATCH", { autoCompleteDays: value });
      setDraft(undefined);
      notify("Pengaturan otomatis selesai disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  const runNow = async () => {
    setRunning(true);
    try {
      const res = await apiFetch<{ completed: string[] }>("/api/admin/orders/auto-complete", "POST");
      notify(res.completed.length ? `${res.completed.length} pesanan diselesaikan otomatis` : "Belum ada pesanan yang lewat batas");
    } catch (err) {
      notify(errorMessage(err, "Gagal menjalankan otomatis selesai"));
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5" data-testid="auto-complete-settings">
      <p className="flex items-center gap-2 font-display text-lg font-bold"><CheckCircle2 className="size-5 text-pink-deep" /> Pesanan selesai otomatis</p>
      <p className="mt-1 text-sm text-ink/65">Pesanan yang udah dikirim (atau siap diambil) otomatis jadi selesai kalau customer gak menekan &quot;Pesanan selesai&quot; sampai batas ini.</p>
      <label className="label mt-4" htmlFor="auto-complete-days">Otomatis selesai setelah (hari)</label>
      <div className="max-w-40">
        <NumberInput id="auto-complete-days" value={value} min={AUTO_COMPLETE_LIMITS.min} max={AUTO_COMPLETE_LIMITS.max} onValueChange={(v) => { setDraft(v); setError(null); }} />
      </div>
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary btn-sm min-h-11" onClick={save} disabled={!paymentSettingsReady || draft === undefined || saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
        </button>
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={runNow} disabled={running}>
          {running && <Loader2 className="size-4 animate-spin" />} Selesaikan yang lewat batas sekarang
        </button>
      </div>
    </section>
  );
}
