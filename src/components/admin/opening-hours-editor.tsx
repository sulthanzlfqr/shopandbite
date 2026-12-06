"use client";

import { Copy, ExternalLink, Trash2 } from "lucide-react";
import { cn } from "@/lib/format";
import { DAY_KEYS, DAY_LABEL, emptyHours, sameAllDays, type DayKey, type OpeningHours } from "@/lib/opening-hours";

export function mapsSearchUrl(name: string, location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${location}`.trim())}`;
}

export function OpeningHoursEditor({
  value,
  onChange,
  mapsQuery,
  error,
}: {
  value: OpeningHours | null;
  onChange: (next: OpeningHours | null) => void;
  mapsQuery: { name: string; location: string };
  error?: string;
}) {
  const setDay = (key: DayKey, patch: Partial<{ open: string; close: string }> | null) => {
    if (!value) return;
    const current = value[key] ?? { open: "09:00", close: "17:00" };
    onChange({ ...value, [key]: patch === null ? null : { ...current, ...patch } });
  };
  const firstOpen = value ? DAY_KEYS.find((k) => value[k]) ?? "mon" : "mon";

  return (
    <fieldset className="rounded-lg border-2 border-ink p-4">
      <legend className="label -ml-1 px-1">Jam buka</legend>
      <p className="text-xs text-ink/60">
        Cek jam buka di Google Maps.{" "}
        {mapsQuery.name.trim() && (
          <a href={mapsSearchUrl(mapsQuery.name, mapsQuery.location)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-4">
            Buka Google Maps <ExternalLink className="size-3" />
          </a>
        )}
      </p>
      {!value ? (
        <div className="mt-3 rounded-md border-2 border-dashed border-ink/40 p-3 text-sm">
          <p>Jam buka belum diisi. Order prioritas tetap bisa masuk, tapi admin dapat peringatan waktu konfirmasi.</p>
          <button type="button" className="btn-ghost btn-sm mt-2 min-h-11" onClick={() => onChange(emptyHours())}>
            Isi jam buka
          </button>
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {DAY_KEYS.map((key) => {
              const day = value[key];
              return (
                <li key={key} className="grid grid-cols-[72px_1fr] items-center gap-2 sm:grid-cols-[88px_auto_1fr]">
                  <span className="text-sm font-semibold">{DAY_LABEL[key]}</span>
                  <div className="flex overflow-hidden rounded-md border-2 border-ink text-xs font-bold" role="radiogroup" aria-label={`Status ${DAY_LABEL[key]}`}>
                    <button type="button" role="radio" aria-checked={!!day} onClick={() => setDay(key, {})} className={cn("min-h-11 flex-1 px-3", day ? "bg-green" : "bg-paper")}>
                      Buka
                    </button>
                    <button type="button" role="radio" aria-checked={!day} onClick={() => setDay(key, null)} className={cn("min-h-11 flex-1 border-l-2 border-ink px-3", !day ? "bg-ink text-cream" : "bg-paper")}>
                      Tutup
                    </button>
                  </div>
                  {day ? (
                    <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                      <input type="time" step={300} className="input min-h-11 min-w-0 flex-1" aria-label={`Jam buka ${DAY_LABEL[key]}`} value={day.open} onChange={(e) => setDay(key, { open: e.target.value })} />
                      <span className="text-sm">–</span>
                      <input type="time" step={300} className="input min-h-11 min-w-0 flex-1" aria-label={`Jam tutup ${DAY_LABEL[key]}`} value={day.close} onChange={(e) => setDay(key, { close: e.target.value })} />
                    </div>
                  ) : (
                    <span className="col-span-2 text-xs text-ink/55 sm:col-span-1">Tutup seharian</span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => onChange(sameAllDays(value, firstOpen))}>
              <Copy className="size-4" /> Samakan semua hari
            </button>
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => onChange(null)}>
              <Trash2 className="size-4" /> Kosongkan jam buka
            </button>
          </div>
          <p className="mt-1 text-xs text-ink/55">Format 24 jam. &quot;Samakan semua hari&quot; menyalin jam {DAY_LABEL[firstOpen]} ke semua hari.</p>
        </>
      )}
      {error && <p className="mt-2 text-xs font-medium text-red-700">{error}</p>}
    </fieldset>
  );
}
