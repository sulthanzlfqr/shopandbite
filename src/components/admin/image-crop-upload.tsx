"use client";

import { useEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Crop, ImagePlus, Loader2, RefreshCw, RotateCcw, RotateCw, Trash2, TriangleAlert, Upload, ZoomIn, ZoomOut } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { Modal } from "@/components/modal";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { drawCrop, exportCrop, loadImage, normalizeOriginal, type LoadedImage } from "@/lib/image-canvas";
import { CROP_SPECS, normalizeRotation, outputSize, roundArea, SMALL_IMAGE_MESSAGE, staleImageUrls, validateImageFile } from "@/lib/image-crop";
import { useStore } from "@/lib/store";
import type { CropArea, ImageCrop, ImageKind } from "@/lib/types";

type Source = {
  upload: Blob | null;
  originalUrl: string | null;
  previewUrl: string;
  image: LoadedImage;
  initial: ImageCrop | null;
};

const ACCEPT = "image/jpeg,image/png,image/webp";

const PREVIEW_CLASS: Record<ImageKind, string> = {
  logo: "size-24 shrink-0 rounded-full border-2 border-ink",
  cover: "aspect-[16/9] w-full rounded-lg border-2 border-ink",
  menu: "aspect-square w-full max-w-44 rounded-lg border-2 border-ink",
};

const THUMB: Record<ImageKind, { width: number; height: number; className: string }> = {
  logo: { width: 96, height: 96, className: "rounded-full" },
  cover: { width: 176, height: 99, className: "rounded-md" },
  menu: { width: 96, height: 96, className: "rounded-md" },
};

function release(source: Source | null) {
  if (!source) return;
  source.image.close();
  URL.revokeObjectURL(source.previewUrl);
}

export function useImageSession(initial: string[]) {
  const [before] = useState(initial);
  const [uploaded, setUploaded] = useState<string[]>([]);
  return {
    track: (...urls: Array<string | null | undefined>) => setUploaded((list) => [...list, ...urls.filter((u): u is string => !!u)]),
    staleAfter: (after: string[]) => staleImageUrls(before, uploaded, after),
    orphans: () => staleImageUrls([], uploaded, before),
  };
}

export function ImageCropUpload({
  kind,
  value,
  crop,
  alt,
  onChange,
}: {
  kind: ImageKind;
  value: string;
  crop?: ImageCrop | null;
  alt: string;
  onChange: (url: string, crop: ImageCrop | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<Source | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");

  const replaceSource = (next: Source | null) => {
    release(sourceRef.current);
    sourceRef.current = next;
    setSource(next);
  };

  useEffect(() => () => release(sourceRef.current), []);

  const openFile = async (file: File) => {
    setError(null);
    const problem = validateImageFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setOpening(true);
    try {
      const upload = await normalizeOriginal(file);
      const image = await loadImage(upload);
      replaceSource({ upload, originalUrl: null, previewUrl: URL.createObjectURL(upload), image, initial: null });
    } catch (err) {
      setError(errorMessage(err, "Fotonya gak bisa dibuka. Coba pakai JPG atau PNG ya."));
    } finally {
      setOpening(false);
    }
  };

  const openRecrop = async () => {
    if (!crop?.originalUrl) return;
    setError(null);
    setOpening(true);
    try {
      const res = await fetch(crop.originalUrl, { mode: "cors", cache: "no-store" }).catch(() => {
        throw new Error("Gagal ambil foto asli. Cek koneksi, terus coba lagi.");
      });
      if (!res.ok) throw new Error("Foto asli gak ketemu. Upload ulang pakai tombol Ganti ya.");
      const blob = await res.blob();
      const image = await loadImage(blob);
      replaceSource({ upload: null, originalUrl: crop.originalUrl, previewUrl: URL.createObjectURL(blob), image, initial: crop });
    } catch (err) {
      setError(errorMessage(err, "Gagal ambil foto asli."));
    } finally {
      setOpening(false);
    }
  };

  const pick = () => inputRef.current?.click();

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) openFile(file);
  };

  const applyUrl = () => {
    const url = urlDraft.trim();
    if (!/^https:\/\/\S+$/.test(url)) {
      setError("URL gambar harus diawali https://");
      return;
    }
    setError(null);
    setUrlDraft("");
    onChange(url, null);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn("rounded-lg transition", dragging && "ring-4 ring-pink/50")}
      >
        {value ? (
          <div className={cn("flex gap-3", kind === "logo" ? "items-center" : "flex-col")}>
            <FoodImage key={value} src={value} alt={alt} label="" className={PREVIEW_CLASS[kind]} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost btn-sm min-h-10" onClick={pick} disabled={opening}>
                <Upload className="size-4" /> Ganti
              </button>
              {crop?.originalUrl && (
                <button type="button" className="btn-ghost btn-sm min-h-10" onClick={openRecrop} disabled={opening}>
                  <Crop className="size-4" /> Atur ulang crop
                </button>
              )}
              <button type="button" className="btn-ghost btn-sm min-h-10" onClick={() => onChange("", null)} disabled={opening} aria-label={`Hapus ${CROP_SPECS[kind].label}`}>
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={pick}
            disabled={opening}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-ink/50 bg-paper px-4 text-center hover:bg-pink-soft",
              kind === "cover" ? "aspect-[16/9]" : kind === "logo" ? "min-h-32" : "aspect-square max-w-44",
              dragging && "bg-pink-soft",
            )}
          >
            <ImagePlus className="size-7" />
            <span className="text-sm font-bold">Klik atau tarik foto ke sini</span>
            <span className="text-xs text-ink/55">JPG, PNG, atau WEBP · maks 10 MB</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) openFile(file);
        }}
      />
      {opening && (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-ink/70">
          <Loader2 className="size-3.5 animate-spin" /> Menyiapkan foto...
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-semibold text-ink/60">Pakai URL gambar</summary>
        <div className="mt-2 flex gap-2">
          <input
            className="input min-h-10 text-sm"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyUrl();
              }
            }}
            placeholder="https://..."
            aria-label={`URL ${CROP_SPECS[kind].label}`}
          />
          <button type="button" className="btn-ghost btn-sm min-h-10 shrink-0" onClick={applyUrl}>
            Pakai
          </button>
        </div>
      </details>
      {source && (
        <CropDialog
          key={source.previewUrl}
          kind={kind}
          source={source}
          onCancel={() => replaceSource(null)}
          onReplace={openFile}
          onDone={(url, next) => {
            replaceSource(null);
            onChange(url, next);
          }}
        />
      )}
    </div>
  );
}

function CropDialog({
  kind,
  source,
  onCancel,
  onReplace,
  onDone,
}: {
  kind: ImageKind;
  source: Source;
  onCancel: () => void;
  onReplace: (file: File) => void;
  onDone: (url: string, crop: ImageCrop) => void;
}) {
  const { uploadPublicImage, discardImages } = useStore();
  const spec = CROP_SPECS[kind];
  const thumb = THUMB[kind];
  const replaceRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [point, setPoint] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(source.initial?.zoom ?? 1);
  const [rotation, setRotation] = useState(source.initial?.rotation ?? 0);
  const [initialArea, setInitialArea] = useState<Area | undefined>(source.initial?.area);
  const [area, setArea] = useState<CropArea | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;
  const out = outputSize(kind, area);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !area) return;
    const frame = requestAnimationFrame(() => drawCrop(canvas, source.image, area, rotation, thumb.width * 2, thumb.height * 2));
    return () => cancelAnimationFrame(frame);
  }, [area, rotation, source.image, thumb.width, thumb.height]);

  const reset = () => {
    setInitialArea(undefined);
    setRotation(0);
    setZoom(1);
    setPoint({ x: 0, y: 0 });
  };

  const save = async () => {
    if (!area || busy) return;
    setError(null);
    setProgress(0);
    const fresh: string[] = [];
    try {
      const rounded = roundArea(area);
      const blob = await exportCrop(source.image, rounded, rotation, out);
      const total = blob.size + (source.upload?.size ?? 0);
      const loaded = { crop: 0, original: 0 };
      const report = () => setProgress(Math.min(99, Math.round(((loaded.crop + loaded.original) / total) * 100)));
      const originalTask = source.upload
        ? uploadPublicImage(kind, "original", source.upload, (n) => {
            loaded.original = n;
            report();
          }).then((url) => {
            fresh.push(url);
            return url;
          })
        : Promise.resolve(source.originalUrl ?? "");
      const cropTask = uploadPublicImage(kind, "crop", blob, (n) => {
        loaded.crop = n;
        report();
      }).then((url) => {
        fresh.push(url);
        return url;
      });
      const [original, cropped] = await Promise.allSettled([originalTask, cropTask]);
      if (original.status === "rejected") throw original.reason;
      if (cropped.status === "rejected") throw cropped.reason;
      setProgress(100);
      onDone(cropped.value, { originalUrl: original.value, area: rounded, zoom: Math.round(zoom * 1000) / 1000, rotation });
    } catch (err) {
      if (fresh.length) discardImages(fresh);
      setProgress(null);
      setError(errorMessage(err, "Upload gagal. Coba lagi ya."));
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onCancel()}
      title={`Atur ${spec.label}`}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onCancel} disabled={busy}>
            Batal
          </button>
          <button type="button" className="btn-primary btn-sm min-h-11 min-w-28" onClick={save} disabled={!area || busy}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> {progress}%
              </>
            ) : (
              "Simpan"
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="relative h-72 w-full overflow-hidden rounded-lg border-2 border-ink bg-ink sm:h-80">
          <Cropper
            image={source.previewUrl}
            crop={point}
            zoom={zoom}
            rotation={rotation}
            aspect={spec.aspect}
            cropShape={spec.round ? "round" : "rect"}
            showGrid={!spec.round}
            minZoom={1}
            maxZoom={4}
            objectFit="contain"
            initialCroppedAreaPixels={initialArea}
            onCropChange={setPoint}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => setArea(pixels)}
          />
        </div>

        <div className="flex items-center gap-3">
          <ZoomOut className="size-4 shrink-0 text-ink/60" aria-hidden />
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            disabled={busy}
            aria-label="Zoom"
            className="h-10 w-full accent-[#F28AB8]"
          />
          <ZoomIn className="size-4 shrink-0 text-ink/60" aria-hidden />
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-10" onClick={() => setRotation((r) => normalizeRotation(r - 90))} disabled={busy}>
            <RotateCcw className="size-4" /> Putar kiri
          </button>
          <button type="button" className="btn-ghost btn-sm min-h-10" onClick={() => setRotation((r) => normalizeRotation(r + 90))} disabled={busy}>
            <RotateCw className="size-4" /> Putar kanan
          </button>
          <button type="button" className="btn-ghost btn-sm min-h-10" onClick={reset} disabled={busy}>
            <RefreshCw className="size-4" /> Reset
          </button>
          <button type="button" className="btn-ghost btn-sm min-h-10" onClick={() => replaceRef.current?.click()} disabled={busy}>
            <Upload className="size-4" /> Ganti foto
          </button>
          <input
            ref={replaceRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onReplace(file);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-lg border-2 border-ink bg-paper p-3">
          <canvas
            ref={previewRef}
            aria-label="Preview hasil crop"
            className={cn("shrink-0 border-2 border-ink bg-cream", thumb.className)}
            style={{ width: thumb.width, height: thumb.height }}
          />
          <div className="min-w-0 flex-1 text-xs text-ink/70">
            <p className="font-bold text-ink">Preview</p>
            <p className="mt-0.5">
              Hasil {out.width}×{out.height} px
            </p>
            {out.small && (
              <p className="mt-1.5 flex items-start gap-1.5 font-semibold text-amber-800">
                <TriangleAlert className="mt-px size-3.5 shrink-0" /> {SMALL_IMAGE_MESSAGE}
              </p>
            )}
          </div>
        </div>

        {busy && (
          <div className="h-2 overflow-hidden rounded-full border border-ink bg-cream" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? 0} aria-label="Progress upload">
            <div className="h-full bg-pink-strong transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
