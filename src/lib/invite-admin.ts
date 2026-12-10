import { INVITE_DEFAULT_DAYS, INVITE_MAX_DAYS } from "./reviews";

export const INVITE_FORMAT_V2 = "v2";
export const REISSUE_MAX = 100;
export const REVOKE_CHUNK = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

type Stored = Record<string, unknown> | null | undefined;
export type Decision = { ok: true; already?: boolean } | { ok: false; status: number; error: string; code: string };

export function isLegacyInvite(data: Stored) {
  return !!data && data.format !== INVITE_FORMAT_V2;
}

export function revokeDecision(data: Stored): Decision {
  if (!data) return { ok: false, status: 404, code: "missing", error: "Link gak ketemu. Mungkin udah dihapus atau ID-nya salah." };
  if (data.status === "used") return { ok: false, status: 409, code: "used", error: "Link ini udah dipakai pelanggan buat kirim ulasan, jadi gak bisa dicabut." };
  if (data.status === "revoked") return { ok: true, already: true };
  return { ok: true };
}

export function reissueDecision(data: Stored): Decision {
  if (!data) return { ok: false, status: 404, code: "missing", error: "Link lama gak ketemu." };
  if (data.status === "used") return { ok: false, status: 409, code: "used", error: "Link ini udah dipakai pelanggan, gak perlu dibuat ulang." };
  if (data.status === "revoked" && typeof data.replacedBy === "string") return { ok: false, status: 409, code: "reissued", error: "Link ini udah pernah dibuat ulang. Pakai link barunya." };
  return { ok: true };
}

function millis(v: unknown) {
  const t = v as { toMillis?: () => number } | undefined;
  return typeof t?.toMillis === "function" ? t.toMillis() : 0;
}

export function reissueDays(data: Stored) {
  const created = millis(data?.createdAt);
  const expires = millis(data?.expiresAt);
  if (!created || !expires || expires <= created) return INVITE_DEFAULT_DAYS;
  return Math.min(INVITE_MAX_DAYS, Math.max(1, Math.round((expires - created) / DAY_MS)));
}

export function reissuable(data: Stored) {
  return reissueDecision(data).ok && data?.status === "active";
}

export function firestoreFailure(err: unknown, action: string): { status: number; error: string; code: string } {
  const code = (err as { code?: unknown })?.code;
  if (code === 8 || code === "resource-exhausted") return { status: 503, code: "quota", error: `Gagal ${action}: kuota database Firestore lagi habis. Biasanya pulih sendiri setelah reset harian (sekitar pukul 15.00 WIB), atau naikkan paket Firebase.` };
  if (code === 14 || code === 4 || code === "unavailable" || code === "deadline-exceeded") return { status: 503, code: "unavailable", error: `Gagal ${action}: database lagi gak bisa dihubungi. Coba lagi sebentar lagi.` };
  if (code === 7 || code === "permission-denied") return { status: 500, code: "permission", error: `Gagal ${action}: server gak punya izin ke database. Cek kredensial Firebase Admin di Vercel.` };
  return { status: 500, code: "unknown", error: `Gagal ${action}. Coba lagi ya.` };
}
