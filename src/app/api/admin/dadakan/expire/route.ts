import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, verifyAdminRequest } from "@/lib/server/auth";
import { finalizeAllExpiredDadakan } from "@/lib/server/dadakan";

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const expired = await finalizeAllExpiredDadakan(adminDb());
  return Response.json({ expired });
}
