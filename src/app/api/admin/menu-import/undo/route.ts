import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { ImportError, undoLastMenuImport } from "@/lib/menu-import/apply";
import { firestoreImportStore, importDeps } from "@/lib/server/menu-import";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { expireTags } from "@/lib/server/revalidate";

export const maxDuration = 60;

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ restaurantId?: unknown }>(request)) ?? {};
  if (!isDocId(body.restaurantId)) return jsonError(400, "ID resto gak valid.");
  try {
    const result = await undoLastMenuImport(firestoreImportStore(adminDb()), body.restaurantId, token.email ?? token.uid, importDeps(() => expireTags("catalog")));
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof ImportError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal membatalkan import. Coba lagi ya.");
  }
}
