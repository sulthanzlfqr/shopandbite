"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";

export function StatsStartSettingsPanel() {
  const { statsStartDate, saveStatsStartDate, notify } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = draft ?? statsStartDate;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveStatsStartDate(value);
      setDraft(null);
      notify("Tanggal mulai statistik disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan tanggal"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-testid="stats-start-settings" className="panel mt-6 max-w-2xl p-5">
      <p className="font-display text-lg font-bold">Mulai hitung statistik</p>
      <p className="mt-1 text-sm text-ink/65">Overview, grafik revenue mingguan, dan Finance cuma menghitung order mulai tanggal ini (zona waktu WIB). Order tes tetap gak dihitung.</p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="stats-start">Tanggal mulai</label>
          <input id="stats-start" type="date" className="input min-h-11 w-auto" value={value} onChange={(e) => { setError(null); setDraft(e.target.value); }} />
        </div>
        <button type="button" className="btn-primary btn-sm min-h-11" onClick={save} disabled={busy || draft === null || draft === statsStartDate}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null} Simpan
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
