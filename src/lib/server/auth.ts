import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth } from "@/lib/firebase/admin";
import { isAdminToken, parseOwnerEmails, verifyBearer } from "@/lib/admin-check";

export function verifyRequest(request: Request, checkRevoked = false): Promise<DecodedIdToken | null> {
  return verifyBearer(request.headers.get("authorization"), (idToken, revoked) => adminAuth().verifyIdToken(idToken, revoked), checkRevoked);
}

export function verifyAdminRequest(request: Request) {
  return verifyRequest(request, true);
}

export function isAdmin(token: DecodedIdToken | null): token is DecodedIdToken {
  return isAdminToken(token, ownerEmails());
}

export function ownerEmails() {
  return parseOwnerEmails(process.env.OWNER_EMAILS);
}

export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
