import { createHash, randomBytes } from "node:crypto";
import { normalizeInviteToken } from "./reviews";

export const TOKEN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const TOKEN_LENGTH = 22;

export function generateInviteToken(length = TOKEN_LENGTH) {
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte >= 248) continue;
      out += TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function inviteIdFromToken(raw: unknown) {
  const token = normalizeInviteToken(raw);
  return token ? hashInviteToken(token) : null;
}

export const INVITE_ID_PATTERN = /^[a-f0-9]{64}$/;

export function reviewIdFor(source: "order" | "invite", key: string) {
  return source === "order" ? `order_${key}` : `invite_${key.slice(0, 40)}`;
}
