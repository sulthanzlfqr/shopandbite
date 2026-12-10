"use client";

import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/admin/admin-shell";
import { NotificationSettings } from "@/components/admin/notification-settings";
import { PricingSettingsPanel } from "@/components/admin/pricing-settings";

import { AntriSettingsPanel } from "@/components/admin/antri-settings";
import { OrderCompleteSettingsPanel } from "@/components/admin/order-complete-settings";
import { DadakanSettingsPanel, PrioritasSettingsPanel } from "@/components/admin/dadakan-settings";
import { useStore } from "@/lib/store";
import { TestOrdersSettingsPanel } from "@/components/admin/test-order-tools";
import { StatsStartSettingsPanel } from "@/components/admin/stats-settings";
import { SystemHealthPanel } from "@/components/admin/system-health";

export default function SettingsPage() {
  const { paymentRecipientNames, savePaymentRecipients, notify } = useStore();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const names = draft ?? (paymentRecipientNames.length ? paymentRecipientNames : [""]);

  const update = (list: string[]) => {
    setError(null);
    setDraft(list);
  };

  const save = () => {
    const clean = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
    if (clean.some((n) => n.replace(/[^a-z0-9]/gi, "").length < 3)) return setError("Tiap nama minimal 3 huruf atau angka.");
    if (clean.length > 20) return setError("Maksimal 20 nama.");
    savePaymentRecipients(clean);
    setDraft(null);
    notify("Nama penerima disimpan");
  };

  return (
    <>
      <PageHeader kicker="Pengaturan" title="Settings" />
      <section className="panel max-w-2xl p-5">
        <p className="font-display text-lg font-bold">Nama penerima pembayaran</p>
        <p className="mt-1 text-sm text-ink/65">
          Nama merchant atau pemilik rekening yang muncul di bukti bayar (GoPay Merchant, DANA Bisnis, rekening bank). Dipakai buat pra-cek otomatis: nama di bukti harus cocok (boleh sebagian) dengan salah satu nama ini.
        </p>
        <ul className="mt-4 space-y-2">
          {names.map((n, i) => (
            <li key={i} className="flex gap-2">
              <input
                className="input"
                value={n}
                maxLength={80}
                aria-label={`Nama penerima ${i + 1}`}
                placeholder="SHOP AND BITE"
                onChange={(e) => update(names.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <button type="button" aria-label={`Hapus nama ${i + 1}`} onClick={() => update(names.filter((_, j) => j !== i))} className="grid size-12 shrink-0 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => update([...names, ""])}>
            <Plus className="size-4" /> Tambah nama
          </button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={save} disabled={draft === null}>
            <Save className="size-4" /> Simpan
          </button>
        </div>
      </section>
      <DadakanSettingsPanel />
      <PrioritasSettingsPanel />
      <PricingSettingsPanel />
      <OrderCompleteSettingsPanel />
      <AntriSettingsPanel />
      <NotificationSettings />
      <StatsStartSettingsPanel />
      <TestOrdersSettingsPanel />
      <SystemHealthPanel />
    </>
  );
}
