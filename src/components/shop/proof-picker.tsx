"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Loader2, Send } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { errorMessage } from "@/lib/api";
import { toLocalIso } from "@/lib/data/convert";
import { cn } from "@/lib/format";
import { PROOF_COPY, proofFileError, shouldGuardLeave, uploadFlow } from "@/lib/proof/upload-flow";
import { useLeaveGuard } from "@/lib/use-leave-guard";

function FileInput({ disabled, onPick }: { disabled?: boolean; onPick: (f: File) => void }) {
  return (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="sr-only"
      disabled={disabled}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) onPick(f);
      }}
    />
  );
}

export function ProofPicker({
  onSend,
  onSent,
  previewAlt,
  hint,
  className,
}: {
  onSend: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  onSent?: (sentAt: string) => void;
  previewAlt: string;
  hint?: React.ReactNode;
  className?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const flow = uploadFlow({ hasFile: !!file, busy });

  useLeaveGuard(shouldGuardLeave({ hasFile: !!file, busy, sent: false }), PROOF_COPY.leave);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pick = (f: File) => {
    const invalid = proofFileError(f);
    setError(invalid);
    if (invalid) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const send = async () => {
    if (!file) return;
    setError(null);
    setProgress(0);
    setBusy(true);
    try {
      await onSend(file, (p) => setProgress((prev) => Math.max(prev, Math.min(100, p))));
      setFile(null);
      setPreview(null);
      onSent?.(toLocalIso(new Date()));
    } catch (err) {
      setError(errorMessage(err, "Gagal mengirim. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="proof-picker" data-flow={flow} className={cn("space-y-3", className)}>
      {preview && (
        <FoodImage key={preview} src={preview} alt={previewAlt} label="" className="aspect-[4/3] w-full max-w-xs rounded-lg border-2 border-ink" />
      )}
      {flow === "choose" && (
        <label className="btn-primary min-h-12 w-full cursor-pointer text-base sm:w-auto">
          <ImagePlus className="size-5" /> {PROOF_COPY.choose}
          <FileInput onPick={pick} />
        </label>
      )}
      {flow === "ready" && (
        <div className="flex flex-col items-start gap-2">
          <button type="button" onClick={send} className="btn-primary min-h-12 w-full text-base sm:w-auto">
            <Send className="size-5" /> {PROOF_COPY.send}
          </button>
          <label className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4 hover:text-pink-deep">
            {PROOF_COPY.change}
            <FileInput onPick={pick} />
          </label>
        </div>
      )}
      {flow === "sending" && (
        <div className="space-y-2">
          <button type="button" disabled className="btn-primary min-h-12 w-full text-base opacity-80 sm:w-auto">
            <Loader2 className="size-5 animate-spin" /> {PROOF_COPY.sending}
          </button>
          <div
            data-testid="proof-progress"
            role="progressbar"
            aria-label="Progres kirim bukti bayar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2.5 w-full max-w-xs overflow-hidden rounded-full border-2 border-ink bg-cream"
          >
            <div className="h-full origin-left bg-pink-deep transition-transform duration-300 ease-out" style={{ transform: `scaleX(${Math.max(4, progress) / 100})` }} />
          </div>
          <p className="text-xs font-semibold text-ink/70 tabular-nums">{progress}%</p>
        </div>
      )}
      {hint && <p className="text-xs text-ink/55">{hint}</p>}
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
