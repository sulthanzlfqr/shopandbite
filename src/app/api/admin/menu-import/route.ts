import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { summaryText } from "@/lib/menu-import/plan";
import { applyMenuImport, lastMenuImport } from "@/lib/server/menu-import";
import { HttpError } from "@/lib/server/orders";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { withQuota } from "@/lib/server/quota";

const MAX_DEACTIVATE = 400;

async function getHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const restaurantId = new URL(request.url).searchParams.get("restaurantId");
  if (!isDocId(restaurantId)) return jsonError(400, "ID resto gak valid.");
  try {
    return Response.json({ last: await lastMenuImport(adminDb(), restaurantId) });
  } catch {
    return jsonError(500, "Gagal memuat riwayat import.");
  }
}

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ data?: unknown; targetRestaurantId?: unknown; deactivateIds?: unknown; addToBatches?: unknown }>(request)) ?? {};
  if (!body.data || typeof body.data !== "object") return jsonError(400, "Data import kosong.");
  const target = body.targetRestaurantId ?? null;
  if (target !== null && !isDocId(target)) return jsonError(400, "ID resto tujuan gak valid.");
  const ids = body.deactivateIds ?? [];
  if (!Array.isArray(ids) || ids.length > MAX_DEACTIVATE || !ids.every(isDocId)) return jsonError(400, "Daftar produk yang dinonaktifkan gak valid.");
  if (body.addToBatches !== undefined && typeof body.addToBatches !== "boolean") return jsonError(400, "Pilihan batch gak valid.");
  try {
    const result = await applyMenuImport(adminDb(), { data: body.data, targetRestaurantId: target, decisions: { deactivateIds: ids, addToBatches: body.addToBatches !== false } }, token.email ?? token.uid);
    const { changes, ...rest } = result;
    await catalogChanged(changes, { route: "/api/admin/menu-import" });
    return Response.json({ ok: true, ...rest, message: summaryText(result.summary) });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menerapkan import. Gak ada yang berubah, coba lagi ya.");
  }
}

export const GET = withQuota(getHandler);
export const POST = withQuota(postHandler);
