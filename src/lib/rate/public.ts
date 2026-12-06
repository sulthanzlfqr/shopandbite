export type LimitResult = { success: boolean; reset: number };
export type Limiter = { limit(key: string): Promise<LimitResult> };
export type LimiterSpec = { name: string; limit: number; windowSec: number };
export type UpstashFactory = (spec: LimiterSpec, url: string, token: string) => Limiter;
export type LimiterEnv = { UPSTASH_REDIS_REST_URL?: string; UPSTASH_REDIS_REST_TOKEN?: string };

export function memoryLimiter(spec: LimiterSpec, clock: () => number = Date.now): Limiter {
  const windowMs = spec.windowSec * 1000;
  const hits = new Map<string, number[]>();
  let lastSweep = clock();
  return {
    async limit(key) {
      const now = clock();
      if (now - lastSweep > windowMs) {
        for (const [k, list] of hits) if (!list.some((t) => t > now - windowMs)) hits.delete(k);
        lastSweep = now;
      }
      const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
      if (recent.length >= spec.limit) {
        hits.set(key, recent);
        return { success: false, reset: recent[0] + windowMs };
      }
      recent.push(now);
      hits.set(key, recent);
      return { success: true, reset: recent[0] + windowMs };
    },
  };
}

export type PublicLimiterOptions = {
  env: LimiterEnv;
  upstash: UpstashFactory;
  warn?: (message: string) => void;
  clock?: () => number;
};

export const FALLBACK_WARNING = "UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN belum diisi. Rate limit endpoint publik pakai memori per instance.";
export const UPSTASH_ERROR_WARNING = "Upstash gagal dihubungi. Rate limit endpoint publik sementara pakai memori per instance.";

export function createPublicLimiter(spec: LimiterSpec, options: PublicLimiterOptions): Limiter {
  const warned = new Set<string>();
  const warn = (message: string) => {
    if (warned.has(message)) return;
    warned.add(message);
    (options.warn ?? console.warn)(message);
  };
  const memory = memoryLimiter(spec, options.clock);
  const url = options.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = options.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    return {
      limit(key) {
        warn(FALLBACK_WARNING);
        return memory.limit(key);
      },
    };
  }
  const remote = options.upstash(spec, url, token);
  return {
    async limit(key) {
      try {
        return await remote.limit(key);
      } catch {
        warn(UPSTASH_ERROR_WARNING);
        return memory.limit(key);
      }
    },
  };
}

export function clientIp(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
