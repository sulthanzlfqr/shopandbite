import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { validatePlaceBody } from "@/lib/server/queue-places";
import { expireTags } from "@/lib/server/revalidate";

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const db = adminDb();
  const place = await validatePlaceBody(db, await readJson(request));
  if ("error" in place) return jsonError(400, place.error);
  const ref = db.collection("queuePlaces").doc();
  await ref.set({ ...place, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  expireTags("catalog");
  return Response.json({ id: ref.id }, { status: 201 });
}
