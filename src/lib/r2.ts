import "server-only";

import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { localDelete, localDeletePrefix, localGet, localHead, localPresign, localPut, localStorageDir } from "./storage/local";
import { localUrl } from "./storage/local-sign";

let client: S3Client | undefined;

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const local = () => localStorageDir() !== null;

export function r2() {
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${required("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: required("R2_ACCESS_KEY_ID"),
        secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
}

export const publicBucket = () => (local() ? "public" : required("R2_PUBLIC_BUCKET"));
export const privateBucket = () => (local() ? "private" : required("R2_PRIVATE_BUCKET"));
export const publicUrlFor = (key: string) => (local() ? localUrl("public", key) : `${required("NEXT_PUBLIC_R2_PUBLIC_URL")}/${key}`);

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function presignPut(bucket: string, key: string, contentType: string, size: number, expiresIn: number) {
  if (local()) return Promise.resolve(localPresign("PUT", bucket, key, expiresIn, contentType));
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }), {
    expiresIn,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

export function presignGet(bucket: string, key: string, expiresIn: number) {
  if (local()) return Promise.resolve(localPresign("GET", bucket, key, expiresIn));
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}

export async function headObject(bucket: string, key: string) {
  if (local()) return localHead(bucket, key);
  try {
    return await r2().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch {
    return null;
  }
}

export async function getObjectBuffer(bucket: string, key: string, maxBytes: number) {
  if (local()) {
    const file = await localGet(bucket, key);
    return file && file.body.byteLength <= maxBytes ? file.body : null;
  }
  const res = await r2().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if ((res.ContentLength ?? 0) > maxBytes || !res.Body) return null;
  const bytes = await res.Body.transformToByteArray();
  if (bytes.byteLength > maxBytes) return null;
  return Buffer.from(bytes);
}

export async function deleteObject(bucket: string, key: string) {
  if (local()) return localDelete(bucket, key);
  try {
    await r2().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function deletePrefix(bucket: string, prefix: string) {
  if (!prefix.endsWith("/") || prefix.length < 3) throw new Error("Prefix gak valid.");
  if (local()) return localDeletePrefix(bucket, prefix);
  let removed = 0;
  let token: string | undefined;
  do {
    const page = await r2().send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
    const keys = (page.Contents ?? []).map((o) => o.Key).filter((k): k is string => !!k);
    if (keys.length) {
      await r2().send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }));
      removed += keys.length;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return removed;
}

export async function putObject(bucket: string, key: string, body: Buffer, contentType: string) {
  if (local()) return localPut(bucket, key, body, contentType);
  await r2().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, CacheControl: "public, max-age=31536000, immutable" }));
}
