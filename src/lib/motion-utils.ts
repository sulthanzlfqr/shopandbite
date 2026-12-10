export type CountdownParts = { days: string; hours: string; minutes: string; seconds: string; done: boolean };

const pad = (n: number) => String(n).padStart(2, "0");

export function countdownParts(ms: number): CountdownParts {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.min(99, Math.floor(total / 86400));
  return {
    days: pad(days),
    hours: pad(Math.floor((total % 86400) / 3600)),
    minutes: pad(Math.floor((total % 3600) / 60)),
    seconds: pad(total % 60),
    done: total === 0,
  };
}

export function jakartaMs(localIso: string) {
  const ms = Date.parse(`${localIso.slice(0, 16)}:00+07:00`);
  return Number.isNaN(ms) ? null : ms;
}

export function queueTicket(n: number, prefix = "A") {
  const wrapped = ((Math.floor(n) - 1) % 999 + 999) % 999 + 1;
  return `${prefix}-${String(wrapped).padStart(3, "0")}`;
}

export function easeOutCubic(t: number) {
  const p = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - p, 3);
}

export function countFrame(target: number, progress: number, decimals: number) {
  return (target * easeOutCubic(progress)).toFixed(decimals);
}

export function newlyDone(seen: readonly string[] | null, done: readonly string[]) {
  if (seen === null) return new Set(done.slice(-1));
  return new Set(done.filter((k) => !seen.includes(k)));
}

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const CELEBRATE_KEY = "snb-celebrate";
export const WA_BOUNCE_KEY = "snb-wa-bounced";
export const TIMELINE_KEY = "snb-timeline:";

function safe<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

export function markCelebrate(store: KV | null, orderId: string) {
  safe(() => store?.setItem(CELEBRATE_KEY, orderId), undefined);
}

export function shouldCelebrate(store: KV | null, orderId: string) {
  return safe(() => !!orderId && store?.getItem(CELEBRATE_KEY) === orderId, false);
}

export function clearCelebrate(store: KV | null) {
  safe(() => store?.removeItem(CELEBRATE_KEY), undefined);
}

export function readSeenSteps(store: KV | null, orderId: string): string[] | null {
  return safe(() => {
    const raw = store?.getItem(TIMELINE_KEY + orderId);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : null;
  }, null);
}

export function writeSeenSteps(store: KV | null, orderId: string, done: readonly string[]) {
  safe(() => store?.setItem(TIMELINE_KEY + orderId, JSON.stringify(done)), undefined);
}

export function sessionStore(): KV | null {
  return safe(() => (typeof window === "undefined" ? null : window.sessionStorage), null);
}

export function localStore(): KV | null {
  return safe(() => (typeof window === "undefined" ? null : window.localStorage), null);
}
