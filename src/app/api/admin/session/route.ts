import { isAdmin, jsonError, verifyAdminRequest } from "@/lib/server/auth";
import { withQuota } from "@/lib/server/quota";

async function getHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Sesi admin udah gak berlaku. Masuk lagi ya.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  return Response.json({ admin: true }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withQuota(getHandler);
