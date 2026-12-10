import "server-only";

import { adminDb } from "@/lib/firebase/admin";
import { firestoreFailure } from "@/lib/invite-admin";
import { clientIp } from "@/lib/rate/public";
import { PUBLIC_RATE_MESSAGE } from "@/lib/rate/rules";
import { hashInviteToken } from "@/lib/review-tokens";
import { INVITE_ERROR, inviteCheck, normalizeInviteToken, type InviteCheckState } from "@/lib/reviews";
import { inviteLimiter } from "@/lib/server/public-limit";
import { inviteDocFrom } from "@/lib/server/reviews";

export type InviteView = { token: string | null; check: { state: InviteCheckState; error?: string } | { state: "error"; error: string } };

export async function loadInviteView(raw: string, headers: Headers): Promise<InviteView> {
  const token = normalizeInviteToken(raw);
  if (!token) return { token: null, check: { state: "invalid", error: INVITE_ERROR.invalid } };
  const limit = await inviteLimiter.limit(clientIp(headers));
  if (!limit.success) return { token, check: { state: "error", error: PUBLIC_RATE_MESSAGE } };
  try {
    const snap = await adminDb().collection("reviewInvites").doc(hashInviteToken(token)).get();
    return { token, check: inviteCheck(inviteDocFrom(snap.data()), Date.now(), false) };
  } catch (err) {
    return { token, check: { state: "error", error: firestoreFailure(err, "ngecek link").error } };
  }
}
