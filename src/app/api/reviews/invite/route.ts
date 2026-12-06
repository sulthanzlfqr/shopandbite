import { adminDb } from "@/lib/firebase/admin";
import { inviteIdFromToken } from "@/lib/review-tokens";
import { INVITE_ERROR, inviteState } from "@/lib/reviews";
import { readJson } from "@/lib/server/auth";
import { inviteDocFrom } from "@/lib/server/reviews";
import { checkPublicLimit, inviteLimiter } from "@/lib/server/public-limit";
import { clientIp } from "@/lib/rate/public";

export async function POST(request: Request) {
  const limited = await checkPublicLimit(inviteLimiter, clientIp(request.headers));
  if (limited) return limited;
  const body = (await readJson<{ token?: unknown }>(request)) ?? {};
  const id = inviteIdFromToken(body.token);
  if (!id) return Response.json({ state: "invalid", error: INVITE_ERROR.invalid });
  const snap = await adminDb().collection("reviewInvites").doc(id).get();
  const state = inviteState(inviteDocFrom(snap.data()), Date.now());
  return Response.json(state === "active" ? { state } : { state, error: INVITE_ERROR[state] });
}
