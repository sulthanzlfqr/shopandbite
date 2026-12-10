import { localGet, localPut, localSecret, localStorageDir } from "@/lib/storage/local";
import { localSignatureValid, safeStorageKey } from "@/lib/storage/local-sign";
import { withQuota } from "@/lib/server/quota";

const MAX_BYTES = 6 * 1024 * 1024;
const notFound = () => new Response("Not found", { status: 404 });

async function target(ctx: RouteContext<"/api/dev-storage/[...path]">) {
  if (!localStorageDir()) return null;
  const parts = (await ctx.params).path ?? [];
  const [bucket, ...rest] = parts;
  const key = rest.join("/");
  if (!bucket || !safeStorageKey(bucket) || !safeStorageKey(key)) return null;
  return { bucket, key };
}

async function getHandler(request: Request, ctx: RouteContext<"/api/dev-storage/[...path]">) {
  const t = await target(ctx);
  if (!t) return notFound();
  if (t.bucket !== "public") {
    const url = new URL(request.url);
    const ok = localSignatureValid(localSecret(), { method: "GET", bucket: t.bucket, key: t.key, expires: Number(url.searchParams.get("e")), signature: url.searchParams.get("s") ?? "" }, Date.now());
    if (!ok) return new Response("Forbidden", { status: 403 });
  }
  const file = await localGet(t.bucket, t.key);
  if (!file) return notFound();
  return new Response(new Uint8Array(file.body), { headers: { "Content-Type": file.contentType, "Cache-Control": "no-store" } });
}

async function putHandler(request: Request, ctx: RouteContext<"/api/dev-storage/[...path]">) {
  const t = await target(ctx);
  if (!t) return notFound();
  const url = new URL(request.url);
  const contentType = url.searchParams.get("ct") ?? "";
  const ok = localSignatureValid(localSecret(), { method: "PUT", bucket: t.bucket, key: t.key, expires: Number(url.searchParams.get("e")), contentType, signature: url.searchParams.get("s") ?? "" }, Date.now());
  if (!ok || request.headers.get("content-type") !== contentType) return new Response("Forbidden", { status: 403 });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) return new Response("Too large", { status: 413 });
  await localPut(t.bucket, t.key, body, contentType);
  return new Response(null, { status: 200 });
}

export const GET = withQuota(getHandler);
export const PUT = withQuota(putHandler);
