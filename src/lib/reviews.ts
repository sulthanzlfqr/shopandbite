import type { Order, Review, ReviewHideReason, ReviewInviteStatus, ReviewNameStyle, ReviewSource, ReviewStats, ReviewStatus } from "./types";

export const REVIEW_BADGE: Record<ReviewSource, string> = {
  order: "Pesanan terverifikasi",
  invite: "Pelanggan setia",
};

export const HIDE_REASON_LABEL: Record<ReviewHideReason, string> = {
  spam: "Spam",
  abusive: "Kata kasar",
  "personal-data": "Data pribadi",
  irrelevant: "Tidak relevan",
  "test-order": "Order tes",
};

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  pending: "Menunggu",
  published: "Dipublish",
  hidden: "Disembunyikan",
};

export const INVITE_STATUS_LABEL: Record<ReviewInviteStatus, string> = {
  active: "Belum dipakai",
  used: "Sudah dipakai",
  expired: "Kedaluwarsa",
  revoked: "Dicabut",
};

export const NAME_STYLE_LABEL: Record<ReviewNameStyle, string> = {
  full: "Nama lengkap",
  first: "Nama depan aja",
  initials: "Inisial",
};

export const REVIEW_LIMIT = 5;
export const REVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;
export const INVITE_DEFAULT_DAYS = 30;
export const INVITE_MAX_DAYS = 365;
export const INVITE_BULK_MAX = 50;
export const TOKEN_PATTERN = /^(?:[A-Za-z0-9]{22}|[A-Za-z0-9_-]{32,128})$/;
export const NEW_TOKEN_PATTERN = /^[A-Za-z0-9]{22}$/;
const INVISIBLE = /[\s\u00A0\u200B-\u200D\u2060\uFEFF]/g;

export function normalizeInviteToken(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  let value = raw;
  try {
    value = decodeURIComponent(value);
  } catch {}
  value = value.replace(INVISIBLE, "").replace(/^[^A-Za-z0-9_-]+/, "").replace(/[^A-Za-z0-9]+$/, "");
  return TOKEN_PATTERN.test(value) ? value : null;
}
export const PHOTO_MAX = 5 * 1024 * 1024;
export const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function inviteMessage(link: string) {
  return `Halo kak! Makasih udah langganan jastip di Shop and Bite. Boleh minta ulasan jujurnya lewat link ini ya:\n\n${link}\n\nCukup isi sekali, makasih banyak!`;
}

export function displayNameFor(fullName: string, style: ReviewNameStyle) {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "Pelanggan";
  if (style === "first") return words[0];
  if (style === "initials") return words.slice(0, 3).map((w) => `${w[0].toUpperCase()}.`).join(" ");
  return words.join(" ").slice(0, 60);
}

export type ReviewInput = { rating: number; text: string; nameStyle: ReviewNameStyle; favoriteRestaurantId: string | null; photoKey: string | null };

export function parseReviewInput(raw: unknown): ReviewInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data ulasan gak valid." };
  const b = raw as Record<string, unknown>;
  if (typeof b.rating !== "number" || !Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) return { error: "Pilih rating 1 sampai 5 bintang." };
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (text.length < 10) return { error: "Ulasan minimal 10 karakter ya." };
  if (text.length > 500) return { error: "Ulasan maksimal 500 karakter." };
  if (b.nameStyle !== "full" && b.nameStyle !== "first" && b.nameStyle !== "initials") return { error: "Pilih cara nama kamu ditampilkan." };
  let favoriteRestaurantId: string | null = null;
  if (b.favoriteRestaurantId !== undefined && b.favoriteRestaurantId !== null && b.favoriteRestaurantId !== "") {
    if (typeof b.favoriteRestaurantId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(b.favoriteRestaurantId)) return { error: "Resto favorit gak valid." };
    favoriteRestaurantId = b.favoriteRestaurantId;
  }
  let photoKey: string | null = null;
  if (b.photoKey !== undefined && b.photoKey !== null && b.photoKey !== "") {
    if (typeof b.photoKey !== "string") return { error: "Foto gak valid." };
    photoKey = b.photoKey;
  }
  return { rating: b.rating, text, nameStyle: b.nameStyle, favoriteRestaurantId, photoKey };
}

export function photoKeyPattern(uid: string) {
  return new RegExp(`^review-photos/${uid.replace(/[^A-Za-z0-9_-]/g, "")}/[a-f0-9-]{36}\\.(jpg|png|webp)$`);
}

export function canReviewOrder(order: (Pick<Order, "customerId" | "status"> & { isTest?: boolean | null }) | null | undefined, uid: string) {
  if (!order || order.customerId !== uid) return { ok: false as const, error: "Pesanan gak ketemu.", status: 404 };
  if (order.isTest === true) return { ok: false as const, error: "Order tes gak bisa diulas.", status: 409 };
  if (order.status !== "completed") return { ok: false as const, error: "Ulasan baru bisa dikasih setelah pesanan selesai.", status: 409 };
  return { ok: true as const };
}

export type InviteDoc = { status: "active" | "used" | "revoked"; expiresAtMs: number };

const INVITE_STATUSES = ["active", "used", "revoked"] as const;

export function parseInviteDoc(d: Record<string, unknown> | undefined | null): InviteDoc | null {
  if (!d) return null;
  const status = INVITE_STATUSES.find((s) => s === d.status);
  if (!status) return null;
  const exp = d.expiresAt as { toMillis?: () => number } | undefined;
  return { status, expiresAtMs: typeof exp?.toMillis === "function" ? exp.toMillis() : 0 };
}

export type InviteState = ReviewInviteStatus | "missing";
export type InviteCheckState = InviteState | "invalid" | "claimed";

export function inviteState(invite: InviteDoc | null | undefined, nowMs: number): InviteState {
  if (!invite) return "missing";
  if (invite.status === "revoked") return "revoked";
  if (invite.status === "used") return "used";
  if (invite.expiresAtMs <= nowMs) return "expired";
  return "active";
}

export const INVITE_ERROR: Record<Exclude<InviteCheckState, "active">, string> = {
  invalid: "Alamat link-nya gak lengkap atau salah ketik. Buka lagi link dari pesan admin, jangan diketik ulang ya.",
  missing: "Link ulasan ini gak ketemu. Mungkin salah salin; minta link baru ke admin ya.",
  used: "Link ulasan ini udah dipakai buat kirim ulasan. Satu link cuma bisa dipakai sekali.",
  expired: "Link ulasan ini udah kedaluwarsa. Minta link baru ke admin ya.",
  revoked: "Link ulasan ini udah dicabut admin.",
  claimed: "Akun Google ini udah pernah kasih ulasan lewat link undangan. Satu akun cuma bisa pakai satu link; coba masuk pakai akun lain.",
};

export function inviteUrl(base: string, token: string) {
  return `${base.replace(/\/+$/, "")}/u/${encodeURIComponent(token)}`;
}

export function inviteTitle(state: InviteCheckState) {
  if (state === "active") return null;
  if (state === "invalid") return "Link gak valid";
  if (state === "missing") return "Link gak ketemu";
  if (state === "claimed") return "Akun ini udah pernah kasih ulasan";
  return "Link ini udah gak berlaku";
}

export function inviteCheck(invite: InviteDoc | null | undefined, nowMs: number, accountAlreadyClaimed: boolean): { state: InviteCheckState; error?: string } {
  const state = inviteState(invite, nowMs);
  if (state === "active" && accountAlreadyClaimed) return { state: "claimed", error: INVITE_ERROR.claimed };
  return state === "active" ? { state } : { state, error: INVITE_ERROR[state] };
}

export function claimInvite(invite: InviteDoc | null | undefined, nowMs: number, accountAlreadyClaimed: boolean) {
  const state = inviteState(invite, nowMs);
  if (state !== "active") return { ok: false as const, error: INVITE_ERROR[state], status: state === "missing" ? 404 : 410 };
  if (accountAlreadyClaimed) return { ok: false as const, error: INVITE_ERROR.claimed, status: 409 };
  return { ok: true as const };
}

export type ModerationInput = { action?: unknown; reason?: unknown; reply?: unknown; [key: string]: unknown };

const MODERATION_KEYS = ["status", "hiddenReason", "publishedAt", "reply", "moderatedBy", "moderatedAt"] as const;

export function moderateReview(review: Pick<Review, "status" | "rating">, input: ModerationInput, by: string, now: string): { patch: Record<string, unknown>; statsDelta: -1 | 0 | 1 } | { error: string } {
  const patch: Record<string, unknown> = { moderatedBy: by, moderatedAt: now };
  let statsDelta: -1 | 0 | 1 = 0;
  if (input.action === "publish") {
    patch.status = "published";
    patch.hiddenReason = null;
    patch.publishedAt = now;
    if (review.status !== "published") statsDelta = 1;
  } else if (input.action === "hide") {
    if (typeof input.reason !== "string" || !(input.reason in HIDE_REASON_LABEL)) return { error: "Pilih alasan kenapa ulasan disembunyikan." };
    patch.status = "hidden";
    patch.hiddenReason = input.reason;
    if (review.status === "published") statsDelta = -1;
  } else if (input.action === "reply") {
    const text = typeof input.reply === "string" ? input.reply.trim() : "";
    if (text.length > 500) return { error: "Balasan maksimal 500 karakter." };
    patch.reply = text ? { text, at: now } : null;
  } else return { error: "Aksi gak valid." };
  for (const key of Object.keys(patch)) if (!(MODERATION_KEYS as readonly string[]).includes(key)) delete patch[key];
  return { patch, statsDelta };
}

export function applyStats(stats: Partial<ReviewStats> | undefined, rating: number, delta: -1 | 0 | 1): ReviewStats {
  const byRating = { ...(stats?.byRating ?? {}) };
  const key = String(rating);
  byRating[key] = Math.max(0, (byRating[key] ?? 0) + delta);
  return { count: Math.max(0, (stats?.count ?? 0) + delta), sum: Math.max(0, (stats?.sum ?? 0) + rating * delta), byRating };
}

export function averageRating(stats: Pick<ReviewStats, "count" | "sum"> | null | undefined) {
  if (!stats || stats.count <= 0) return 0;
  return Math.round((stats.sum / stats.count) * 10) / 10;
}
