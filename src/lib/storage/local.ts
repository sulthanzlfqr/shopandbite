import "server-only";

import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { localSignature, localUrl, safeStorageKey } from "./local-sign";

let secret: string | undefined;

export function localStorageDir() {
  const dir = process.env.LOCAL_STORAGE_DIR?.trim();
  return dir && process.env.FIRESTORE_EMULATOR_HOST ? path.resolve(dir) : null;
}

export function localSecret() {
  if (!secret) secret = process.env.LOCAL_STORAGE_SECRET || randomBytes(32).toString("hex");
  return secret;
}

function filePath(bucket: string, key: string) {
  const dir = localStorageDir();
  if (!dir || !safeStorageKey(bucket) || bucket.includes("/") || !safeStorageKey(key)) throw new Error("Storage lokal gak aktif atau key gak valid.");
  return path.join(dir, bucket, ...key.split("/"));
}

export function localPresign(method: "GET" | "PUT", bucket: string, key: string, expiresIn: number, contentType = "") {
  const expires = Date.now() + expiresIn * 1000;
  const query: Record<string, string> = { e: String(expires), s: localSignature(localSecret(), method, bucket, key, expires, contentType) };
  if (contentType) query.ct = contentType;
  return localUrl(bucket, key, query);
}

export async function localPut(bucket: string, key: string, body: Buffer, contentType: string) {
  const file = filePath(bucket, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  await writeFile(`${file}.meta.json`, JSON.stringify({ contentType }));
}

export async function localHead(bucket: string, key: string) {
  try {
    const file = filePath(bucket, key);
    const [info, meta] = await Promise.all([stat(file), readFile(`${file}.meta.json`, "utf8")]);
    return { ContentLength: info.size, ContentType: (JSON.parse(meta) as { contentType?: string }).contentType ?? "" };
  } catch {
    return null;
  }
}

export async function localGet(bucket: string, key: string) {
  const head = await localHead(bucket, key);
  if (!head) return null;
  return { body: await readFile(filePath(bucket, key)), contentType: head.ContentType };
}

export async function localDelete(bucket: string, key: string) {
  try {
    const file = filePath(bucket, key);
    await rm(file, { force: true });
    await rm(`${file}.meta.json`, { force: true });
    return true;
  } catch {
    return false;
  }
}

export async function localDeletePrefix(bucket: string, prefix: string) {
  const clean = prefix.replace(/\/+$/, "");
  try {
    const dir = filePath(bucket, clean);
    const entries = await readdir(dir).catch(() => [] as string[]);
    const files = entries.filter((f) => !f.endsWith(".meta.json"));
    await rm(dir, { recursive: true, force: true });
    return files.length;
  } catch {
    return 0;
  }
}
