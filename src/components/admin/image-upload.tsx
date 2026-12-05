"use client";

import { useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";

export function ImageUploadButton({
  onUpload,
  label = "Upload foto",
  className,
}: {
  onUpload: (file: File) => Promise<void>;
  label?: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      await onUpload(file);
    } catch (err) {
      setError(errorMessage(err, "Upload gagal. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <label className={cn("btn-ghost btn-sm min-h-10 cursor-pointer", busy && "pointer-events-none opacity-60")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
        {busy ? "Mengupload..." : label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) pick(file);
          }}
        />
      </label>
      <p className="mt-1 text-xs text-ink/50">JPG, PNG, atau WEBP · maks 3 MB</p>
      {error && <p className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}
