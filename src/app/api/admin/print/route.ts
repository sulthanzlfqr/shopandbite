import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { withQuota } from "@/lib/server/quota";

const MAX = 300;

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ orderIds?: unknown }>(request)) ?? {};
  if (!Array.isArray(body.orderIds) || body.orderIds.length === 0 || body.orderIds.length > MAX) return jsonError(400, `Pilih 1 sampai ${MAX} pesanan.`);
  const ids = Array.from(new Set(body.orderIds.map(normalizeOrderId)));
  if (ids.some((id) => !id)) return jsonError(400, "Nomor pesanan gak valid.");

  const db = adminDb();
  const snaps = await db.getAll(...(ids as string[]).map((id) => db.collection("orders").doc(id)));
  const existing = snaps.filter((s) => s.exists && s.data()?.orderType !== "antri");
  const by = token.email ?? token.uid;
  for (let i = 0; i < existing.length; i += 400) {
    const batch = db.batch();
    existing.slice(i, i + 400).forEach((s) => batch.update(s.ref, { printedAt: FieldValue.serverTimestamp(), printedBy: by }));
    await batch.commit();
  }
  return Response.json({ marked: existing.length });
}

export const POST = withQuota(postHandler);
