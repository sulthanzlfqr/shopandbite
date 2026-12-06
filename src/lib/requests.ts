import type { RequestStatus } from "./types";

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  review: "Lagi direview",
  published: "Dibuka buat vote",
  planned: "Direncanakan",
  added: "Udah masuk",
  rejected: "Ditolak",
};

export const PUBLIC_REQUEST_STATUSES: RequestStatus[] = ["published", "planned", "added", "rejected"];
export const VOTABLE_STATUSES: RequestStatus[] = ["published", "planned"];

export const REQUEST_DAILY_LIMIT = 3;
export const REQUEST_WINDOW_MS = 24 * 60 * 60 * 1000;

export function normalizeInstagram(raw: unknown) {
  if (typeof raw !== "string") return null;
  let v = raw.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "").replace(/^(www\.)?instagram\.com\//, "").replace(/^@+/, "");
  v = v.split(/[/?#]/)[0];
  return /^[a-z0-9._]{1,30}$/.test(v) && !/^\.|\.$|\.\./.test(v) ? v : null;
}

export function requestIdFor(instagram: string) {
  return `ig_${instagram.replace(/\./g, "_dot_")}`;
}

function text(raw: unknown, max: number) {
  const v = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  return v.length > max ? null : v;
}

export function parseRequestInput(raw: unknown): { name: string; instagram: string; menu: string; reason: string } | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data request gak valid." };
  const b = raw as Record<string, unknown>;
  const name = text(b.name, 80);
  if (!name || name.length < 2) return { error: "Nama resto minimal 2 karakter." };
  const instagram = normalizeInstagram(b.instagram);
  if (!instagram) return { error: "Username Instagram resto belum valid. Contoh: @rotimacan" };
  const menu = text(b.menu, 200);
  if (menu === null) return { error: "Menu yang diincar maksimal 200 karakter." };
  const reason = text(b.reason, 300);
  if (reason === null) return { error: "Alasan maksimal 300 karakter." };
  return { name, instagram, menu, reason };
}

export function toggleVote(current: { voted: boolean; voteCount: number }) {
  return current.voted ? { voted: false, voteCount: Math.max(0, current.voteCount - 1) } : { voted: true, voteCount: current.voteCount + 1 };
}

export function mergeVotes(sourceUids: string[], targetUids: string[]) {
  const target = new Set(targetUids);
  const add = Array.from(new Set(sourceUids)).filter((uid) => !target.has(uid));
  return { add, total: target.size + add.length };
}

export function sortRequests<T extends { voteCount: number; createdAt: string; status: RequestStatus }>(list: T[]) {
  const rank = (s: RequestStatus) => (s === "rejected" ? 1 : 0);
  return [...list].sort((a, b) => rank(a.status) - rank(b.status) || b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt));
}
