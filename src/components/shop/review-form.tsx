"use client";

import { useState } from "react";
import { ImagePlus, Loader2, Star, X } from "lucide-react";
import { apiFetch, errorMessage, uploadToSignedUrl } from "@/lib/api";
import { cn } from "@/lib/format";
import { displayNameFor, NAME_STYLE_LABEL, PHOTO_MAX, PHOTO_TYPES } from "@/lib/reviews";
import type { Restaurant, ReviewNameStyle } from "@/lib/types";

type Target = { source: "order"; orderId: string } | { source: "invite"; token: string };

type Props = {
  target: Target;
  fullName: string;
  restaurants: Pick<Restaurant, "id" | "name">[];
  defaultRestaurantId?: string;
  onDone: () => void;
};

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} bintang`} onClick={() => onChange(n)} className="grid size-11 place-items-center rounded-md hover:bg-pink-soft">
          <Star className={cn("size-7", n <= value ? "fill-yellow text-ink" : "text-ink/30")} />
        </button>
      ))}
    </div>
  );
}

export function ReviewForm({ target, fullName, restaurants, defaultRestaurantId, onDone }: Props) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [nameStyle, setNameStyle] = useState<ReviewNameStyle>("first");
  const [favorite, setFavorite] = useState(defaultRestaurantId ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickPhoto = (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (!PHOTO_TYPES[file.type]) return setError("Foto harus JPG, PNG, atau WEBP.");
    if (file.size > PHOTO_MAX) return setError("Ukuran foto maksimal 5 MB.");
    setPhoto(file);
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (rating < 1) return setError("Pilih rating dulu ya.");
    if (text.trim().length < 10) return setError("Ulasan minimal 10 karakter ya.");
    setBusy(true);
    setError(null);
    try {
      let photoKey: string | undefined;
      if (photo) {
        const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>("/api/reviews/photo", "POST", { contentType: photo.type, size: photo.size });
        await uploadToSignedUrl(uploadUrl, photo);
        photoKey = key;
      }
      await apiFetch("/api/reviews", "POST", { ...target, rating, text: text.trim(), nameStyle, favoriteRestaurantId: favorite || null, photoKey });
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Gagal kirim ulasan. Coba lagi ya."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <p className="label">Rating kamu</p>
        <StarInput value={rating} onChange={setRating} />
      </div>
      <div>
        <label htmlFor="review-text" className="label">Ceritain pengalamanmu</label>
        <textarea id="review-text" rows={4} maxLength={500} className="input py-3" value={text} onChange={(e) => setText(e.target.value)} placeholder="Gimana jastipnya? Packing, ketepatan, rasa makanannya..." />
        <p className="mt-1 text-right text-xs text-ink/55">{text.trim().length}/500</p>
      </div>
      <div>
        <p className="label">Nama yang ditampilin</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(NAME_STYLE_LABEL) as ReviewNameStyle[]).map((s) => (
            <button key={s} type="button" aria-pressed={nameStyle === s} onClick={() => setNameStyle(s)} className={cn("min-h-14 rounded-lg border-2 border-ink px-3 py-2 text-left text-sm", nameStyle === s ? "bg-pink shadow-hard-pink" : "bg-cream hover:bg-pink-soft")}>
              <span className="block font-bold">{NAME_STYLE_LABEL[s]}</span>
              <span className="text-xs text-ink/65">{displayNameFor(fullName, s)}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="review-fav" className="label">Resto favorit (opsional)</label>
        <select id="review-fav" className="input" value={favorite} onChange={(e) => setFavorite(e.target.value)}>
          <option value="">Gak pilih</option>
          {restaurants.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>
      <div>
        <p className="label">Foto (opsional, maks 1)</p>
        {photo ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-paper px-3 py-2 text-sm">
            <span className="truncate">{photo.name}</span>
            <button type="button" onClick={() => setPhoto(null)} className="grid size-11 place-items-center rounded-md hover:bg-pink-soft" aria-label="Hapus foto"><X className="size-4" /></button>
          </div>
        ) : (
          <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-ink bg-cream text-sm font-bold hover:bg-pink-soft">
            <ImagePlus className="size-4" /> Pilih foto
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
        )}
        <p className="mt-1 text-xs text-ink/55">JPG, PNG, atau WEBP, maks 5 MB. Foto baru tampil setelah ulasan dipublish admin.</p>
      </div>
      {error && <p className="text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary w-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : null} Kirim ulasan
      </button>
      <p className="text-center text-xs text-ink/55">Ulasan dicek admin dulu sebelum tampil. Admin gak bisa ngubah isi atau rating ulasanmu.</p>
    </form>
  );
}
