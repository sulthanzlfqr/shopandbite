"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, Check, Clock, ImagePlus, Loader2, Upload } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { errorMessage } from "@/lib/api";
import { cn, formatDateTime, rupiah, waLink } from "@/lib/format";
import { WHATSAPP_FALLBACK_COPY } from "@/lib/proof/admin-upload";
import { AWAITING_VERIFICATION, canUploadProof, MAX_PROOF_SIZE, MAX_PROOF_UPLOADS, PROOF_TYPES, proofNeedsReupload, proofStageOpen, uploadLimitReached, uploadsUsed } from "@/lib/proof/rules";
import { proofCardMode } from "@/lib/order-status";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

export function proofFallbackLink(order: Pick<Order, "id" | "total">) {
  return waLink(`Halo admin Shop and Bite, aku gagal upload bukti bayar pesanan #${order.id} (total ${rupiah(order.total)}). Aku kirim buktinya lewat chat ini ya.`);
}

export function ProofUpload({ order, className }: { order: Order; className?: string }) {
  const { uploadProof, notify } = useStore();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = canUploadProof(order);
  const limitReached = proofStageOpen(order) && uploadLimitReached(order);
  const unclear = proofNeedsReupload(order);
  const checking = !!order.proof && AWAITING_VERIFICATION.includes(order.paymentStatus) && !unclear;
  const rejected = order.paymentStatus === "rejected";

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const mode = proofCardMode(order, editable, unclear);
  if (mode === "verified") {
    return (
      <div data-testid="proof-card" data-mode="verified" className={cn("flex items-start gap-3 rounded-xl border-2 border-ink bg-green/25 p-4", className)}>
        <BadgeCheck className="mt-0.5 size-5 shrink-0 text-green-deep" />
        <div>
          <p className="font-display text-lg font-bold">Pembayaran terverifikasi</p>
          {order.proof && <p className="text-sm text-ink/70">Bukti diupload {formatDateTime(order.proof.uploadedAt)}</p>}
        </div>
      </div>
    );
  }
  if (mode === "submitted" && !limitReached) {
    return (
      <div data-testid="proof-card" data-mode="submitted" className={cn("flex items-start gap-3 rounded-xl border-2 border-ink bg-yellow/40 p-4", className)}>
        <Clock className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="font-display text-lg font-bold">Bukti terupload{order.proof ? ` ${formatDateTime(order.proof.uploadedAt)}` : ""} · Menunggu verifikasi</p>
          <p className="text-sm text-ink/70">Admin lagi ngecek pembayaranmu, biasanya gak lama kok.</p>
        </div>
      </div>
    );
  }
  if (mode === "hidden" && !limitReached) return null;

  const choose = (f: File) => {
    setError(null);
    if (!PROOF_TYPES.includes(f.type)) return setError("Format file harus JPG, PNG, atau WEBP.");
    if (f.size > MAX_PROOF_SIZE) return setError("Ukuran file maksimal 5 MB.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await uploadProof(order.id, file);
      setFile(null);
      setPreview(null);
      notify("Bukti bayar terupload, tunggu verifikasi admin ya");
    } catch (err) {
      setError(errorMessage(err, "Upload gagal. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="proof-card" data-mode="upload" className={cn("rounded-xl border-2 border-ink bg-paper p-4 shadow-hard-sm", className)}>
      <p className="flex items-center gap-2 font-display text-lg font-bold"><ImagePlus className="size-5 text-pink-deep" /> Upload bukti bayar</p>
      {!order.proof && <p className="mt-1 text-sm text-ink/70">Wajib upload screenshot bukti bayar di sini. Setelah upload, statusnya jadi Menunggu verifikasi. Status Lunas cuma bisa diubah admin.</p>}
      <p className="mt-1 text-xs text-ink/55">Bukti pembayaran dicek otomatis dengan bantuan AI (Google Gemini) sebelum diverifikasi admin.</p>
      {order.proof && (
        <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
          <Check className="size-4 text-green-deep" /> Bukti terupload {formatDateTime(order.proof.uploadedAt)}
        </p>
      )}
      {checking && <p className="mt-2 rounded-md bg-yellow/50 px-3 py-2 text-sm font-semibold">Menunggu verifikasi admin, biasanya gak lama kok.</p>}
      {unclear && (
        <p className="mt-2 flex items-start gap-2 rounded-md bg-yellow px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Buktinya kurang jelas nih, coba upload ulang screenshot yang lebih jelas ya.
        </p>
      )}
      {rejected && order.proofRejection && (
        <p className="mt-2 flex items-start gap-2 rounded-md bg-red-100 px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Bukti ditolak admin: {order.proofRejection.reason}
        </p>
      )}
      {limitReached && <p className="mt-3 text-sm font-semibold">Kamu udah upload bukti {MAX_PROOF_UPLOADS} kali. {WHATSAPP_FALLBACK_COPY}</p>}
      {editable && (
        <div className="mt-3 space-y-3">
          {preview && <FoodImage key={preview} src={preview} alt="Preview bukti bayar" label="" className="aspect-[4/3] w-full max-w-xs rounded-lg border-2 border-ink" />}
          <div className="flex flex-wrap gap-2">
            <label className={cn(file ? "btn-ghost" : "btn-primary", "btn-sm min-h-11 cursor-pointer", busy && "pointer-events-none opacity-60")}>
              <ImagePlus className="size-4" /> {file ? "Ganti file" : order.proof ? "Upload ulang" : "Pilih file bukti"}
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
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {busy ? "Mengupload..." : "Upload bukti"}
              </button>
            )}
          </div>
          <p className="text-xs text-ink/50">JPG, PNG, atau WEBP · maks 5 MB · sisa {MAX_PROOF_UPLOADS - uploadsUsed(order)} kali upload</p>
          {error && <p className="text-sm font-medium text-red-700">{error}</p>}
        </div>
      )}
      {(editable || limitReached) && (
        <a href={proofFallbackLink(order)} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-semibold text-ink/70 underline underline-offset-4 hover:text-ink">
          {WHATSAPP_FALLBACK_COPY}
        </a>
      )}
    </div>
  );
}
