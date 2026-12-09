import { FieldValue, Timestamp, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { headers } from "next/headers";
import { adminDb } from "@/lib/firebase/admin";
import { firestoreFailure, INVITE_FORMAT_V2, isLegacyInvite, reissuable, reissueDays, reissueDecision, REISSUE_MAX, revokeDecision, REVOKE_CHUNK } from "@/lib/invite-admin";
import { generateInviteToken, hashInviteToken, INVITE_ID_PATTERN } from "@/lib/review-tokens";
import { INVITE_BULK_MAX, INVITE_DEFAULT_DAYS, INVITE_MAX_DAYS, inviteUrl } from "@/lib/reviews";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { inviteSiteBase } from "@/lib/server/site-base";
import type { SiteBase } from "@/lib/site-base";

export const maxDuration = 60;

type Body = { action?: unknown; label?: unknown; count?: unknown; days?: unknown; id?: unknown };
type FreshLink = { id: string; token: string; label: string; url: string };

const DAY_MS = 24 * 60 * 60 * 1000;

function codedError(status: number, error: string, code: string) {
  return Response.json({ error, code }, { status });
}

function failure(err: unknown, action: string) {
  if (err instanceof HttpError) return codedError(err.status, err.message, (err as HttpError & { code?: string }).code ?? "rejected");
  const f = firestoreFailure(err, action);
  return codedError(f.status, f.error, f.code);
}

function rejected(status: number, error: string, code: string) {
  return Object.assign(new HttpError(status, error), { code });
}

function newInvite(db: Firestore, label: string, days: number, by: string, base: string, extra: Record<string, unknown> = {}) {
  const token = generateInviteToken();
  const id = hashInviteToken(token);
  const ref = db.collection("reviewInvites").doc(id);
  const data = { label, status: "active", format: INVITE_FORMAT_V2, expiresAt: Timestamp.fromMillis(Date.now() + days * DAY_MS), createdBy: by, createdAt: FieldValue.serverTimestamp(), ...extra };
  return { ref, data, link: { id, token, label, url: inviteUrl(base, token) } as FreshLink };
}

async function requireBase(): Promise<Extract<SiteBase, { ok: true }> | Response> {
  const site = inviteSiteBase(await headers());
  if (!site.ok) return codedError(409, `Link belum bisa dibuat. ${site.reason}`, "base");
  return site;
}

async function revokeAll(db: Firestore, by: string) {
  const snap = await db.collection("reviewInvites").where("status", "==", "active").select().get();
  let revoked = 0;
  for (let i = 0; i < snap.docs.length; i += REVOKE_CHUNK) {
    const refs = snap.docs.slice(i, i + REVOKE_CHUNK).map((d) => d.ref);
    revoked += await db.runTransaction(async (tx) => {
      const snaps = await tx.getAll(...refs);
      let n = 0;
      for (const s of snaps) {
        if (s.data()?.status !== "active") continue;
        tx.update(s.ref, { status: "revoked", revokedBy: by, revokedAt: FieldValue.serverTimestamp(), revokedReason: "bulk" });
        n++;
      }
      return n;
    });
  }
  return revoked;
}

async function reissue(db: Firestore, refs: DocumentReference[], by: string, base: string, strict: boolean) {
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs);
    const links: (FreshLink & { replaced: string })[] = [];
    for (const s of snaps) {
      const data = s.data();
      const decision = reissueDecision(data);
      if (!decision.ok) {
        if (strict) throw rejected(decision.status, decision.error, decision.code);
        continue;
      }
      if (!strict && !reissuable(data)) continue;
      const label = String(data?.label ?? "Undangan");
      const fresh = newInvite(db, label, reissueDays(data), by, base, { reissuedFrom: s.id });
      tx.create(fresh.ref, fresh.data);
      tx.update(s.ref, { status: "revoked", revokedBy: by, revokedAt: FieldValue.serverTimestamp(), revokedReason: "reissued", replacedBy: fresh.link.id });
      links.push({ ...fresh.link, replaced: s.id });
    }
    return links;
  });
}

export async function GET(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  return Response.json({ site: inviteSiteBase(await headers()) }, { headers: { "Cache-Control": "private, no-store" } });
}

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
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > INVITE_BULK_MAX) return codedError(400, `Jumlah link 1 sampai ${INVITE_BULK_MAX}.`, "input");
    const days = body.days === undefined ? INVITE_DEFAULT_DAYS : body.days;
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > INVITE_MAX_DAYS) return codedError(400, `Masa berlaku 1 sampai ${INVITE_MAX_DAYS} hari.`, "input");
    const site = await requireBase();
    if (site instanceof Response) return site;
    const write = db.batch();
    const links: FreshLink[] = [];
    for (let i = 0; i < count; i++) {
      const itemLabel = count > 1 ? `${label || "Undangan"} #${i + 1}` : label || "Undangan";
      const fresh = newInvite(db, itemLabel, days, by, site.base);
      write.create(fresh.ref, fresh.data);
      links.push(fresh.link);
    }
    try {
      await write.commit();
    } catch (err) {
      return failure(err, "membuat link");
    }
    return Response.json({ links }, { status: 201 });
  }

  if (body.action === "revoke") {
    if (typeof body.id !== "string" || !INVITE_ID_PATTERN.test(body.id)) return codedError(400, "ID link gak valid. Muat ulang halaman lalu coba lagi.", "input");
    const ref = db.collection("reviewInvites").doc(body.id);
    try {
      const already = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const decision = revokeDecision(snap.data());
        if (!decision.ok) throw rejected(decision.status, decision.error, decision.code);
        if (decision.already) return true;
        tx.update(ref, { status: "revoked", revokedBy: by, revokedAt: FieldValue.serverTimestamp() });
        return false;
      });
      return Response.json({ ok: true, id: body.id, status: "revoked", already });
    } catch (err) {
      return failure(err, "mencabut link");
    }
  }

  if (body.action === "revoke-all") {
    try {
      return Response.json({ ok: true, revoked: await revokeAll(db, by) });
    } catch (err) {
      return failure(err, "mencabut semua link");
    }
  }

  if (body.action === "reissue") {
    if (typeof body.id !== "string" || !INVITE_ID_PATTERN.test(body.id)) return codedError(400, "ID link gak valid. Muat ulang halaman lalu coba lagi.", "input");
    const site = await requireBase();
    if (site instanceof Response) return site;
    try {
      const [link] = await reissue(db, [db.collection("reviewInvites").doc(body.id)], by, site.base, true);
      return Response.json({ ok: true, links: [link] }, { status: 201 });
    } catch (err) {
      return failure(err, "membuat ulang link");
    }
  }

  if (body.action === "reissue-legacy") {
    const site = await requireBase();
    if (site instanceof Response) return site;
    try {
      const snap = await db.collection("reviewInvites").where("status", "==", "active").get();
      const legacy = snap.docs.filter((d) => isLegacyInvite(d.data()));
      const refs = legacy.slice(0, REISSUE_MAX).map((d) => d.ref);
      const links = refs.length ? await reissue(db, refs, by, site.base, false) : [];
      return Response.json({ ok: true, links, remaining: Math.max(0, legacy.length - refs.length) }, { status: links.length ? 201 : 200 });
    } catch (err) {
      return failure(err, "membuat ulang link format lama");
    }
  }

  return codedError(400, "Aksi gak valid.", "input");
}
