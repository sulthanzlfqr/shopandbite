"use client";

import { useState } from "react";
import { BadgePercent, X } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/api";
import { rupiah } from "@/lib/format";

export type AppliedVoucher = { code: string; discount: number; label: string; key: string };

type Props = {
  batchId: string;
  items: { productId: string; qty: number }[];
  applied: AppliedVoucher | null;
  onApply: (v: AppliedVoucher | null) => void;
};

export function voucherKey(batchId: string, items: { productId: string; qty: number }[]) {
  return `${batchId}|${items.map((i) => `${i.productId}:${i.qty}`).sort().join(",")}`;
}

export function VoucherBox({ batchId, items, applied, onApply }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = voucherKey(batchId, items);
  const stale = applied && applied.key !== key;

  const apply = async (raw: string) => {
    const value = raw.trim().toUpperCase();
    if (!value) return setError("Masukin kode vouchernya dulu.");
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ code: string; discount: number; label: string }>("/api/vouchers/check", "POST", { code: value, batchId, items });
      onApply({ ...res, key });
      setCode("");
    } catch (err) {
      onApply(null);
      setError(errorMessage(err, "Voucher gak bisa dipakai."));
    } finally {
      setBusy(false);
    }
  };

  if (applied && !stale) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border-2 border-ink bg-pink-soft px-3 py-2.5">
        <div className="min-w-0 text-sm">
          <p className="flex items-center gap-1.5 font-display font-bold"><BadgePercent className="size-4 text-pink-deep" /> {applied.code}</p>
          <p className="text-xs text-ink/70">{applied.label} · hemat {rupiah(applied.discount)}</p>
        </div>
        <button type="button" onClick={() => onApply(null)} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-paper" aria-label="Lepas voucher">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor="voucher" className="label">Kode voucher</label>
      <div className="flex gap-2">
        <input
          id="voucher"
          className="input uppercase"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply(code);
            }
          }}
          placeholder="Contoh: HEMATFEE"
          maxLength={24}
          autoCapitalize="characters"
        />
        <button type="button" className="btn-dark shrink-0" disabled={busy} onClick={() => apply(code)}>
          {busy ? "Cek..." : "Pakai"}
        </button>
      </div>
      {stale && !error && (
        <p className="mt-1.5 text-xs font-medium text-red-700">
          Keranjang atau batch berubah.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => apply(applied.code)}>Pakai ulang {applied.code}</button>
        </p>
      )}
      {error && <p className="mt-1.5 text-xs font-medium text-red-700">{error}</p>}
      <p className="mt-1.5 text-xs text-ink/55">Voucher cuma motong biaya jasa, harga produk tetap. 1 voucher per pesanan.</p>
    </div>
  );
}
