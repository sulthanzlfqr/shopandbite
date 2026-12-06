import { MAX_ORIGINAL_SIZE, scaleToFit } from "./image-crop";
import type { CropArea } from "./types";

export type LoadedImage = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function viaElement(blob: Blob): Promise<LoadedImage> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Fotonya gak bisa dibuka. Coba pakai JPG atau PNG ya.");
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

export async function loadImage(blob: Blob): Promise<LoadedImage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" }).catch(() => null);
    if (bitmap) return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }
  return viaElement(blob);
}

export function drawCrop(canvas: HTMLCanvasElement, image: LoadedImage, area: CropArea, rotation: number, width: number, height: number, background?: string) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser ini gak bisa memproses foto.");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  const rad = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));
  const boxW = cos * image.width + sin * image.height;
  const boxH = sin * image.width + cos * image.height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(width / area.width, height / area.height);
  ctx.translate(-area.x + boxW / 2, -area.y + boxH / 2);
  ctx.rotate(rad);
  ctx.drawImage(image.source, -image.width / 2, -image.height / 2);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(canvas: HTMLCanvasElement, quality: number, paint: (background?: string) => void) {
  paint();
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") return webp;
  paint("#ffffff");
  const jpeg = await toBlob(canvas, "image/jpeg", quality);
  if (!jpeg) throw new Error("Gagal memproses foto. Coba lagi ya.");
  return jpeg;
}

export async function normalizeOriginal(blob: Blob) {
  const image = await loadImage(blob);
  try {
    const size = scaleToFit(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser ini gak bisa memproses foto.");
    const out = await encode(canvas, 0.92, (background) => {
      ctx.clearRect(0, 0, size.width, size.height);
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, size.width, size.height);
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image.source, 0, 0, size.width, size.height);
    });
    if (out.size > MAX_ORIGINAL_SIZE) throw new Error("Fotonya terlalu besar, coba pakai foto lain ya.");
    return out;
  } finally {
    image.close();
  }
}

export async function exportCrop(image: LoadedImage, area: CropArea, rotation: number, size: { width: number; height: number }) {
  const canvas = document.createElement("canvas");
  return encode(canvas, 0.85, (background) => drawCrop(canvas, image, area, rotation, size.width, size.height, background));
}

export function putWithProgress(url: string, blob: Blob, onProgress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", blob.type);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(blob.size);
        resolve();
      } else reject(new Error("Upload ke storage gagal. Coba lagi ya."));
    };
    xhr.onerror = () => reject(new Error("Upload gagal. Cek koneksi internetmu, terus coba lagi."));
    xhr.onabort = () => reject(new Error("Upload dibatalkan."));
    xhr.send(blob);
  });
}
