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

async function authHeader() {
  const { firebaseAuth } = await import("@/lib/firebase/app");
  const auth = firebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, "Kamu perlu masuk dulu.");
  return `Bearer ${await user.getIdToken()}`;
}

export async function apiFetchBlob(path: string): Promise<Blob> {
  const headers = { Authorization: await authHeader() };
  let res: Response;
  try {
    res = await fetch(path, { method: "GET", headers, cache: "no-store" });
  } catch {
    throw new ApiError(0, "Koneksi internet bermasalah. Coba lagi ya.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, data.error ?? `Gagal memuat file (HTTP ${res.status}).`, data);
  }
  return res.blob();
}

export async function apiFetch<T>(path: string, method: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (auth) headers.Authorization = await authHeader();
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Koneksi internet bermasalah. Coba lagi ya.");
  }
  return parse<T>(res);
}

export async function uploadToSignedUrl(url: string, file: File, onProgress?: (fraction: number) => void) {
  if (onProgress && typeof XMLHttpRequest !== "undefined") {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", file.type);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, "Upload gagal. Coba lagi ya.")));
      xhr.onerror = () => reject(new ApiError(0, "Upload gagal. Cek koneksi internetmu, terus coba lagi."));
      xhr.send(file);
    });
    onProgress(1);
    return;
  }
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
