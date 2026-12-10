import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { presignPut, privateBucket } from "@/lib/r2";
import { PHOTO_MAX, PHOTO_TYPES } from "@/lib/reviews";
import { jsonError, readJson, verifyRequest } from "@/lib/server/auth";
import { takeRateSlot } from "@/lib/rate/slot";
import { withQuota } from "@/lib/server/quota";

async function postHandler(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Masuk dulu ya.");
  const body = (await readJson<{ contentType?: unknown; size?: unknown }>(request)) ?? {};
  const ext = typeof body.contentType === "string" ? PHOTO_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Foto harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran foto gak valid.");
  if (body.size > PHOTO_MAX) return jsonError(400, "Ukuran foto maksimal 5 MB.");
  const slot = await takeRateSlot(adminDb(), `reviewPhoto_${token.uid}`, 10, 24 * 60 * 60 * 1000);
  if (!slot.allowed) return jsonError(429, "Kebanyakan upload foto hari ini. Coba lagi besok ya.");
  const key = `review-photos/${token.uid}/${randomUUID()}.${ext}`;
  const uploadUrl = await presignPut(privateBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, key });
}

export const POST = withQuota(postHandler);
