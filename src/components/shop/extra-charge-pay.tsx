"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ImagePlus, Loader2, Upload } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { BankTile } from "@/components/payment-picker";
import { errorMessage } from "@/lib/api";
import { chargeCanUpload, MAX_CHARGE_UPLOADS } from "@/lib/extra-charges";
import { cn, formatDateTime, rupiah, waLink } from "@/lib/format";
import { CHARGE_STATUS_LABEL, chargesOf } from "@/lib/price-adjust";
import { PROOF_TYPES, MAX_PROOF_SIZE } from "@/lib/proof/rules";
import { useStore } from "@/lib/store";
import type { ExtraCharge, Order } from "@/lib/types";

function ChargeUpload({ order, charge }: { order: Order; charge: ExtraCharge }) {
  const { uploadChargeProof, notify } = useStore();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const choose = (f: File) => {
    setError(null);
    if (!PROOF_TYPES.includes(f.type)) return setError("Format file harus JPG, PNG, atau WEBP.");
    if (f.size > MAX_PROOF_SIZE) return setError("Ukuran file maksimal 5 MB.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadChargeProof(order.id, charge.id, file);
      setFile(null);
      setPreview(null);
      notify("Bukti kekurangan bayar terupload, tunggu verifikasi admin ya");
    } catch (err) {
      setError(errorMessage(err, "Upload gagal. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      {preview && <FoodImage key={preview} src={preview} alt="Preview bukti kekurangan bayar" label="" className="aspect-[4/3] w-full max-w-xs rounded-lg border-2 border-ink" />}
      <div className="flex flex-wrap gap-2">
        <label className={cn(file ? "btn-ghost" : "btn-primary", "btn-sm min-h-11 cursor-pointer", busy && "pointer-events-none opacity-60")}>
          <ImagePlus className="size-4" /> {file ? "Ganti file" : charge.proof ? "Upload ulang" : "Upload bukti transfer"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) choose(f);
            }}
          />
        </label>
        {file && (
          <button type="button" onClick={submit} disabled={busy} className="btn-dark btn-sm min-h-11">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {busy ? "Mengupload..." : "Kirim bukti"}
          </button>
        )}
      </div>
      <p className="text-xs text-ink/50">JPG, PNG, atau WEBP · maks 5 MB · sisa {MAX_CHARGE_UPLOADS - (charge.uploads ?? 0)} kali upload · dicek otomatis dengan bantuan AI (Google Gemini)</p>
      {error && <p className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

export function ExtraChargePay({ order, className }: { order: Order; className?: string }) {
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
                <p className="text-xs text-ink/70">a.n. {b.accountName}</p>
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
            {c.proof && c.status === "submitted" && <p className="mt-2 flex items-center gap-2 text-sm font-semibold"><Check className="size-4 text-green-deep" /> Bukti terupload {formatDateTime(c.proof.uploadedAt)}, tunggu verifikasi admin ya.</p>}
            {c.rejection && c.status === "unpaid" && (
              <p className="mt-2 flex items-start gap-2 rounded-md bg-red-100 px-3 py-2 text-sm font-semibold">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Bukti ditolak admin: {c.rejection.reason}
              </p>
            )}
            {c.status === "waived" && <p className="mt-2 text-sm">Tagihan ini dibebaskan admin{c.note ? `: ${c.note}` : ""}.</p>}
            {chargeCanUpload(order, c) && <ChargeUpload order={order} charge={c} />}
            {c.status === "unpaid" && (c.uploads ?? 0) >= MAX_CHARGE_UPLOADS && (
              <a href={waLink(`Halo admin Shop and Bite, aku mau kirim bukti kekurangan bayar pesanan #${order.id} (${rupiah(c.amount)}) lewat chat ini ya.`)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold underline underline-offset-4">
                Kirim bukti lewat WhatsApp
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
