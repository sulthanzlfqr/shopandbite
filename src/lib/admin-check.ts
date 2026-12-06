export type AdminTokenLike = { uid?: string; email?: string; email_verified?: boolean; admin?: unknown };

export function parseOwnerEmails(raw: string | undefined) {
  return (raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isOwnerToken(token: AdminTokenLike | null | undefined, owners: string[]) {
  const email = (token?.email ?? "").trim().toLowerCase();
  return !!email && token?.email_verified === true && owners.includes(email);
}

export function isAdminToken(token: AdminTokenLike | null | undefined, owners: string[]) {
  return !!token && token.admin === true && isOwnerToken(token, owners);
}

export type ClaimDecision = "grant" | "keep" | "revoke" | "deny";

export function claimDecision(token: AdminTokenLike, owners: string[]): ClaimDecision {
  if (isOwnerToken(token, owners)) return token.admin === true ? "keep" : "grant";
  return token.admin === true ? "revoke" : "deny";
}

export function withoutAdminClaim(claims: Record<string, unknown> | undefined) {
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(claims ?? {})) if (k !== "admin") next[k] = v;
  return next;
}

export type VerifyFn<T> = (idToken: string, checkRevoked: boolean) => Promise<T>;

export async function verifyBearer<T>(header: string | null, verify: VerifyFn<T>, checkRevoked: boolean): Promise<T | null> {
  const match = (header ?? "").match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    return await verify(match[1], checkRevoked);
  } catch {
    return null;
  }
}
