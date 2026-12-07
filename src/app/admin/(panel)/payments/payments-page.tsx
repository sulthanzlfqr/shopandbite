"use client";

import { useState } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/admin/admin-shell";
import { ImageUploadButton } from "@/components/admin/image-upload";
import { FoodImage } from "@/components/food-image";
import { BankTile } from "@/components/payment-picker";
import { errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import type { BankAccount } from "@/lib/types";

const blank: BankAccount = { code: "", name: "", accountNumber: "", accountName: "" };

export default function PaymentsPage() {
  const { paymentSettings, paymentSettingsReady, saveBankAccounts, uploadQris, removeQris, notify } = useStore();
  const [draft, setDraft] = useState<BankAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const accounts = draft ?? paymentSettings.bankAccounts;

  const update = (index: number, patch: Partial<BankAccount>) => {
    setError(null);
    setDraft(accounts.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      await saveBankAccounts(accounts.map((a) => ({ ...a, name: a.name.trim(), accountNumber: a.accountNumber.trim(), accountName: a.accountName.trim() })));
      setDraft(null);
      notify("Rekening disimpan");
    } catch (err) {
      setError(errorMessage(err, "Gagal menyimpan rekening"));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      await removeQris();
      notify("QRIS dihapus");
    } catch (err) {
      notify(errorMessage(err, "Gagal menghapus QRIS"));
    } finally {
      setBusy(null);
    }
  };

  if (!paymentSettingsReady) return <div className="h-[50vh]" />;

  return (
    <>
      <PageHeader kicker="Pengaturan" title="Pembayaran" />
      <p className="mb-5 max-w-2xl text-sm text-ink/65">Customer cuma bisa bayar lewat transfer bank atau QRIS. Kalau belum ada gambar QRIS, opsi QRIS disembunyikan dari customer.</p>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <section className="panel p-5">
          <p className="font-display text-lg font-bold">Rekening bank</p>
          <ul className="mt-4 space-y-4">
            {accounts.map((a, i) => (
              <li key={i} className="rounded-lg border-2 border-ink bg-paper p-3">
                <div className="flex items-center justify-between gap-2">
                  {a.name ? <BankTile code={a.code} name={a.name} className="h-8 min-w-16 text-xs" /> : <span className="text-sm text-ink/50">Rekening baru</span>}
                  <button type="button" aria-label={`Hapus rekening ${a.name || i + 1}`} onClick={() => { setError(null); setDraft(accounts.filter((_, j) => j !== i)); }} className="grid size-11 place-items-center rounded-md border-2 border-ink bg-paper hover:bg-red-100">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="label" htmlFor={`bank-name-${i}`}>Bank</label>
                    <input id={`bank-name-${i}`} className="input" value={a.name} maxLength={40} placeholder="BCA" onChange={(e) => update(i, { name: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor={`bank-no-${i}`}>Nomor rekening</label>
                    <input id={`bank-no-${i}`} className="input" inputMode="numeric" value={a.accountNumber} maxLength={24} onChange={(e) => update(i, { accountNumber: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor={`bank-owner-${i}`}>Atas nama</label>
                    <input id={`bank-owner-${i}`} className="input" value={a.accountName} maxLength={80} onChange={(e) => update(i, { accountName: e.target.value })} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {accounts.length === 0 && <p className="mt-3 text-sm text-ink/60">Belum ada rekening. Customer gak bisa pilih transfer bank.</p>}
          {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setDraft([...accounts, { ...blank }])}>
              <Plus className="size-4" /> Tambah rekening
            </button>
            <button type="button" className="btn-primary btn-sm min-h-11" onClick={save} disabled={draft === null || busy === "save"}>
              {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan rekening
            </button>
          </div>
        </section>

        <section className="panel p-5">
          <p className="font-display text-lg font-bold">QRIS</p>
          <p className="mt-1 text-sm text-ink/65">Upload gambar QRIS kamu sendiri. Customer bisa lihat dan download gambarnya di halaman pembayaran.</p>
          {paymentSettings.qrisImageUrl ? (
            <div className="mt-4 w-full max-w-[260px] rounded-lg border-2 border-ink bg-white p-2">
              <FoodImage key={paymentSettings.qrisImageUrl} src={paymentSettings.qrisImageUrl} alt="QRIS" label="" className="aspect-square w-full" />
            </div>
          ) : (
            <p className="mt-4 rounded-lg border-2 border-dashed border-ink p-4 text-sm text-ink/60">Belum ada QRIS. Opsi QRIS lagi disembunyikan dari customer.</p>
          )}
          <div className="mt-4 flex flex-wrap items-start gap-2">
            <ImageUploadButton label={paymentSettings.qrisImageUrl ? "Ganti QRIS" : "Upload QRIS"} onUpload={async (file) => { await uploadQris(file); notify("QRIS disimpan"); }} />
            {paymentSettings.qrisImageUrl && (
              <button type="button" className="btn-ghost btn-sm min-h-11" disabled={busy === "remove"} onClick={remove}>
                {busy === "remove" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Hapus QRIS
              </button>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
