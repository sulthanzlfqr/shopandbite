import type { CropArea, ImageKind, Product, Restaurant } from "./types";

export const IMAGE_KINDS: ImageKind[] = ["logo", "cover", "menu"];

export const MAX_ORIGINAL_SIZE = 10 * 1024 * 1024;
export const MAX_CROP_SIZE = 4 * 1024 * 1024;
export const MAX_ORIGINAL_SIDE = 4096;

export const ORIGINAL_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const CROP_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
};

export const UNSUPPORTED_FORMAT_MESSAGE = "Format belum didukung, coba pakai JPG atau PNG ya";
export const TOO_LARGE_MESSAGE = "Ukuran foto maksimal 10 MB";
export const SMALL_IMAGE_MESSAGE = "Fotonya agak kecil, hasilnya bisa kurang tajam";

export type CropSpec = { aspect: number; width: number; height: number; round: boolean; label: string };

export const CROP_SPECS: Record<ImageKind, CropSpec> = {
  logo: { aspect: 1, width: 512, height: 512, round: true, label: "logo" },
  cover: { aspect: 16 / 9, width: 1600, height: 900, round: false, label: "cover" },
  menu: { aspect: 1, width: 1000, height: 1000, round: false, label: "foto menu" },
};

export function isImageKind(value: unknown): value is ImageKind {
  return typeof value === "string" && (IMAGE_KINDS as string[]).includes(value);
}

export function validateImageFile(file: { type: string; size: number; name?: string }): string | null {
  if (!ORIGINAL_TYPES[file.type]) return UNSUPPORTED_FORMAT_MESSAGE;
  if (!(file.size > 0)) return "File fotonya kosong, coba pilih foto lain ya";
  if (file.size > MAX_ORIGINAL_SIZE) return TOO_LARGE_MESSAGE;
  return null;
}

export function outputSize(kind: ImageKind, area: Pick<CropArea, "width" | "height"> | null) {
  const spec = CROP_SPECS[kind];
  if (!area || area.width <= 0 || area.height <= 0) return { width: spec.width, height: spec.height, small: false };
  if (area.width >= spec.width && area.height >= spec.height) return { width: spec.width, height: spec.height, small: false };
  const scale = Math.min(area.width / spec.width, area.height / spec.height);
  return {
    width: Math.max(1, Math.round(spec.width * scale)),
    height: Math.max(1, Math.round(spec.height * scale)),
    small: true,
  };
}

export function scaleToFit(width: number, height: number, maxSide = MAX_ORIGINAL_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function normalizeRotation(deg: number) {
  return ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
}

export function roundArea(area: CropArea): CropArea {
  return { x: Math.round(area.x), y: Math.round(area.y), width: Math.round(area.width), height: Math.round(area.height) };
}

export function restaurantImageUrls(r: Pick<Restaurant, "logo" | "coverImage" | "logoCrop" | "coverCrop">) {
  return [r.logo, r.coverImage, r.logoCrop?.originalUrl, r.coverCrop?.originalUrl].filter((u): u is string => !!u);
}

export function productImageUrls(p: Pick<Product, "image" | "imageCrop">) {
  return [p.image, p.imageCrop?.originalUrl].filter((u): u is string => !!u);
}

export function staleImageUrls(before: string[], uploaded: string[], after: string[]) {
  const keep = new Set(after.filter(Boolean));
  return Array.from(new Set([...before, ...uploaded].filter((u) => !!u && !keep.has(u))));
}
