import { adminDb } from "@/lib/firebase/admin";
import { inviteIdFromToken } from "@/lib/review-tokens";
import { INVITE_ERROR, inviteCheck } from "@/lib/reviews";
import { readJson, verifyRequest } from "@/lib/server/auth";
import { inviteDocFrom } from "@/lib/server/reviews";
import { checkPublicLimit, inviteLimiter } from "@/lib/server/public-limit";
import { clientIp } from "@/lib/rate/public";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(request: Request) {
  const limited = await checkPublicLimit(inviteLimiter, clientIp(request.headers));
  if (limited) {
    limited.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    return limited;
  }
  const body = (await readJson<{ token?: unknown }>(request)) ?? {};
  const id = inviteIdFromToken(body.token);
  if (!id) return Response.json({ state: "invalid", error: INVITE_ERROR.invalid }, { headers: NO_STORE });
  const db = adminDb();
  const user = request.headers.get("authorization") ? await verifyRequest(request).catch(() => null) : null;
  const [snap, claim] = await Promise.all([db.collection("reviewInvites").doc(id).get(), user ? db.collection("inviteClaims").doc(user.uid).get() : Promise.resolve(null)]);
  return Response.json(inviteCheck(inviteDocFrom(snap.data()), Date.now(), !!claim?.exists), { headers: NO_STORE });
}
