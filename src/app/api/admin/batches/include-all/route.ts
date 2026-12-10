import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isDocId } from "@/lib/batch-input";
import { planIncludeAll } from "@/lib/batch-include";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { loadSnapshot } from "@/lib/server/catalog-snapshot";
import { withQuota } from "@/lib/server/quota";

const CHUNK = 400;
const ROUTE = "/api/admin/batches/include-all";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ batchId?: unknown }>(request)) ?? {};
  if (!isDocId(body.batchId)) return jsonError(400, "ID batch gak valid.");
  const batchId = body.batchId;

  const db = adminDb();
  const batchRef = db.collection("batches").doc(batchId);
  const batchSnap = await batchRef.get();
  if (!batchSnap.exists) return jsonError(404, "Batch gak ketemu.");
  const { restaurants, products } = await loadSnapshot(db, "public", { route: ROUTE });
  const plan = planIncludeAll(
    batchId,
    restaurants.map((r) => ({ id: r.id, isAvailable: r.isAvailable })),
    products.map((p) => ({ id: p.id, restaurantId: p.restaurantId, isAvailable: p.isAvailable, excludedBatchIds: p.excludedBatchIds })),
  );

  try {
    let i = 0;
    do {
      const batch = db.batch();
      if (i === 0) batch.update(batchRef, { restaurantIds: plan.restaurantIds, updatedAt: FieldValue.serverTimestamp() });
      for (const id of plan.unexclude.slice(i, i + CHUNK)) batch.update(db.collection("products").doc(id), { excludedBatchIds: FieldValue.arrayRemove(batchId) });
      await batch.commit();
      i += CHUNK;
    } while (i < plan.unexclude.length);
  } catch {
    return jsonError(500, "Gagal memasukkan semua resto dan menu. Coba lagi ya.");
  }
  await catalogChanged({ batches: [batchId], products: plan.unexclude }, { route: ROUTE });
  return Response.json({ ok: true, restaurantCount: plan.restaurantCount, productCount: plan.productCount, unexcluded: plan.unexclude.length, name: batchSnap.data()?.name ?? "" });
}

export const POST = withQuota(postHandler);
