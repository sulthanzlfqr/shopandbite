import { validateOpeningHours, type OpeningHours } from "./opening-hours";
import type { Restaurant } from "./types";

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

export const INSTAGRAM_ERROR = "Username Instagram cuma boleh huruf, angka, titik, dan underscore (maks 30 karakter), tanpa @.";

export function normalizeInstagram(raw: unknown): string | { error: string } {
  if (raw === null || raw === undefined) return "";
  if (typeof raw !== "string") return { error: INSTAGRAM_ERROR };
  let value = raw.trim();
  if (!value) return "";
  value = value.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^instagram\.com\//i, "");
  value = value.replace(/^@+/, "").replace(/[/?#].*$/, "");
  if (!HANDLE.test(value)) return { error: INSTAGRAM_ERROR };
  return value;
}

export type RestaurantInfoInput = { instagram: string; openingHours: OpeningHours | null };

export function applyRestaurantInfo<R extends Pick<Restaurant, "instagram" | "openingHours">>(restaurant: R, input: RestaurantInfoInput): { restaurant: R } | { errors: Partial<Record<"instagram" | "openingHours", string>> } {
  const errors: Partial<Record<"instagram" | "openingHours", string>> = {};
  const instagram = normalizeInstagram(input.instagram);
  if (typeof instagram !== "string") errors.instagram = instagram.error;
  let openingHours: OpeningHours | null = null;
  if (input.openingHours) {
    const checked = validateOpeningHours(input.openingHours);
    if ("error" in checked) errors.openingHours = checked.error;
    else openingHours = checked;
  }
  if (Object.keys(errors).length) return { errors };
  return { restaurant: { ...restaurant, instagram: typeof instagram === "string" && instagram ? instagram : null, openingHours } };
}
