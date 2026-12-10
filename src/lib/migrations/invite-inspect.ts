import { isLegacyInvite } from "../invite-admin";
import { inviteState, parseInviteDoc } from "../reviews";

const ID_PATTERN = /^[a-f0-9]{64}$/;

export type InviteRow = { id: string; data: Record<string, unknown> };
export type ClaimRow = { id: string; data: Record<string, unknown> };

export type InviteSummary = {
  total: number;
  stored: Record<string, number>;
  effective: Record<string, number>;
  byFormat: { lama: number; baru: number };
  effectiveByFormat: Record<string, { lama: number; baru: number }>;
  badId: number;
  missingExpiry: number;
  usedWithoutReview: number;
  claims: number;
  orphanClaims: number;
  inviteReviews: number;
  lastCreatedMs: number;
  lastUsedMs: number;
  lastRevokedMs: number;
};

function ms(v: unknown) {
  const t = v as { toMillis?: () => number } | undefined;
  return typeof t?.toMillis === "function" ? t.toMillis() : 0;
}

export function summarizeInvites(invites: InviteRow[], claims: ClaimRow[], reviewIds: string[], nowMs: number): InviteSummary {
  const stored: Record<string, number> = {};
  const effective: Record<string, number> = {};
  const byFormat = { lama: 0, baru: 0 };
  const effectiveByFormat: Record<string, { lama: number; baru: number }> = {};
  const reviews = new Set(reviewIds);
  const inviteIds = new Set(invites.map((i) => i.id));
  let badId = 0;
  let missingExpiry = 0;
  let usedWithoutReview = 0;
  let lastCreatedMs = 0;
  let lastUsedMs = 0;
  let lastRevokedMs = 0;
  for (const { id, data } of invites) {
    lastCreatedMs = Math.max(lastCreatedMs, ms(data.createdAt));
    lastUsedMs = Math.max(lastUsedMs, ms(data.usedAt));
    lastRevokedMs = Math.max(lastRevokedMs, ms(data.revokedAt));
    const raw = typeof data.status === "string" ? data.status : "(tanpa status)";
    stored[raw] = (stored[raw] ?? 0) + 1;
    const state = inviteState(parseInviteDoc(data), nowMs);
    effective[state] = (effective[state] ?? 0) + 1;
    const format = isLegacyInvite(data) ? "lama" : "baru";
    byFormat[format]++;
    effectiveByFormat[state] ??= { lama: 0, baru: 0 };
    effectiveByFormat[state][format]++;
    if (!ID_PATTERN.test(id)) badId++;
    const exp = data.expiresAt as { toMillis?: unknown } | undefined;
    if (typeof exp?.toMillis !== "function") missingExpiry++;
    if (data.status === "used" && !(typeof data.reviewId === "string" && reviews.has(data.reviewId))) usedWithoutReview++;
  }
  const orphanClaims = claims.filter((c) => typeof c.data.inviteId !== "string" || !inviteIds.has(c.data.inviteId)).length;
  return {
    total: invites.length,
    stored,
    effective,
    byFormat,
    effectiveByFormat,
    badId,
    missingExpiry,
    usedWithoutReview,
    claims: claims.length,
    orphanClaims,
    inviteReviews: reviewIds.filter((r) => r.startsWith("invite_")).length,
    lastCreatedMs,
    lastUsedMs,
    lastRevokedMs,
  };
}

function when(v: number) {
  return v ? `${new Date(v).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB` : "-";
}

export function formatInviteSummary(s: InviteSummary) {
  const lines = [`Dokumen reviewInvites: ${s.total}`, "Status tersimpan:"];
  for (const [k, v] of Object.entries(s.stored).sort()) lines.push(`  ${k}: ${v}`);
  lines.push("Status efektif (yang dilihat customer):");
  for (const [k, v] of Object.entries(s.effective).sort()) lines.push(`  ${k}: ${v}`);
  lines.push(`Format link: lama ${s.byFormat.lama}, baru ${s.byFormat.baru}`, "Status efektif per format (lama / baru):");
  for (const [k, v] of Object.entries(s.effectiveByFormat).sort()) lines.push(`  ${k}: ${v.lama} / ${v.baru}`);
  const reissue = (s.effectiveByFormat.active?.lama ?? 0) + (s.effectiveByFormat.expired?.lama ?? 0);
  lines.push(`Format lama yang bisa dibuat ulang (belum dipakai/dicabut): ${reissue}`);
  lines.push(
    `ID dokumen bukan hash sha256: ${s.badId}`,
    `Tanpa expiresAt yang valid: ${s.missingExpiry}`,
    `Status used tapi ulasannya gak ada: ${s.usedWithoutReview}`,
    `Dokumen inviteClaims: ${s.claims} (yang undangannya gak ada: ${s.orphanClaims})`,
    `Ulasan dari undangan (reviews/invite_*): ${s.inviteReviews}`,
    `Terakhir dibuat: ${when(s.lastCreatedMs)}`,
    `Terakhir dipakai: ${when(s.lastUsedMs)}`,
    `Terakhir dicabut: ${when(s.lastRevokedMs)}`,
  );
  return lines.join("\n");
}
