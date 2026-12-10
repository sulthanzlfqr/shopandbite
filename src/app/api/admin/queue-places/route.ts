import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { validatePlaceBody } from "@/lib/server/queue-places";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const db = adminDb();
  const place = await validatePlaceBody(db, await readJson(request));
  if ("error" in place) return jsonError(400, place.error);
  const ref = db.collection("queuePlaces").doc();
  await ref.set({ ...place, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await catalogChanged({ queuePlaces: true }, { route: "/api/admin/queue-places" });
  return Response.json({ id: ref.id }, { status: 201 });
}

export const POST = withQuota(postHandler);
