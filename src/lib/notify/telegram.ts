import { formatNotifyMessage, formatTestMessage, type NotifyEvent, type NotifyEventType } from "./messages";

export const TELEGRAM_TIMEOUT_MS = 5000;

export type TelegramEnv = { token?: string; chatIds?: string; siteUrl?: string };

export type SendFailure = { reason: string; description?: string };

export type SendResult = { sent: number; failed: SendFailure[] };

export function parseChatIds(raw: string | undefined) {
  return Array.from(
    new Set(
      (raw ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^-?\d+$|^@[A-Za-z0-9_]{5,}$/.test(s)),
    ),
  );
}

export function telegramConfig(env: TelegramEnv) {
  const token = env.token?.trim() ?? "";
  const chatIds = parseChatIds(env.chatIds);
  if (!token || chatIds.length === 0) return null;
  return { token, chatIds };
}

function failureFrom(err: unknown): SendFailure {
  const name = (err as { name?: unknown })?.name;
  if (name === "TimeoutError" || name === "AbortError") return { reason: "timeout" };
  return { reason: "network" };
}

async function sendOne(fetchFn: typeof fetch, token: string, chatId: string, text: string, signal: AbortSignal): Promise<SendFailure | null> {
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal,
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { description?: unknown } | null;
    const description = typeof data?.description === "string" ? data.description.slice(0, 160) : undefined;
    return { reason: `http_${res.status}`, description };
  } catch (err) {
    return failureFrom(err);
  }
}

export async function sendTelegram(opts: { fetch: typeof fetch; token: string; chatIds: string[]; text: string; timeoutMs?: number }): Promise<SendResult> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? TELEGRAM_TIMEOUT_MS);
  const results = await Promise.all(opts.chatIds.map((id) => sendOne(opts.fetch, opts.token, id, opts.text, signal)));
  const failed = results.filter((r): r is SendFailure => r !== null);
  return { sent: results.length - failed.length, failed };
}

export type NotifyOutcome = "sent" | "unconfigured" | "disabled" | "duplicate" | "failed";

export type NotifierDeps = {
  env: TelegramEnv;
  fetch: typeof fetch;
  isEnabled: (type: NotifyEventType) => Promise<boolean>;
  claim: (event: NotifyEvent) => Promise<boolean>;
  log: (entry: Record<string, unknown>) => void;
  timeoutMs?: number;
};

export function createNotifier(deps: NotifierDeps) {
  const notify = async (event: NotifyEvent): Promise<NotifyOutcome> => {
    try {
      const config = telegramConfig(deps.env);
      if (!config) return "unconfigured";
      if (!(await deps.isEnabled(event.type))) return "disabled";
      if (!(await deps.claim(event))) return "duplicate";
      const result = await sendTelegram({ fetch: deps.fetch, ...config, text: formatNotifyMessage(event, deps.env.siteUrl), timeoutMs: deps.timeoutMs });
      if (result.failed.length === 0) return "sent";
      deps.log({ event: "notify-failed", type: event.type, sent: result.sent, reasons: result.failed.map((f) => f.reason) });
      return result.sent > 0 ? "sent" : "failed";
    } catch {
      deps.log({ event: "notify-failed", type: event.type, reasons: ["internal"] });
      return "failed";
    }
  };

  const sendTest = async (): Promise<{ ok: true; sent: number } | { ok: false; error: string }> => {
    const config = telegramConfig(deps.env);
    if (!config) return { ok: false, error: "Bot belum diatur. Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_IDS dulu." };
    const result = await sendTelegram({ fetch: deps.fetch, ...config, text: formatTestMessage(deps.env.siteUrl), timeoutMs: deps.timeoutMs });
    if (result.failed.length === 0) return { ok: true, sent: result.sent };
    deps.log({ event: "notify-test-failed", sent: result.sent, reasons: result.failed.map((f) => f.reason) });
    const first = result.failed[0];
    const detail = first.reason === "timeout" ? "Telegram gak merespons (timeout)." : first.reason === "network" ? "Gagal terhubung ke Telegram." : `Telegram menolak (${first.reason.replace("http_", "HTTP ")}${first.description ? `: ${first.description}` : ""}).`;
    return { ok: false, error: `Terkirim ke ${result.sent} dari ${config.chatIds.length} chat. ${detail}` };
  };

  return { notify, sendTest };
}
