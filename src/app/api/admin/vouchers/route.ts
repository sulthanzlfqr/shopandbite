import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { normalizeCode, parseVoucherInput } from "@/lib/vouchers";
import { withQuota } from "@/lib/server/quota";

type Body = { action?: unknown; voucher?: unknown; code?: unknown; active?: unknown };

async function postHandler(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<Body>(request)) ?? {};
  const db = adminDb();
  const by = token.email ?? token.uid;

  try {
    if (body.action === "create" || body.action === "update") {
      const input = parseVoucherInput(body.voucher);
      if ("error" in input) return jsonError(400, input.error);
      const { code, ...fields } = input;
      const ref = db.collection("vouchers").doc(code);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (body.action === "create") {
          if (snap.exists) throw new HttpError(409, "Kode voucher ini udah dipakai. Pakai kode lain ya.");
          tx.create(ref, { ...fields, code, usedCount: 0, totalDiscount: 0, createdBy: by, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
          return;
        }
        if (!snap.exists) throw new HttpError(404, "Voucher gak ketemu.");
        const used = snap.data()?.usedCount ?? 0;
        if (fields.quota !== null && fields.quota < used) throw new HttpError(400, `Kuota gak boleh lebih kecil dari yang udah kepakai (${used}).`);
        tx.update(ref, { ...fields, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      });
      return Response.json({ ok: true, code });
    }
    if (body.action === "set-active") {
      const code = normalizeCode(body.code);
      if (!code || typeof body.active !== "boolean") return jsonError(400, "Data voucher gak valid.");
      const ref = db.collection("vouchers").doc(code);
      await db.runTransaction(async (tx) => {
        if (!(await tx.get(ref)).exists) throw new HttpError(404, "Voucher gak ketemu.");
        tx.update(ref, { active: body.active, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      });
      return Response.json({ ok: true });
    }
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan voucher. Coba lagi ya.");
  }
  return jsonError(400, "Aksi gak valid.");
}

export const POST = withQuota(postHandler);
