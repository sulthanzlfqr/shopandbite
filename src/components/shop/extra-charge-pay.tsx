"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, ImagePlus } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { BankTile } from "@/components/payment-picker";
import { chargeCanUpload, MAX_CHARGE_UPLOADS } from "@/lib/extra-charges";
import { bankOwner, cn, rupiah } from "@/lib/format";
import { CHARGE_STATUS_LABEL, chargesOf } from "@/lib/price-adjust";
import { PROOF_COPY, sentAtText } from "@/lib/proof/upload-flow";
import { ProofPicker } from "@/components/shop/proof-picker";
import { useStore } from "@/lib/store";
import type { ExtraCharge, Order } from "@/lib/types";
import { useWaLink } from "@/lib/use-wa";

function ChargeUpload({ order, charge }: { order: Order; charge: ExtraCharge }) {
  const { uploadChargeProof, notify } = useStore();
  return (
    <div data-testid="charge-proof" className="mt-3 rounded-lg border-[3px] border-pink-deep bg-cream/60 p-3">
      <p className="flex items-center gap-2 font-display font-bold"><ImagePlus className="size-4 text-pink-deep" /> {PROOF_COPY.chargeTitle}</p>
      <p className="mt-1 text-sm">{PROOF_COPY.chargeBody}</p>
      <ProofPicker
        className="mt-3"
        previewAlt="Preview bukti kekurangan bayar"
        hint={<>JPG, PNG, atau WEBP · maks 5 MB · sisa {MAX_CHARGE_UPLOADS - (charge.uploads ?? 0)} kali kirim · dicek otomatis dengan bantuan AI (Google Gemini)</>}
        onSend={(file, onProgress) => uploadChargeProof(order.id, charge.id, file, onProgress)}
        onSent={() => notify("Bukti kekurangan bayar terkirim, tunggu verifikasi admin ya")}
      />
    </div>
  );
}

export function ExtraChargePay({ order, className }: { order: Order; className?: string }) {
  const waHref = useWaLink();
  const { paymentSettings, notify } = useStore();
  const [copied, setCopied] = useState<string | null>(null);
  const charges = chargesOf(order);
  if (!charges.length || order.status === "cancelled") return null;
  const unpaid = charges.filter((c) => c.status === "unpaid");
  const outstanding = charges.filter((c) => c.status === "unpaid" || c.status === "submitted");
  const due = unpaid.reduce((s, c) => s + c.amount, 0);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      notify("Gagal nyalin, salin manual ya");
    }
  };

  return (
    <section className={cn("rounded-xl border-2 border-ink p-4 shadow-hard-sm", outstanding.length ? "bg-yellow" : "bg-green/25", className)}>
      <p className="font-display text-lg font-bold">{due > 0 ? `Ada kekurangan bayar ${rupiah(due)}` : outstanding.length ? "Bukti kekurangan bayar lagi dicek" : "Kekurangan bayar beres"}</p>
      {due > 0 && <p className="mt-1 text-sm">Varian pengganti lebih mahal dari pesananmu. Pesanan tetap diproses, tinggal transfer kekurangannya ke salah satu rekening di bawah, lalu upload buktinya.</p>}
      {due > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {paymentSettings.bankAccounts.map((b) => (
            <div key={b.code} className="flex items-center gap-3 rounded-lg border-2 border-ink bg-paper p-3">
              <BankTile code={b.code} name={b.name} className="h-9 min-w-16" />
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold tracking-wide break-all">{b.accountNumber}</p>
                <p className="text-xs text-ink/70">{bankOwner(b)}</p>
              </div>
              <button type="button" onClick={() => copy(b.accountNumber, b.code)} className="btn-ghost btn-sm min-h-11 shrink-0" aria-label={`Salin nomor ${b.name}`}>
                {copied === b.code ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
          ))}
          {paymentSettings.qrisImageUrl && (
            <details className="rounded-lg border-2 border-ink bg-paper p-3 sm:col-span-2">
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Bayar pakai QRIS</summary>
              <FoodImage src={paymentSettings.qrisImageUrl} alt="QRIS Shop and Bite" label="" className="mx-auto mt-2 aspect-square w-full max-w-60" />
            </details>
          )}
        </div>
      )}
      <ul className="mt-3 space-y-3">
        {charges.map((c) => (
          <li key={c.id} className="rounded-lg border-2 border-ink bg-paper p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-lg font-bold tabular-nums">{rupiah(c.amount)}</p>
                <p className="text-xs text-ink/70">{c.reason}</p>
              </div>
              <span className="inline-flex rounded-full border-2 border-ink bg-cream px-2 py-0.5 text-[11px] font-bold">{CHARGE_STATUS_LABEL[c.status]}</span>
            </div>
            {c.proof && c.status === "submitted" && (
              <div data-testid="charge-proof-sent" className="mt-2 flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-green-deep" />
                <div><p className="font-semibold">{PROOF_COPY.sent}</p><p className="text-ink/70">{sentAtText(c.proof.uploadedAt)}</p></div>
              </div>
            )}
            {c.rejection && c.status === "unpaid" && (
              <p className="mt-2 flex items-start gap-2 rounded-md bg-red-100 px-3 py-2 text-sm font-semibold">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Bukti ditolak admin: {c.rejection.reason}
              </p>
            )}
            {c.status === "waived" && <p className="mt-2 text-sm">Tagihan ini dibebaskan admin{c.note ? `: ${c.note}` : ""}.</p>}
            {chargeCanUpload(order, c) && <ChargeUpload order={order} charge={c} />}
            {c.status === "unpaid" && (c.uploads ?? 0) >= MAX_CHARGE_UPLOADS && (
              <a href={waHref("c-extra-charge", order, { nominal: rupiah(c.amount) })} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold underline underline-offset-4">
                Kirim bukti lewat WhatsApp
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
