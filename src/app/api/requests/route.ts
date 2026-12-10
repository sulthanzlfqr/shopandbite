import { FieldValue } from "firebase-admin/firestore";
import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { notifyAdmin } from "@/lib/server/notify";
import { takeSlot } from "@/lib/proof/rate-limit";
import { parseRequestInput, REQUEST_DAILY_LIMIT, REQUEST_WINDOW_MS, requestIdFor } from "@/lib/requests";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/orders";
import { restaurantByInstagram } from "@/lib/server/requests";
import { withQuota } from "@/lib/server/quota";

class Duplicate extends Error {
  constructor(
    readonly id: string,
    readonly status: string,
  ) {
    super("duplicate");
  }
}

async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Masuk dulu buat request resto ya.");
  const input = parseRequestInput(await readJson(request));
  if ("error" in input) return jsonError(400, input.error);

  const db = adminDb();
  const existing = await restaurantByInstagram(db, input.instagram);
  if (existing) return Response.json({ error: `${existing.name} udah ada di Shop and Bite. Langsung pesan aja!`, restaurantSlug: existing.slug }, { status: 409 });

  const id = requestIdFor(input.instagram);
  const ref = db.collection("restaurantRequests").doc(id);
  const limitRef = db.collection("rateLimits").doc(`request_${token.uid}`);
  const alias = await db.collection("restaurantRequests").where("mergedIds", "array-contains", id).limit(1).get();
  try {
    await db.runTransaction(async (tx) => {
      if (!alias.empty) throw new Duplicate(alias.docs[0].id, String(alias.docs[0].data().status ?? "review"));
      const [snap, limitSnap] = await Promise.all([tx.get(ref), tx.get(limitRef)]);
      if (snap.exists) throw new Duplicate(id, String(snap.data()?.status ?? "review"));
      const slot = takeSlot(limitSnap.data()?.history, Date.now(), REQUEST_DAILY_LIMIT, REQUEST_WINDOW_MS);
      if (!slot.allowed) throw new HttpError(429, `Kamu udah request ${REQUEST_DAILY_LIMIT} resto hari ini. Lanjut besok lagi ya.`);
      tx.set(limitRef, { history: slot.history, updatedAt: FieldValue.serverTimestamp() });
      tx.create(ref, {
        name: input.name,
        instagram: input.instagram,
        menu: input.menu,
        reason: input.reason,
        status: "review",
        voteCount: 0,
        restaurantId: null,
        createdBy: token.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Duplicate) {
      const hidden = err.status === "review";
      return Response.json(
        {
          error: hidden ? "Resto ini udah ada yang request dan lagi direview admin. Tunggu ya!" : "Resto ini udah ada yang request. Kasih vote aja biar cepet masuk!",
          duplicateId: hidden ? null : err.id,
        },
        { status: 409 },
      );
    }
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal kirim request. Coba lagi ya.");
  }
  after(() => notifyAdmin({ type: "request", requestId: id, name: input.name, instagram: input.instagram }));
  return Response.json({ id }, { status: 201 });
}

export const POST = withQuota(postHandler);
