"use client";

import { useEffect, useState } from "react";
import { ExternalLink, ImageOff, Loader2, RefreshCw } from "lucide-react";
import { apiFetch, apiFetchBlob, ApiError, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { inlineFilePath, nextPrivateImageStep } from "@/lib/private-file";

type Loaded = { src: string; revoke: boolean; path: string; attempt: number };
type Failed = { message: string; path: string; attempt: number };

async function loadSource(path: string): Promise<{ src: string; revoke: boolean }> {
  try {
    const blob = await apiFetchBlob(inlineFilePath(path));
    return { src: URL.createObjectURL(blob), revoke: true };
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 0;
    if (nextPrivateImageStep("file", { status }) !== "url") throw err;
    const { url } = await apiFetch<{ url: string }>(path, "GET");
    return { src: url, revoke: false };
  }
}

export function PrivateImage({ path, alt, className, testId }: { path: string; alt: string; className?: string; testId?: string }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);

  useEffect(() => {
    let alive = true;
    let created: string | null = null;
    loadSource(path)
      .then((res) => {
        if (res.revoke) created = res.src;
        if (!alive) {
          if (created) URL.revokeObjectURL(created);
          return;
        }
        setLoaded({ ...res, path, attempt });
      })
      .catch((err) => alive && setFailed({ message: errorMessage(err, "Gagal memuat gambar."), path, attempt }));
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [path, attempt]);

  const current = loaded && loaded.path === path && loaded.attempt === attempt ? loaded : null;
  const error = failed && failed.path === path && failed.attempt === attempt ? failed : null;
  const retry = () => setAttempt((n) => n + 1);

  if (error) {
    return (
      <div data-testid={testId ? `${testId}-error` : undefined} className={cn("grid place-items-center gap-2 rounded-md border-2 border-dashed border-ink bg-cream p-4 text-center text-sm", className)}>
        <ImageOff className="size-6 text-ink/60" />
        <p className="font-semibold text-red-700">{error.message}</p>
        <button type="button" onClick={retry} className="btn-ghost btn-sm min-h-11"><RefreshCw className="size-4" /> Coba lagi</button>
      </div>
    );
  }
  if (!current) {
    return (
      <div className={cn("grid place-items-center rounded-md border-2 border-dashed border-ink bg-cream", className)}>
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }
  return (
    <div>
      <a href={current.src} target="_blank" rel="noreferrer" className="block">
        <img
          data-testid={testId}
          src={current.src}
          alt={alt}
          decoding="async"
          onError={() => setFailed({ message: "Gambar gagal dimuat. Link-nya mungkin udah kedaluwarsa.", path, attempt })}
          className={cn("rounded-md border-2 border-ink bg-cream object-contain", className)}
        />
      </a>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink/60">
        <a href={current.src} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4"><ExternalLink className="size-3" /> Buka ukuran penuh</a>
        <button type="button" onClick={retry} className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4"><RefreshCw className="size-3" /> Muat ulang</button>
      </p>
    </div>
  );
}
