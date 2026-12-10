import { adminDb } from "@/lib/firebase/admin";
import { privateFileResponse } from "@/lib/server/private-file";
import { isAdmin, jsonError, verifyAdminRequest } from "@/lib/server/auth";
import { normalizeOrderId } from "@/lib/server/orders";
import { withQuota } from "@/lib/server/quota";

async function getHandler(request: Request, ctx: RouteContext<"/api/orders/[id]/proof-url">) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const id = normalizeOrderId((await ctx.params).id);
  if (!id) return jsonError(404, "Pesanan gak ketemu.");
  const snap = await adminDb().collection("orders").doc(id).get();
  const proof = snap.data()?.proof as { key?: string } | null | undefined;
  if (!proof?.key) return jsonError(404, "Belum ada bukti bayar yang diupload.");
  return privateFileResponse(request, proof.key);
}

export const GET = withQuota(getHandler);
