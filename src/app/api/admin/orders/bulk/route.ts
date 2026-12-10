import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError, normalizeOrderId } from "@/lib/server/orders";
import { reviewsChanged } from "@/lib/server/catalog-changes";
import { BULK_MAX, DELETE_MANY_WORD, deleteConfirmOk, reviewIdFor } from "@/lib/test-orders";
import { hardDeleteOrder, markTestOrder, testOrderIds } from "@/lib/server/test-orders";
import { withQuota } from "@/lib/server/quota";

const ACTIONS = ["mark-test", "unmark-test", "delete", "delete-all-test"] as const;
type Action = (typeof ACTIONS)[number];

type Outcome = { id: string; ok: boolean; error?: string; filesRemoved?: number; fileErrors?: number };

function parseIds(raw: unknown) {
  if (!Array.isArray(raw)) return null;
  const ids = Array.from(new Set(raw.map((v) => (typeof v === "string" ? normalizeOrderId(v) : null)).filter((v): v is string => !!v)));
  return ids.length && ids.length <= BULK_MAX && ids.length === raw.length ? ids : null;
}

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<{ action?: unknown; ids?: unknown; confirm?: unknown }>(request)) ?? {};
  const action = ACTIONS.includes(body.action as Action) ? (body.action as Action) : null;
  if (!action) return jsonError(400, "Aksi gak valid.");
  const db = adminDb();
  const by = token.email ?? token.uid;

  let ids: string[];
  if (action === "delete-all-test") {
    if (typeof body.confirm !== "string" || body.confirm.trim() !== DELETE_MANY_WORD) return jsonError(400, `Ketik ${DELETE_MANY_WORD} buat konfirmasi.`);
    ids = await testOrderIds(db);
    if (!ids.length) return Response.json({ ok: true, results: [] as Outcome[] });
  } else {
    const parsed = parseIds(body.ids);
    if (!parsed) return jsonError(400, `Pilih 1 sampai ${BULK_MAX} pesanan.`);
    ids = parsed;
    if (action === "delete" && !deleteConfirmOk(ids, body.confirm)) return jsonError(400, ids.length === 1 ? "Ketik ID pesanan persis buat konfirmasi hapus permanen." : `Ketik ${DELETE_MANY_WORD} buat konfirmasi hapus permanen.`);
  }

  const results: Outcome[] = [];
  const changedReviews: string[] = [];
  for (const id of ids) {
    try {
      if (action === "mark-test" || action === "unmark-test") {
        const res = await markTestOrder(db, id, action === "mark-test", by);
        if (res.reviewHidden) changedReviews.push(reviewIdFor(id));
        results.push({ id, ok: true });
      } else {
        const res = await hardDeleteOrder(db, id, by, { onlyTest: action === "delete-all-test" });
        if (res.reviewDeleted) changedReviews.push(reviewIdFor(id));
        results.push({ id, ok: true, filesRemoved: res.filesRemoved, fileErrors: res.fileErrors });
      }
    } catch (err) {
      results.push({ id, ok: false, error: err instanceof HttpError ? err.message : "Gagal diproses." });
    }
  }
  if (changedReviews.length) await reviewsChanged(changedReviews);
  return Response.json({ ok: results.every((r) => r.ok), results });
}

export const POST = withQuota(postHandler);
