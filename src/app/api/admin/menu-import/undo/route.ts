import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { undoLastMenuImport } from "@/lib/server/menu-import";
import { HttpError } from "@/lib/server/orders";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { expireTags } from "@/lib/server/revalidate";

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ restaurantId?: unknown }>(request)) ?? {};
  if (!isDocId(body.restaurantId)) return jsonError(400, "ID resto gak valid.");
  try {
    const result = await undoLastMenuImport(adminDb(), body.restaurantId, token.email ?? token.uid);
    expireTags("catalog");
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal membatalkan import. Coba lagi ya.");
  }
}
