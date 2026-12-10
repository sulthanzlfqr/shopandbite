import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, verifyAdminRequest } from "@/lib/server/auth";
import { autoCompleteOrders } from "@/lib/server/auto-complete";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  try {
    const completed = await autoCompleteOrders(adminDb());
    return Response.json({ completed });
  } catch {
    return jsonError(500, "Gagal menyelesaikan pesanan otomatis. Coba lagi ya.");
  }
}

export const POST = withQuota(postHandler);
