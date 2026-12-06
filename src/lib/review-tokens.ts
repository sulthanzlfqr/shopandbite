import { createHash, randomBytes } from "node:crypto";
import { TOKEN_PATTERN } from "./reviews";

export function generateInviteToken() {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function inviteIdFromToken(raw: unknown) {
  return typeof raw === "string" && TOKEN_PATTERN.test(raw) ? hashInviteToken(raw) : null;
}

export const INVITE_ID_PATTERN = /^[a-f0-9]{64}$/;

export function reviewIdFor(source: "order" | "invite", key: string) {
  return source === "order" ? `order_${key}` : `invite_${key.slice(0, 40)}`;
}
