import { adminAuth } from "@/lib/firebase/admin";
import { claimDecision, withoutAdminClaim } from "@/lib/admin-check";
import { jsonError, ownerEmails, verifyAdminRequest } from "@/lib/server/auth";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const decision = claimDecision(token, ownerEmails());
  const auth = adminAuth();
  if (decision === "revoke") {
    const user = await auth.getUser(token.uid);
    await auth.setCustomUserClaims(token.uid, withoutAdminClaim(user.customClaims));
    await auth.revokeRefreshTokens(token.uid);
  }
  if (decision === "revoke" || decision === "deny") return jsonError(403, "Akun ini bukan akun owner Shop and Bite.");
  if (decision === "grant") {
    const user = await auth.getUser(token.uid);
    await auth.setCustomUserClaims(token.uid, { ...(user.customClaims ?? {}), admin: true });
  }
  return Response.json({ admin: true });
}

export const POST = withQuota(postHandler);
