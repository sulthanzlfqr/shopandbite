import "server-only";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createPublicLimiter, type Limiter, type LimiterSpec } from "@/lib/rate/public";
import { INVITE_RATE, PUBLIC_RATE_MESSAGE, retryAfterSeconds, TRACK_RATE } from "@/lib/rate/rules";

function upstash(spec: LimiterSpec, url: string, token: string): Limiter {
  const rl = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(spec.limit, `${spec.windowSec} s`),
    prefix: `snb:rl:${spec.name}`,
  });
  return { limit: async (key) => {
    const r = await rl.limit(key);
    return { success: r.success, reset: r.reset };
  } };
}

const warned = new Set<string>();
const warn = (message: string) => {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
};

const make = (spec: LimiterSpec) => createPublicLimiter(spec, { env: { UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN }, upstash, warn });

export const trackLimiter = make({ name: "track", ...TRACK_RATE });
export const inviteLimiter = make({ name: "invite", ...INVITE_RATE });

export async function checkPublicLimit(limiter: Limiter, key: string) {
  const r = await limiter.limit(key);
  if (r.success) return null;
  return Response.json({ error: PUBLIC_RATE_MESSAGE }, { status: 429, headers: { "Retry-After": retryAfterSeconds(r.reset - Date.now()) } });
}
