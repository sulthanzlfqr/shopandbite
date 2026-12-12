import { isDeadlineError, withDeadline } from "@/lib/deadline";

export const PRERENDER_TIMEOUT_MS = 8_000;

export type FallbackReason = "timeout" | "error";

export function fallbackReason(err: unknown): FallbackReason {
  return isDeadlineError(err) ? "timeout" : "error";
}

export function fallbackLine(reason: FallbackReason, key: string) {
  return `[prerender-fallback] reason=${reason} key=${key}`;
}

export type ReadResult<T> = { value: T; fallback: FallbackReason | null };

export async function readOrFallback<T>(
  key: string,
  load: () => Promise<T>,
  opts: { fallback: T; allowFallback: boolean; timeoutMs?: number; log?: (line: string) => void; onError?: (err: unknown) => void },
): Promise<ReadResult<T>> {
  try {
    return { value: await withDeadline(load, opts.timeoutMs ?? PRERENDER_TIMEOUT_MS, `snapshot ${key}`), fallback: null };
  } catch (err) {
    opts.onError?.(err);
    if (!opts.allowFallback) throw err;
    const reason = fallbackReason(err);
    (opts.log ?? console.error)(fallbackLine(reason, key));
    return { value: opts.fallback, fallback: reason };
  }
}
