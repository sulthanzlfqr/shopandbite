import { isAdmin, jsonError, verifyRequest } from "@/lib/server/auth";
import { sendTestNotification } from "@/lib/server/notify";

export async function POST(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const result = await sendTestNotification();
  if (!result.ok) return jsonError(502, result.error);
  return Response.json(result);
}
