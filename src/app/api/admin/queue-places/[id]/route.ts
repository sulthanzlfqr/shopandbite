import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { validatePlaceBody } from "@/lib/server/queue-places";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { withQuota } from "@/lib/server/quota";

const ID = /^[A-Za-z0-9_-]{1,80}$/;

async function guard(request: Request, ctx: RouteContext<"/api/admin/queue-places/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return { denied: jsonError(401, "Kamu perlu masuk dulu.") };
  if (!isAdmin(token)) return { denied: jsonError(403, "Khusus owner.") };
  const { id } = await ctx.params;
  if (!ID.test(id)) return { denied: jsonError(404, "Tempat antri gak ketemu.") };
  return { id };
}

async function putHandler(request: Request, ctx: RouteContext<"/api/admin/queue-places/[id]">) {
  const g = await guard(request, ctx);
  if ("denied" in g) return g.denied;
  const db = adminDb();
  const ref = db.collection("queuePlaces").doc(g.id);
  if (!(await ref.get()).exists) return jsonError(404, "Tempat antri gak ketemu.");
  const place = await validatePlaceBody(db, await readJson(request));
  if ("error" in place) return jsonError(400, place.error);
  await ref.set({ ...place, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await catalogChanged({ queuePlaces: true }, { route: "/api/admin/queue-places/[id]" });
  return Response.json({ ok: true });
}

async function deleteHandler(request: Request, ctx: RouteContext<"/api/admin/queue-places/[id]">) {
  const g = await guard(request, ctx);
  if ("denied" in g) return g.denied;
  await adminDb().collection("queuePlaces").doc(g.id).delete();
  await catalogChanged({ queuePlaces: true }, { route: "/api/admin/queue-places/[id]" });
  return Response.json({ ok: true });
}

export const PUT = withQuota(putHandler);
export const DELETE = withQuota(deleteHandler);
