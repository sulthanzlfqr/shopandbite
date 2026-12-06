import { firebaseAuth } from "@/lib/firebase/client";

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function parse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Terjadi kesalahan, coba lagi ya.", data);
  return data as T;
}

export async function apiFetch<T>(path: string, method: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (auth) {
    const user = firebaseAuth().currentUser;
    if (!user) throw new ApiError(401, "Kamu perlu masuk dulu.");
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Koneksi internet bermasalah. Coba lagi ya.");
  }
  return parse<T>(res);
}

export async function uploadToSignedUrl(url: string, file: File) {
  let res: Response;
  try {
    res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new ApiError(0, "Upload gagal. Cek koneksi internetmu, terus coba lagi.");
  }
  if (!res.ok) throw new ApiError(res.status, "Upload gagal. Coba lagi ya.");
}

export function errorMessage(err: unknown, fallback = "Terjadi kesalahan, coba lagi ya.") {
  return err instanceof Error && err.message ? err.message : fallback;
}
