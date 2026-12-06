"use client";

import { cn, rupiah } from "@/lib/format";
import type { Product } from "@/lib/types";

export type ReplacementDraft = { replacementId: string; resolution: "refund" | "other" | ""; note: string };

export const EMPTY_REPLACEMENT: ReplacementDraft = { replacementId: "", resolution: "", note: "" };

export function replacementDraftError(draft: ReplacementDraft, itemPrice: number, products: Pick<Product, "id" | "price">[]) {
  if (!draft.replacementId) return "Pilih produk pengganti.";
  const r = products.find((p) => p.id === draft.replacementId);
  if (!r) return "Produk pengganti gak ketemu.";
  if (r.price < itemPrice) {
    if (!draft.resolution) return "Pilih selisihnya direfund atau sesuai kesepakatan.";
    if (draft.resolution === "other" && draft.note.trim().length < 3) return "Tulis catatan kesepakatan dengan customer (minimal 3 karakter).";
  }
  return null;
}

export function ReplacementPicker({
  candidates,
  itemPrice,
  qty,
  value,
  onChange,
}: {
  candidates: Product[];
  itemPrice: number;
  qty?: number;
  value: ReplacementDraft;
  onChange: (next: ReplacementDraft) => void;
}) {
  const selected = candidates.find((p) => p.id === value.replacementId);
  const perUnit = selected ? selected.price - itemPrice : 0;
  const unitLabel = qty ? `${qty}× ${rupiah(Math.abs(perUnit))} = ${rupiah(Math.abs(perUnit) * qty)}` : `${rupiah(Math.abs(perUnit))} per item`;
  const sorted = [...candidates].sort((a, b) => Math.abs(a.price - itemPrice) - Math.abs(b.price - itemPrice) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-2">
      <select className="input min-h-11 text-sm" aria-label="Produk pengganti" value={value.replacementId} onChange={(e) => onChange({ ...value, replacementId: e.target.value })}>
        <option value="">{candidates.length ? "Pilih produk pengganti" : "Gak ada produk lain di resto ini"}</option>
        {sorted.map((p) => {
          const d = p.price - itemPrice;
          return (
            <option key={p.id} value={p.id}>
              {p.name} · {rupiah(p.price)}{d === 0 ? " (sama)" : d > 0 ? ` (+${rupiah(d)})` : ` (−${rupiah(-d)})`}
            </option>
          );
        })}
      </select>
      {selected && perUnit > 0 && (
        <p className="rounded-md border-2 border-ink bg-yellow px-3 py-2 text-xs font-semibold">
          Lebih mahal {unitLabel}. Kamu talangin dulu, terus customer dapat tagihan kekurangan bayar. Pesanan tetap bisa lanjut diproses.
        </p>
      )}
      {selected && perUnit < 0 && (
        <div className="space-y-2 rounded-md border-2 border-ink bg-pink-soft p-3 text-xs">
          <p className="font-semibold">Lebih murah {unitLabel}. Selisihnya diselesaikan gimana?</p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Penyelesaian selisih">
            {[
              { v: "refund" as const, title: "Refund selisih", body: "Masuk daftar refund pending" },
              { v: "other" as const, title: "Sesuai kesepakatan", body: "Diselesaikan di luar website" },
            ].map((o) => (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={value.resolution === o.v}
                onClick={() => onChange({ ...value, resolution: o.v })}
                className={cn("min-h-12 rounded-md border-2 border-ink px-3 py-2 text-left", value.resolution === o.v ? "bg-pink shadow-hard-sm" : "bg-paper")}
              >
                <span className="block font-bold">{o.title}</span>
                <span className="text-ink/65">{o.body}</span>
              </button>
            ))}
          </div>
          {value.resolution && (
            <textarea
              rows={2}
              maxLength={300}
              className="input py-2 text-sm"
              aria-label="Catatan selisih harga"
              placeholder={value.resolution === "other" ? "Catatan kesepakatan (wajib), mis. diganti voucher order berikutnya" : "Catatan (opsional)"}
              value={value.note}
              onChange={(e) => onChange({ ...value, note: e.target.value })}
            />
          )}
        </div>
      )}
    </div>
  );
}
