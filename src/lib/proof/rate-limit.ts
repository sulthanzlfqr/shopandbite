export const CHECK_LIMIT = 5;
export const CHECK_WINDOW_MS = 10 * 60 * 1000;

export function takeSlot(history: unknown, now: number, limit = CHECK_LIMIT, windowMs = CHECK_WINDOW_MS) {
  const recent = (Array.isArray(history) ? history : []).filter((t): t is number => typeof t === "number" && t > now - windowMs && t <= now);
  if (recent.length >= limit) return { allowed: false as const, history: recent, retryAfterMs: Math.min(...recent) + windowMs - now };
  return { allowed: true as const, history: [...recent, now], retryAfterMs: 0 };
}
