import "server-only";

import { Redis } from "@upstash/redis";
import { createQuotaState, createThrottle, isQuotaError, QUOTA_ALERT_MS, QUOTA_MESSAGE, QUOTA_STATUS } from "@/lib/firestore-quota";
import { sendTelegram, telegramConfig } from "@/lib/notify/telegram";

const state = createQuotaState();
const localThrottle = createThrottle(QUOTA_ALERT_MS);
const ALERT_KEY = "snb:alert:firestore-quota";

let redis: Redis | null | undefined;

function sharedRedis() {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

async function claimAlert() {
  if (!localThrottle()) return false;
  const r = sharedRedis();
  if (!r) return true;
  try {
    return (await r.set(ALERT_KEY, Date.now(), { nx: true, ex: QUOTA_ALERT_MS / 1000 })) === "OK";
  } catch {
    return true;
  }
}

async function alertQuota(err: unknown) {
  const config = telegramConfig({ token: process.env.TELEGRAM_BOT_TOKEN, chatIds: process.env.TELEGRAM_CHAT_IDS });
  if (!config) return;
  if (!(await claimAlert())) return;
  const detail = err instanceof Error ? err.message.slice(0, 200) : "RESOURCE_EXHAUSTED";
  const text = `⚠️ <b>Kuota Firestore habis</b>\nPembeli dan admin sekarang lihat pesan "${QUOTA_MESSAGE}".\n<code>${detail.replace(/[<>&]/g, "")}</code>`;
  await sendTelegram({ fetch: (input, init) => fetch(input, init), token: config.token, chatIds: config.chatIds, text }).catch(() => undefined);
}

export function markQuotaExhausted(err: unknown) {
  state.mark();
  console.error(JSON.stringify({ event: "firestore-quota-exhausted", error: err instanceof Error ? err.message : String(err) }));
  void alertQuota(err).catch(() => undefined);
}

export function reportFirestoreFailure(err: unknown) {
  if (isQuotaError(err)) markQuotaExhausted(err);
}

export function quotaRecentlyExhausted() {
  return state.recent();
}

export function quotaResponse() {
  return Response.json({ error: QUOTA_MESSAGE, code: "quota" }, { status: QUOTA_STATUS, headers: { "Retry-After": "300" } });
}

export function failure(err: unknown, status: number, message: string) {
  reportFirestoreFailure(err);
  if (isQuotaError(err) || (status >= 500 && state.recent())) return quotaResponse();
  return Response.json({ error: message }, { status });
}

export function withQuota<A extends unknown[], R extends Response | undefined>(handler: (...args: A) => Promise<R> | R) {
  return async (...args: A): Promise<R | Response> => {
    try {
      const res = await handler(...args);
      if (res && res.status >= 500 && res.status !== QUOTA_STATUS && state.recent()) return quotaResponse();
      return res;
    } catch (err) {
      reportFirestoreFailure(err);
      if (isQuotaError(err) || state.recent()) return quotaResponse();
      throw err;
    }
  };
}
