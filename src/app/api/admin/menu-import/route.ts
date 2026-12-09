import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { applyMenuImport, ImportError, isImportId, lastMenuImport } from "@/lib/menu-import/apply";
import { summaryText } from "@/lib/menu-import/plan";
import { firestoreImportStore, importDeps } from "@/lib/server/menu-import";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { expireTags } from "@/lib/server/revalidate";

export const maxDuration = 60;

const MAX_DEACTIVATE = 400;

export async function GET(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const restaurantId = new URL(request.url).searchParams.get("restaurantId");
  if (!isDocId(restaurantId)) return jsonError(400, "ID resto gak valid.");
  try {
    return Response.json({ last: await lastMenuImport(firestoreImportStore(adminDb()), restaurantId) });
  } catch {
    return jsonError(500, "Gagal memuat riwayat import.");
  }
}

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ data?: unknown; targetRestaurantId?: unknown; deactivateIds?: unknown; addToBatches?: unknown; importId?: unknown }>(request)) ?? {};
  if (!body.data || typeof body.data !== "object") return jsonError(400, "Data import kosong.");
  if (!isImportId(body.importId)) return jsonError(400, "ID import gak valid. Muat ulang halaman lalu coba lagi.");
  const target = body.targetRestaurantId ?? null;
  if (target !== null && !isDocId(target)) return jsonError(400, "ID resto tujuan gak valid.");
  const ids = body.deactivateIds ?? [];
  if (!Array.isArray(ids) || ids.length > MAX_DEACTIVATE || !ids.every(isDocId)) return jsonError(400, "Daftar produk yang dinonaktifkan gak valid.");
  if (body.addToBatches !== undefined && typeof body.addToBatches !== "boolean") return jsonError(400, "Pilihan batch gak valid.");
  try {
    const result = await applyMenuImport(
      firestoreImportStore(adminDb()),
      { data: body.data, targetRestaurantId: target, decisions: { deactivateIds: ids, addToBatches: body.addToBatches !== false }, importId: body.importId },
      token.email ?? token.uid,
      importDeps(() => expireTags("catalog")),
    );
    return Response.json({ ok: true, ...result, message: summaryText(result.summary) });
  } catch (err) {
    if (err instanceof ImportError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menerapkan import. Gak ada yang berubah, coba lagi ya.");
  }
}
