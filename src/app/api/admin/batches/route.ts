import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { createBatchHandlers } from "@/lib/batch-routes";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged } from "@/lib/server/catalog-changes";

const handlers = createBatchHandlers({
  verify: verifyAdminRequest,
  isAdmin: (token) => isAdmin(token as Parameters<typeof isAdmin>[0]),
  newId: () => `b${randomUUID().replace(/-/g, "").slice(0, 12)}`,
  save: async (id, data, isNew) => {
    const db = adminDb();
    const col = db.collection("batches");
    await db.runTransaction(async (tx) => {
      const ref = col.doc(id);
      const snap = await tx.get(ref);
      const patch: Record<string, unknown> = { ...data, updatedAt: FieldValue.serverTimestamp() };
      if (!snap.exists) {
        if (!isNew) throw new Error("missing");
        const last = await tx.get(col.orderBy("position", "desc").limit(1));
        const top = last.docs[0]?.data().position;
        patch.position = typeof top === "number" ? top + 1 : 1;
        patch.orderCount = 0;
      }
      tx.set(ref, patch, { merge: true });
    });
  },
  remove: async (id) => {
    await adminDb().collection("batches").doc(id).delete();
  },
  expireCatalog: (id) => catalogChanged({ batches: [id] }),
});

export function POST(request: Request) {
  return handlers.POST(request);
}

export function DELETE(request: Request) {
  return handlers.DELETE(request);
}
