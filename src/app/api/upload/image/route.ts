import { IMAGE_TYPES, presignPut, publicBucket, publicUrlFor } from "@/lib/r2";
import { isAdmin, jsonError, readJson, verifyRequest } from "@/lib/server/auth";

const MAX_SIZE = 3 * 1024 * 1024;
const KINDS = ["restaurant-cover", "restaurant-logo", "product"] as const;
type Kind = (typeof KINDS)[number];

export async function POST(request: Request) {
  const token = await verifyRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");

  const body = (await readJson<{ kind?: unknown; id?: unknown; contentType?: unknown; size?: unknown }>(request)) ?? {};
  const kind = KINDS.includes(body.kind as Kind) ? (body.kind as Kind) : null;
  if (!kind) return jsonError(400, "Jenis foto gak valid.");
  if (typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(body.id)) return jsonError(400, "ID gak valid.");
  const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Format foto harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
  if (body.size > MAX_SIZE) return jsonError(400, "Ukuran foto maksimal 3 MB.");

  const ts = Date.now();
  const key =
    kind === "restaurant-cover"
      ? `restaurants/${body.id}/cover-${ts}.${ext}`
      : kind === "restaurant-logo"
        ? `restaurants/${body.id}/logo-${ts}.${ext}`
        : `products/${body.id}/${ts}.${ext}`;

  const uploadUrl = await presignPut(publicBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, publicUrl: publicUrlFor(key), key });
}
