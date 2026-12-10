export const QUOTA_MESSAGE = "Sistem lagi sibuk, coba lagi nanti atau hubungi admin via WhatsApp";
export const QUOTA_STATUS = 503;
export const QUOTA_CODE = 8;
export const QUOTA_RECENT_MS = 2 * 60 * 1000;
export const QUOTA_ALERT_MS = 60 * 60 * 1000;

const TX_RETRY_CODES = new Set([1, 2, 4, 10, 13, 14, 16]);
const TX_MAX_ATTEMPTS = 5;
const WRITE_RETRY_CODES: Record<string, number[]> = {
  commit: [14],
  batchWrite: [10, 14],
  beginTransaction: [4, 13, 14],
  rollback: [4, 13, 14],
};

export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { code, message, details } = err as { code?: unknown; message?: unknown; details?: unknown };
  if (code === QUOTA_CODE || code === "resource-exhausted" || code === "RESOURCE_EXHAUSTED") return true;
  const text = `${typeof message === "string" ? message : ""} ${typeof details === "string" ? details : ""}`;
  return /RESOURCE_EXHAUSTED|Quota exceeded/i.test(text);
}

export function createQuotaState(recentMs = QUOTA_RECENT_MS) {
  let hitAt = 0;
  return {
    mark(now = Date.now()) {
      hitAt = now;
    },
    recent(now = Date.now()) {
      return hitAt > 0 && now - hitAt < recentMs;
    },
  };
}

export function createThrottle(windowMs: number) {
  let last = 0;
  return (now = Date.now()) => {
    if (last && now - last < windowMs) return false;
    last = now;
    return true;
  };
}

type RequestFn = (method: string, request: unknown, tag: string, retryCodes?: number[]) => Promise<unknown>;
type TxFn<T = unknown> = (updateFn: (tx: unknown) => Promise<T>, options?: Record<string, unknown>) => Promise<T>;
type StreamFn = (method: string, ...rest: unknown[]) => Promise<{ on?: (event: string, fn: (err: unknown) => void) => unknown }>;
type Patchable = { request?: RequestFn; requestStream?: StreamFn; runTransaction: TxFn };

const patched = new WeakSet<object>();

export function quotaSafeRetryCodes(method: string, retryCodes?: number[]) {
  return (retryCodes ?? WRITE_RETRY_CODES[method] ?? [4, 13, 14]).filter((c) => c !== QUOTA_CODE);
}

export function installFailFast<T extends object>(db: T, opts: { onQuota?: (err: unknown) => void; sleep?: (ms: number) => Promise<void> } = {}): T {
  if (patched.has(db)) return db;
  patched.add(db);
  const target = db as unknown as Patchable;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const request = target.request;
  const seen = (err: unknown) => {
    if (isQuotaError(err)) opts.onQuota?.(err);
    return err;
  };
  if (typeof request === "function") {
    target.request = function (this: unknown, method, req, tag, retryCodes) {
      return request.call(this, method, req, tag, quotaSafeRetryCodes(method, retryCodes)).catch((err: unknown) => Promise.reject(seen(err)));
    };
  }
  const requestStream = target.requestStream;
  if (typeof requestStream === "function") {
    target.requestStream = function (this: unknown, method, ...rest) {
      return requestStream.call(this, method, ...rest).then(
        (stream) => {
          stream?.on?.("error", seen);
          return stream;
        },
        (err: unknown) => Promise.reject(seen(err)),
      );
    };
  }
  const runTransaction = target.runTransaction;
  target.runTransaction = async function (this: unknown, updateFn, options) {
    const readOnly = !!options?.readOnly;
    const max = readOnly ? 1 : Math.max(1, Math.min(Number(options?.maxAttempts) || TX_MAX_ATTEMPTS, TX_MAX_ATTEMPTS));
    let lastError: unknown;
    for (let attempt = 0; attempt < max; attempt++) {
      if (attempt > 0) await sleep(Math.min(100 * 2 ** (attempt - 1), 1000));
      try {
        return await runTransaction.call(this, updateFn, readOnly ? options : { ...options, maxAttempts: 1 });
      } catch (err) {
        lastError = err;
        if (isQuotaError(err)) {
          opts.onQuota?.(err);
          throw err;
        }
        const code = (err as { code?: unknown })?.code;
        if (typeof code !== "number" || !TX_RETRY_CODES.has(code)) throw err;
      }
    }
    throw lastError;
  };
  return db;
}
