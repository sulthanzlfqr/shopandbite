import "server-only";

import { getObjectBuffer, headObject, IMAGE_TYPES, presignGet, privateBucket } from "@/lib/r2";
import { jsonError } from "@/lib/server/auth";
import { INLINE_FILE_MAX, wantsInlineFile } from "@/lib/private-file";

export async function privateFileResponse(request: Request, key: string, expiresIn = 600) {
  if (!wantsInlineFile(request.url)) {
    return Response.json({ url: await presignGet(privateBucket(), key, expiresIn) }, { headers: { "Cache-Control": "no-store" } });
  }
  const head = await headObject(privateBucket(), key);
  if (!head) return jsonError(404, "File-nya gak ketemu di storage. Minta customer kirim ulang ya.");
  const contentType = head.ContentType ?? "";
  if (!IMAGE_TYPES[contentType]) return jsonError(415, "Format file ini gak bisa dipratinjau.");
  if ((head.ContentLength ?? 0) > INLINE_FILE_MAX) return jsonError(413, "File terlalu besar buat dipratinjau langsung.");
  const buffer = await getObjectBuffer(privateBucket(), key, INLINE_FILE_MAX);
  if (!buffer) return jsonError(413, "File terlalu besar buat dipratinjau langsung.");
  return new Response(new Uint8Array(buffer), { headers: { "Content-Type": contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
