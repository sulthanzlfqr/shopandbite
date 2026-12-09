"use client";

import { useState } from "react";
import { Loader2, Percent, Save } from "lucide-react";
import { NumberInput } from "@/components/number-input";
import { apiFetch, errorMessage } from "@/lib/api";
import { numberError } from "@/lib/number-input";
import { PRICING_LIMITS } from "@/lib/payment-settings";
import { useStore } from "@/lib/store";
import type { TaxRounding } from "@/lib/types";

function PricingForm({ drinkFee, taxRounding, ready }: { drinkFee: number; taxRounding: TaxRounding; ready: boolean }) {
  const { notify } = useStore();
  const [fee, setFee] = useState<number | null>(drinkFee);
  const [rounding, setRounding] = useState<TaxRounding>(taxRounding);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = fee !== drinkFee || rounding !== taxRounding;

  const save = async () => {
    const problem = numberError(fee, PRICING_LIMITS.drinkFee, true);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/admin/payment-settings", "PATCH", { pricing: { drinkFee: fee, taxRounding: rounding } });
      notify("Pengaturan biaya jasa minuman & PPN disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5" data-testid="pricing-settings">
      <p className="flex items-center gap-2 font-display text-lg font-bold"><Percent className="size-4 text-pink-deep" /> Biaya jasa minuman & PPN</p>
      <p className="mt-1 text-sm text-ink/65">Biaya jasa minuman dipakai minuman yang gak punya grup biaya jasa atau override. PPN cuma ditagih di resto yang harga menunya ditandai belum termasuk PPN.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="pricing-drink">Biaya jasa minuman per cup</label>
          <NumberInput id="pricing-drink" currency min={PRICING_LIMITS.drinkFee.min} max={PRICING_LIMITS.drinkFee.max} value={fee} disabled={!ready} onValueChange={(n) => { setFee(n); setError(null); }} />
        </div>
        <div>
          <label className="label" htmlFor="pricing-rounding">Pembulatan PPN</label>
          <select id="pricing-rounding" className="input" value={rounding} disabled={!ready} onChange={(e) => setRounding(e.target.value === "1" ? 1 : 100)}>
            <option value={100}>Ke atas ke Rp100 terdekat</option>
            <option value={1}>Ke atas ke Rp1</option>
          </select>
          <p className="mt-1 text-xs text-ink/55">Contoh 11% dari Rp93.000 = Rp10.230, dibulatkan jadi Rp10.300.</p>
        </div>
      </div>
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <button type="button" className="btn-primary btn-sm mt-4 min-h-11" onClick={save} disabled={!dirty || saving || !ready}>
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
      </button>
    </section>
  );
}

export function PricingSettingsPanel() {
  const { paymentSettings, paymentSettingsReady } = useStore();
  const p = paymentSettings.pricing;
  return <PricingForm key={`${p.drinkFee}-${p.taxRounding}-${paymentSettingsReady}`} drinkFee={p.drinkFee} taxRounding={p.taxRounding} ready={paymentSettingsReady} />;
}
