import { normalizeChanges } from "@/lib/catalog-snapshot";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged, listChanged, type ChangeOutcome } from "@/lib/server/catalog-changes";
import { failure, withQuota } from "@/lib/server/quota";
import { isPublicTag } from "@/lib/server/revalidate";

const ROUTE = "/api/admin/revalidate";

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ tags?: unknown; changes?: unknown; ensure?: unknown }>(request)) ?? {};
  if (body.changes !== undefined) {
    const changes = normalizeChanges(body.changes);
    if (!changes) return jsonError(400, "Perubahan katalog gak valid.");
    return respond(await catalogChanged(changes, { route: ROUTE }), "catalog");
  }
  if (body.ensure === true) return respond(await catalogChanged({}, { ensure: true, route: ROUTE }), "catalog");
  if (!Array.isArray(body.tags) || body.tags.length === 0 || body.tags.length > 3 || !body.tags.every(isPublicTag)) return jsonError(400, "Tag gak valid.");
  const tags = Array.from(new Set(body.tags));
  const outcomes = await Promise.all(tags.map((tag) => (tag === "catalog" ? catalogChanged({}, { rebuild: true, route: ROUTE }) : listChanged(tag, [], { route: ROUTE }))));
  const failed = outcomes.find((o) => !o.ok);
  if (failed && !failed.ok) return failure(failed.error, 500, "Gagal memperbarui katalog publik.");
  const version = outcomes[tags.indexOf("catalog")];
  return Response.json({ ok: true, tags, version: version?.ok ? version.snapshot?.version ?? null : null });
}

function respond(outcome: ChangeOutcome, tag: string) {
  if (!outcome.ok) return failure(outcome.error, 500, "Gagal memperbarui katalog publik.");
  return Response.json({ ok: true, tags: [tag], version: outcome.snapshot?.version ?? null });
}

export const POST = withQuota(postHandler);
