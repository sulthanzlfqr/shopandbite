import { adminDb } from "@/lib/firebase/admin";
import { SNAPSHOT_COLLECTION, snapshotFullAt, timeMs } from "@/lib/catalog-snapshot";
import { isAdmin, jsonError, verifyAdminRequest } from "@/lib/server/auth";
import { catalogHealth } from "@/lib/server/catalog-snapshot";
import { failure, withQuota } from "@/lib/server/quota";

const FIELDS = ["version", "builtAt", "fullAt", "rebuildingAt", "parts"];

async function getHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Sesi admin udah gak berlaku. Masuk lagi ya.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const instance = catalogHealth();
  try {
    const db = adminDb();
    const [main] = await db.getAll(db.collection(SNAPSHOT_COLLECTION).doc("public"), { fieldMask: FIELDS });
    const data = main.data();
    const snapshot = main.exists
      ? {
          exists: true,
          version: typeof data?.version === "number" ? data.version : null,
          builtAt: timeMs(data?.builtAt) || null,
          fullAt: snapshotFullAt(data) || null,
          rebuildingAt: timeMs(data?.rebuildingAt) || null,
          parts: typeof data?.parts === "number" ? data.parts : null,
        }
      : { exists: false, version: null, builtAt: null, fullAt: null, rebuildingAt: null, parts: null };
    return Response.json({ now: Date.now(), snapshot, instance }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failure(err, 500, "Gagal membaca status snapshot katalog.");
  }
}

export const GET = withQuota(getHandler);
