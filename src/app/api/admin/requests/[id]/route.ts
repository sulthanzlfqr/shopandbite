import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { mergeVotes, REQUEST_STATUS_LABEL } from "@/lib/requests";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { requestsChanged } from "@/lib/server/catalog-changes";
import { REQUEST_ID_PATTERN } from "@/lib/server/requests";
import type { RequestStatus } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

type Body = { action?: unknown; status?: unknown; restaurantId?: unknown; targetId?: unknown };

async function postHandler(request: Request, ctx: RouteContext<"/api/admin/requests/[id]">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = (await ctx.params).id;
  if (!REQUEST_ID_PATTERN.test(id)) return jsonError(404, "Request gak ketemu.");
  const body = (await readJson<Body>(request)) ?? {};
  const db = adminDb();
  const ref = db.collection("restaurantRequests").doc(id);
  const by = token.email ?? token.uid;

  try {
    if (body.action === "set-status") {
      if (typeof body.status !== "string" || !(body.status in REQUEST_STATUS_LABEL)) return jsonError(400, "Status gak valid.");
      const status = body.status as RequestStatus;
      let restaurant: { restaurantId: string | null; restaurantSlug: string | null } = { restaurantId: null, restaurantSlug: null };
      if (status === "added") {
        if (typeof body.restaurantId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(body.restaurantId)) return jsonError(400, "Pilih resto yang udah masuk.");
        const snap = await db.collection("restaurants").doc(body.restaurantId).get();
        if (!snap.exists) return jsonError(404, "Resto gak ketemu.");
        restaurant = { restaurantId: snap.id, restaurantSlug: String(snap.data()?.slug ?? "") };
      }
      await db.runTransaction(async (tx) => {
        if (!(await tx.get(ref)).exists) throw new HttpError(404, "Request gak ketemu.");
        tx.update(ref, { status, ...restaurant, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      });
      await requestsChanged([id]);
      return Response.json({ ok: true });
    }

    if (body.action === "merge") {
      if (typeof body.targetId !== "string" || !REQUEST_ID_PATTERN.test(body.targetId) || body.targetId === id) return jsonError(400, "Pilih request tujuan yang beda.");
      const targetRef = db.collection("restaurantRequests").doc(body.targetId);
      const total = await db.runTransaction(async (tx) => {
        const [source, target, sourceVotes, targetVotes] = await Promise.all([tx.get(ref), tx.get(targetRef), tx.get(ref.collection("votes")), tx.get(targetRef.collection("votes"))]);
        if (!source.exists || !target.exists) throw new HttpError(404, "Request gak ketemu.");
        if (sourceVotes.size * 2 + 3 > 490) throw new HttpError(400, "Vote-nya kebanyakan buat digabung sekaligus.");
        const merged = mergeVotes(
          sourceVotes.docs.map((d) => d.id),
          targetVotes.docs.map((d) => d.id),
        );
        for (const uid of merged.add) tx.set(targetRef.collection("votes").doc(uid), { uid, mergedFrom: id, createdAt: FieldValue.serverTimestamp() });
        for (const d of sourceVotes.docs) tx.delete(d.ref);
        tx.update(targetRef, { voteCount: merged.total, mergedIds: FieldValue.arrayUnion(id), updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
        tx.delete(ref);
        return merged.total;
      });
      await requestsChanged([id, body.targetId]);
      return Response.json({ ok: true, voteCount: total });
    }

    if (body.action === "delete") {
      const snap = await ref.get();
      if (!snap.exists) return jsonError(404, "Request gak ketemu.");
      await db.recursiveDelete(ref);
      await requestsChanged([id]);
      return Response.json({ ok: true });
    }
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan perubahan. Coba lagi ya.");
  }
  return jsonError(400, "Aksi gak valid.");
}

export const POST = withQuota(postHandler);
