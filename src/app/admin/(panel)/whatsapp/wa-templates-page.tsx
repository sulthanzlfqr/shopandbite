"use client";

import { useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { PageHeader } from "@/components/admin/admin-shell";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useNowMs } from "@/lib/use-mounted";
import { renderMessage, sampleVars, templateDef, templateText, WA_PICKUP_LIMIT, WA_PLACEHOLDERS, WA_TEMPLATE_LIMITS, WA_TEMPLATES, type WaAudience, type WaTemplateId } from "@/lib/wa-templates";

const GROUPS: { audience: WaAudience; title: string; note: string }[] = [
  { audience: "admin", title: "Admin → Customer", note: "Dipakai tombol Kirim WA ke customer dan tombol cepat Kabari customer. Tanda tangan admin otomatis ditambahkan kalau gak ada." },
  { audience: "customer", title: "Customer → Admin", note: "Dipakai tombol WA di website customer, data pesanan otomatis terisi." },
];

export default function WaTemplatesPage() {
  const { paymentSettings, paymentSettingsReady, saveWaSettings, notify } = useStore();
  const nowMs = useNowMs();
  const [drafts, setDrafts] = useState<Partial<Record<WaTemplateId, string>>>({});
  const [pickup, setPickup] = useState<string | null>(null);
  const [open, setOpen] = useState<WaTemplateId | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valueOf = (id: WaTemplateId) => drafts[id] ?? templateText(id, paymentSettings);
  const pickupValue = pickup ?? paymentSettings.waPickupInfo;
  const dirty = Object.keys(drafts).length > 0 || pickup !== null;
  const sample = sampleVars(nowMs || Date.parse("2026-12-19T09:00:00+07:00"), paymentSettings);

  const save = async () => {
    setError(null);
    for (const t of WA_TEMPLATES) {
      const v = valueOf(t.id).trim();
      if (v.length < WA_TEMPLATE_LIMITS.min || v.length > WA_TEMPLATE_LIMITS.max) return setError(`Template ${t.label} harus ${WA_TEMPLATE_LIMITS.min}–${WA_TEMPLATE_LIMITS.max} karakter.`);
    }
    setSaving(true);
    try {
      const waTemplates = Object.fromEntries(WA_TEMPLATES.map((t) => [t.id, valueOf(t.id).trim()]));
      await saveWaSettings({ waTemplates, ...(pickup !== null ? { waPickupInfo: pickup.trim() } : {}) });
      setDrafts({});
      setPickup(null);
      notify("Template WhatsApp disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan template."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        kicker="Pengaturan"
        title="Template WhatsApp"
        actions={
          <button type="button" data-testid="wa-templates-save" className="btn-primary min-h-11" onClick={save} disabled={!dirty || saving || !paymentSettingsReady}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan semua
          </button>
        }
      />
      {error && <p className="mb-4 rounded-md border-2 border-ink bg-red-100 px-3 py-2 text-sm font-semibold text-red-800">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-8">
          <section className="panel p-5">
            <label htmlFor="wa-pickup" className="font-display text-lg font-bold">Info lokasi & jam pengambilan</label>
            <p className="mt-1 text-sm text-ink/65">Mengisi {"{alamat}"} untuk pesanan ambil sendiri (template Siap diambil).</p>
            <textarea id="wa-pickup" className="input mt-2 min-h-20" maxLength={WA_PICKUP_LIMIT} value={pickupValue} disabled={!paymentSettingsReady} onChange={(e) => setPickup(e.target.value)} placeholder="Contoh: Jl. Cilaki No. 9 Bandung, jam 16.00–19.00" />
          </section>
          {GROUPS.map((g) => (
            <section key={g.audience}>
              <h2 className="font-display text-2xl font-bold">{g.title}</h2>
              <p className="mt-1 text-sm text-ink/65">{g.note}</p>
              <ul className="mt-3 space-y-3">
                {WA_TEMPLATES.filter((t) => t.audience === g.audience).map((t) => {
                  const value = valueOf(t.id);
                  const custom = value.trim() !== templateDef(t.id).text;
                  const expanded = open === t.id;
                  return (
                    <li key={t.id} data-testid="wa-template-card" data-template={t.id} className={cn("panel p-4", drafts[t.id] !== undefined && "ring-2 ring-pink-deep")}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(expanded ? null : t.id)} aria-expanded={expanded}>
                        <span className="font-display text-lg font-bold">{t.label}</span>
                        <span className="text-xs font-semibold text-ink/60">{custom ? "Diubah" : "Default"}</span>
                      </button>
                      {expanded && (
                        <div className="mt-3 grid gap-4 md:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`tpl-${t.id}`}>Isi template</label>
                            <textarea id={`tpl-${t.id}`} className="input min-h-64 font-mono text-[13px] leading-relaxed" maxLength={WA_TEMPLATE_LIMITS.max} value={value} disabled={!paymentSettingsReady} onChange={(e) => setDrafts((d) => ({ ...d, [t.id]: e.target.value }))} />
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="text-xs text-ink/55">{value.length}/{WA_TEMPLATE_LIMITS.max}</span>
                              <button type="button" className="btn-ghost btn-sm min-h-9" disabled={!custom} onClick={() => setDrafts((d) => ({ ...d, [t.id]: templateDef(t.id).text }))}>
                                <RotateCcw className="size-3.5" /> Kembalikan ke default
                              </button>
                            </div>
                          </div>
                          <div>
                            <p className="label">Preview (contoh data)</p>
                            <pre data-testid="wa-template-preview" className="min-h-64 whitespace-pre-wrap rounded-md border-2 border-ink bg-green/15 p-3 font-sans text-sm">{renderMessage(t.id, sample, { waTemplates: { [t.id]: value } })}</pre>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <aside className="panel h-fit p-4 lg:sticky lg:top-6">
          <p className="font-display text-lg font-bold">Placeholder</p>
          <p className="mt-1 text-xs text-ink/60">Kalau datanya kosong, satu baris yang berisi placeholder itu otomatis dibuang.</p>
          <ul className="mt-3 space-y-1.5 text-xs">
            {WA_PLACEHOLDERS.map((p) => (
              <li key={p.key}>
                <code className="rounded bg-yellow-soft px-1 font-bold">{`{${p.key}}`}</code> <span className="text-ink/70">{p.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink/60">Format WA: *tebal*, baris kosong antar bagian, emoji secukupnya.</p>
        </aside>
      </div>
    </>
  );
}
