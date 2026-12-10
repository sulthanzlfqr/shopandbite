"use client";

import { useState } from "react";
import { AlertTriangle, BadgeCheck, Clock, ImagePlus } from "lucide-react";
import { ProofPicker } from "@/components/shop/proof-picker";
import { cn, formatDateTime } from "@/lib/format";
import { WHATSAPP_FALLBACK_COPY } from "@/lib/proof/admin-upload";
import { canUploadProof, MAX_PROOF_UPLOADS, proofNeedsReupload, proofStageOpen, uploadLimitReached, uploadsUsed } from "@/lib/proof/rules";
import { PROOF_COPY, sentAtText } from "@/lib/proof/upload-flow";
import { proofCardMode } from "@/lib/order-status";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";
import { useWaLink } from "@/lib/use-wa";
import { DrawnCheck } from "@/components/motion";

function proofSignature(order: Order) {
  return [order.paymentStatus, order.proofState ?? "", order.proofRejection?.at ?? "", order.proof?.uploadedAt ?? "", order.proofCheck?.status ?? ""].join("|");
}

export function ProofSentCard({ sentAt, className, title = PROOF_COPY.sent, fresh }: { sentAt?: string | null; className?: string; title?: string; fresh?: boolean }) {
  return (
    <div data-testid="proof-card" data-mode="submitted" className={cn("flex items-start gap-3 rounded-xl border-2 border-ink bg-yellow/40 p-4", fresh && "anim-pop-scale", className)}>
      {fresh ? (
        <span data-testid="proof-sent-check" className="anim-pop-in grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-green text-ink">
          <DrawnCheck className="size-4" />
        </span>
      ) : (
        <Clock className="mt-0.5 size-5 shrink-0" />
      )}
      <div>
        <p className="font-display text-lg font-bold">{title}</p>
        {sentAt && <p data-testid="proof-sent-at" className="text-sm text-ink/70">{sentAtText(sentAt)}</p>}
        <p className="text-sm text-ink/70">Admin lagi ngecek pembayaranmu, biasanya gak lama kok.</p>
      </div>
    </div>
  );
}

export function ProofUpload({ order, className }: { order: Order; className?: string }) {
  const waHref = useWaLink();
  const { uploadProof, notify } = useStore();
  const [sent, setSent] = useState<{ at: string; sig: string } | null>(null);
  const editable = canUploadProof(order);
  const limitReached = proofStageOpen(order) && uploadLimitReached(order);
  const unclear = proofNeedsReupload(order);
  const rejected = order.paymentStatus === "rejected";
  const mode = proofCardMode(order, editable, unclear);
  const justSent = !!sent && mode === "upload" && sent.sig === proofSignature(order);

  if (mode === "verified") {
    return (
      <div data-testid="proof-card" data-mode="verified" className={cn("flex items-start gap-3 rounded-xl border-2 border-ink bg-green/25 p-4", className)}>
        <BadgeCheck className="mt-0.5 size-5 shrink-0 text-green-deep" />
        <div>
          <p className="font-display text-lg font-bold">Pembayaran terverifikasi</p>
          {order.proof && <p className="text-sm text-ink/70">Bukti dikirim {formatDateTime(order.proof.uploadedAt)}</p>}
        </div>
      </div>
    );
  }
  if (justSent || (mode === "submitted" && !limitReached)) return <ProofSentCard sentAt={order.proof?.uploadedAt ?? sent?.at} className={className} fresh={!!sent} />;
  if (mode === "hidden" && !limitReached) return null;

  const signature = proofSignature(order);

  return (
    <div data-testid="proof-card" data-mode="upload" className={cn("relative rounded-2xl border-[3px] border-pink-deep bg-paper p-4 pt-5 shadow-hard sm:p-5 sm:pt-6", className)}>
      <span className="absolute -top-3 left-4 inline-flex items-center rounded-full border-2 border-ink bg-yellow px-2.5 py-0.5 font-display text-[11px] font-bold tracking-wider uppercase">Wajib</span>
      <p className="flex items-start gap-2.5 font-display text-xl font-bold">
        <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink-strong"><ImagePlus className="size-4" /></span>
        <span className="pt-0.5">{PROOF_COPY.title}</span>
      </p>
      <p className="mt-2 text-sm font-medium">{PROOF_COPY.body}</p>
      {unclear && (
        <p className="mt-3 flex items-start gap-2 rounded-md bg-yellow px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Buktinya kurang jelas nih, kirim ulang foto yang lebih jelas ya.
        </p>
      )}
      {rejected && order.proofRejection && (
        <p className="mt-3 flex items-start gap-2 rounded-md bg-red-100 px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Bukti bayar ditolak: {order.proofRejection.reason}. Kirim ulang ya.
        </p>
      )}
      {limitReached && <p className="mt-3 text-sm font-semibold">Kamu udah kirim bukti {MAX_PROOF_UPLOADS} kali. {WHATSAPP_FALLBACK_COPY}</p>}
      {editable && (
        <ProofPicker
          className="mt-4"
          previewAlt="Preview bukti bayar"
          hint={<>JPG, PNG, atau WEBP · maks 5 MB · sisa {MAX_PROOF_UPLOADS - uploadsUsed(order)} kali kirim · dicek otomatis dengan bantuan AI (Google Gemini) sebelum diverifikasi admin</>}
          onSend={(file, onProgress) => uploadProof(order.id, file, onProgress)}
          onSent={(at) => {
            setSent({ at, sig: signature });
            notify("Bukti bayar terkirim, tunggu verifikasi admin ya");
          }}
        />
      )}
      {(editable || limitReached) && (
        <a href={waHref("c-proof-failed", order)} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-semibold text-ink/70 underline underline-offset-4 hover:text-ink">
          {WHATSAPP_FALLBACK_COPY}
        </a>
      )}
    </div>
  );
}
