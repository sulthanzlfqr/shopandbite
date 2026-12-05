import { adminAuth } from "@/lib/firebase/admin";
import { jsonError, ownerEmails, verifyRequest } from "@/lib/server/auth";

export async function POST(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  const email = (token.email ?? "").toLowerCase();
  const isOwner = !!email && token.email_verified === true && ownerEmails().includes(email);
  const auth = adminAuth();
  if (!isOwner) {
    if (token.admin === true) {
      const user = await auth.getUser(token.uid);
      const { admin: _admin, ...rest } = user.customClaims ?? {};
      void _admin;
      await auth.setCustomUserClaims(token.uid, rest);
    }
    return jsonError(403, "Akun ini bukan akun owner Shop and Bite.");
  }
  if (token.admin !== true) {
    const user = await auth.getUser(token.uid);
    await auth.setCustomUserClaims(token.uid, { ...(user.customClaims ?? {}), admin: true });
  }
  return Response.json({ admin: true });
}
