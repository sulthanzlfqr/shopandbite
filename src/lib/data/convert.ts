import type { Timestamp } from "firebase/firestore";
import { QUOTA_MESSAGE } from "../firestore-quota";

const jakarta = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function toLocalIso(date: Date) {
  const p = Object.fromEntries(jakarta.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const ZONED = /(Z|[+-]d{2}:?d{2})$/i;

export function localIsoFromString(value: string) {
  if (!ZONED.test(value)) return value;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? value : toLocalIso(new Date(ms));
}

export function tsToLocal(value: unknown) {
  if (value && typeof value === "object" && "toDate" in value) return toLocalIso((value as Timestamp).toDate());
  if (value instanceof Date) return toLocalIso(value);
  if (typeof value === "string") return localIsoFromString(value);
  return toLocalIso(new Date());
}

export function tsMillis(value: unknown) {
  if (value && typeof value === "object" && "toMillis" in value) return (value as Timestamp).toMillis();
  return Number.MAX_SAFE_INTEGER;
}

export function firestoreErrorMessage(err: unknown, fallback: string) {
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code === "permission-denied") return "Kamu gak punya akses buat aksi ini.";
  if (code === "unavailable") return "Koneksi ke server terputus. Coba lagi sebentar ya.";
  if (code === "resource-exhausted") return QUOTA_MESSAGE;
  return fallback;
}
