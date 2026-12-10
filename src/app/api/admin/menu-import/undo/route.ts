import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { undoLastMenuImport } from "@/lib/server/menu-import";
import { HttpError } from "@/lib/server/orders";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ restaurantId?: unknown }>(request)) ?? {};
  if (!isDocId(body.restaurantId)) return jsonError(400, "ID resto gak valid.");
  try {
    const result = await undoLastMenuImport(adminDb(), body.restaurantId, token.email ?? token.uid);
    const { changes, ...rest } = result;
    await catalogChanged(changes, { route: "/api/admin/menu-import/undo" });
    return Response.json({ ok: true, ...rest });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal membatalkan import. Coba lagi ya.");
  }
}

export const POST = withQuota(postHandler);
