import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { expireTags, isPublicTag } from "@/lib/server/revalidate";

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ tags?: unknown }>(request)) ?? {};
  if (!Array.isArray(body.tags) || body.tags.length === 0 || body.tags.length > 3 || !body.tags.every(isPublicTag)) return jsonError(400, "Tag gak valid.");
  const tags = Array.from(new Set(body.tags));
  expireTags(...tags);
  return Response.json({ ok: true, tags });
}
