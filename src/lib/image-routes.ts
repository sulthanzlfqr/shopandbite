import { CROP_TYPES, isImageKind, MAX_CROP_SIZE, MAX_ORIGINAL_SIZE, ORIGINAL_TYPES } from "./image-crop";

type Token = { [claim: string]: unknown } | null;

export type ImageRouteDeps = {
  verify: (request: Request) => Promise<Token>;
  isAdmin?: (token: NonNullable<Token>) => boolean;
  presign: (key: string, contentType: string, size: number) => Promise<string>;
  publicPrefix: () => string;
  newId: () => string;
  isReferenced: (url: string) => Promise<boolean>;
  remove: (key: string) => Promise<boolean>;
};

const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const DOC_ID = "[A-Za-z0-9_-]{1,100}";
const MANAGED_KEY = new RegExp(
  [
    `^images/(logo|cover|menu)/${UUID}\\.(webp|jpg)$`,
    `^images/(logo|cover|menu)/original/${UUID}\\.(jpg|png|webp)$`,
    `^restaurants/${DOC_ID}/(cover|logo)-\\d{13}\\.(jpg|png|webp)$`,
    `^products/${DOC_ID}/\\d{13}\\.(jpg|png|webp)$`,
  ].join("|"),
);
const MAX_DELETE = 12;

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function imageKeyFromUrl(url: unknown, prefix: string) {
  if (typeof url !== "string" || !prefix || !url.startsWith(prefix)) return null;
  const key = url.slice(prefix.length);
  return MANAGED_KEY.test(key) ? key : null;
}

export function createImageHandlers(deps: ImageRouteDeps) {
  async function authorize(request: Request) {
    const token = await deps.verify(request);
    if (!token) return json(401, { error: "Kamu perlu masuk dulu." });
    if (!(deps.isAdmin ? deps.isAdmin(token) : token.admin === true)) return json(403, { error: "Khusus owner." });
    return null;
  }

  async function POST(request: Request) {
    const denied = await authorize(request);
    if (denied) return denied;
    const body = await readBody(request);
    if (!isImageKind(body.kind)) return json(400, { error: "Jenis foto gak valid." });
    const variant = body.variant === "original" ? "original" : body.variant === "crop" ? "crop" : null;
    if (!variant) return json(400, { error: "Jenis file gak valid." });
    const types = variant === "original" ? ORIGINAL_TYPES : CROP_TYPES;
    const ext = typeof body.contentType === "string" ? types[body.contentType] : undefined;
    if (!ext) return json(400, { error: variant === "original" ? "Format foto harus JPG, PNG, atau WEBP." : "Hasil crop harus WEBP atau JPG." });
    const max = variant === "original" ? MAX_ORIGINAL_SIZE : MAX_CROP_SIZE;
    if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return json(400, { error: "Ukuran file gak valid." });
    if (body.size > max) return json(400, { error: `Ukuran file maksimal ${max / 1024 / 1024} MB.` });

    const key = `images/${body.kind}/${variant === "original" ? "original/" : ""}${deps.newId()}.${ext}`;
    const uploadUrl = await deps.presign(key, body.contentType as string, body.size);
    return json(200, { uploadUrl, publicUrl: `${deps.publicPrefix()}${key}`, key });
  }

  async function DELETE(request: Request) {
    const denied = await authorize(request);
    if (denied) return denied;
    const body = await readBody(request);
    if (!Array.isArray(body.urls) || body.urls.length === 0) return json(400, { error: "Gak ada foto yang dihapus." });
    if (body.urls.length > MAX_DELETE) return json(400, { error: `Maksimal ${MAX_DELETE} foto sekali hapus.` });

    const prefix = deps.publicPrefix();
    const deleted: string[] = [];
    const kept: string[] = [];
    const skipped: string[] = [];
    for (const url of new Set(body.urls)) {
      const key = imageKeyFromUrl(url, prefix);
      if (!key) {
        skipped.push(String(url));
        continue;
      }
      if (await deps.isReferenced(url as string)) {
        kept.push(url as string);
        continue;
      }
      if (await deps.remove(key)) deleted.push(url as string);
      else skipped.push(url as string);
    }
    return json(200, { deleted, kept, skipped });
  }

  return { POST, DELETE };
}
