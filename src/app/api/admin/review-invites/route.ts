import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { generateInviteToken, hashInviteToken, INVITE_ID_PATTERN } from "@/lib/review-tokens";
import { INVITE_BULK_MAX, INVITE_DEFAULT_DAYS, INVITE_MAX_DAYS, inviteUrl } from "@/lib/reviews";
import { siteUrl } from "@/lib/site-url";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";

type Body = { action?: unknown; label?: unknown; count?: unknown; days?: unknown; id?: unknown };

export async function POST(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  const body = (await readJson<Body>(request)) ?? {};
  const db = adminDb();
  const by = token.email ?? token.uid;

  if (body.action === "create") {
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
    const count = body.count === undefined ? 1 : body.count;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > INVITE_BULK_MAX) return jsonError(400, `Jumlah link 1 sampai ${INVITE_BULK_MAX}.`);
    const days = body.days === undefined ? INVITE_DEFAULT_DAYS : body.days;
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > INVITE_MAX_DAYS) return jsonError(400, `Masa berlaku 1 sampai ${INVITE_MAX_DAYS} hari.`);
    const expiresAt = Timestamp.fromMillis(Date.now() + days * 24 * 60 * 60 * 1000);
    const write = db.batch();
    const links: { id: string; token: string; label: string; url: string }[] = [];
    const base = siteUrl();
    for (let i = 0; i < count; i++) {
      const raw = generateInviteToken();
      const id = hashInviteToken(raw);
      const itemLabel = count > 1 ? `${label || "Undangan"} #${i + 1}` : label || "Undangan";
      write.create(db.collection("reviewInvites").doc(id), { label: itemLabel, status: "active", expiresAt, createdBy: by, createdAt: FieldValue.serverTimestamp() });
      links.push({ id, token: raw, label: itemLabel, url: inviteUrl(base, raw) });
    }
    await write.commit();
    return Response.json({ links }, { status: 201 });
  }

  if (body.action === "revoke") {
    if (typeof body.id !== "string" || !INVITE_ID_PATTERN.test(body.id)) return jsonError(404, "Link gak ketemu.");
    const ref = db.collection("reviewInvites").doc(body.id);
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new HttpError(404, "Link gak ketemu.");
        if (snap.data()?.status === "used") throw new HttpError(409, "Link ini udah dipakai, gak bisa dicabut.");
        tx.update(ref, { status: "revoked", revokedBy: by, revokedAt: FieldValue.serverTimestamp() });
      });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.status, err.message);
      return jsonError(500, "Gagal mencabut link. Coba lagi ya.");
    }
    return Response.json({ ok: true });
  }
  return jsonError(400, "Aksi gak valid.");
}
