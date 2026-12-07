import { createHmac, timingSafeEqual } from "node:crypto";

export type LocalMethod = "GET" | "PUT";

export function localSignature(secret: string, method: LocalMethod, bucket: string, key: string, expires: number, contentType = "") {
  return createHmac("sha256", secret).update([method, bucket, key, String(expires), contentType].join("\n")).digest("hex");
}

export function localSignatureValid(secret: string, input: { method: LocalMethod; bucket: string; key: string; expires: number; contentType?: string; signature: string }, nowMs: number) {
  if (!Number.isFinite(input.expires) || input.expires < nowMs) return false;
  if (!/^[a-f0-9]{64}$/.test(input.signature)) return false;
  const expected = Buffer.from(localSignature(secret, input.method, input.bucket, input.key, input.expires, input.contentType ?? ""), "hex");
  return timingSafeEqual(expected, Buffer.from(input.signature, "hex"));
}

export function safeStorageKey(key: string) {
  return key.length > 0 && key.length <= 300 && /^[A-Za-z0-9._/-]+$/.test(key) && !key.split("/").some((part) => part === "" || part === "." || part === "..");
}

export function localUrl(bucket: string, key: string, query?: Record<string, string>) {
  const path = `/api/dev-storage/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return query ? `${path}?${new URLSearchParams(query).toString()}` : path;
}
