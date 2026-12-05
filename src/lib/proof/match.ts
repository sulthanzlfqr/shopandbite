import type { ExtractedProof } from "../types";

export const MIN_CONFIDENCE = 0.6;
export const PAID_BEFORE_ORDER_MS = 10 * 60 * 1000;
export const PAID_AFTER_NOW_MS = 5 * 60 * 1000;

export function normalizeName(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

export function normalizeReference(value: string | null | undefined) {
  if (!value) return null;
  const ref = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return ref.length >= 4 && ref.length <= 100 ? ref : null;
}

export function recipientMatches(extracted: string | null, names: string[]) {
  if (!extracted) return false;
  const got = normalizeName(extracted);
  if (got.length < 4) return false;
  return names.some((n) => {
    const want = normalizeName(n);
    return want.length >= 3 && (got.includes(want) || want.includes(got));
  });
}

export function parsePaidAt(value: string | null) {
  if (!value) return null;
  const trimmed = value.trim();
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  const [, y, mo, d, h = "00", mi = "00", s = "00", zone] = m;
  const tz = !zone ? "+07:00" : zone.toUpperCase() === "Z" ? "Z" : zone.includes(":") ? zone : `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const ms = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${tz}`);
  return Number.isNaN(ms) ? null : ms;
}

const rp = (n: number) => `Rp${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;

const wib = (ms: number) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}.${p.minute} WIB`;
};

export function readability(extracted: ExtractedProof) {
  if (extracted.isPaymentProof !== true) return "Gambar gak kebaca sebagai bukti pembayaran";
  if (extracted.confidence === null || extracted.confidence < MIN_CONFIDENCE) {
    return `Keyakinan pembacaan rendah (${extracted.confidence === null ? "?" : extracted.confidence.toFixed(2)})`;
  }
  return null;
}

export function matchReasons(
  extracted: ExtractedProof,
  order: { total: number; createdAtMs: number },
  recipientNames: string[],
  nowMs: number,
) {
  const reasons: string[] = [];
  if (extracted.amount === null) reasons.push("Nominal gak kebaca");
  else if (extracted.amount !== order.total) reasons.push(`Nominal beda: bukti ${rp(extracted.amount)}, order ${rp(order.total)}`);

  if (recipientNames.length === 0) reasons.push("Daftar nama penerima di settings masih kosong");
  else if (!extracted.recipientName) reasons.push("Nama penerima gak kebaca");
  else if (!recipientMatches(extracted.recipientName, recipientNames)) reasons.push(`Nama penerima beda: "${extracted.recipientName}"`);

  const paidAt = parsePaidAt(extracted.paidAt);
  if (paidAt === null) reasons.push("Waktu bayar gak kebaca");
  else if (paidAt < order.createdAtMs - PAID_BEFORE_ORDER_MS) reasons.push(`Waktu bayar (${wib(paidAt)}) sebelum order dibuat (${wib(order.createdAtMs)})`);
  else if (paidAt > nowMs + PAID_AFTER_NOW_MS) reasons.push(`Waktu bayar (${wib(paidAt)}) ada di masa depan`);

  if (!normalizeReference(extracted.reference)) reasons.push("Nomor referensi gak kebaca");
  return reasons;
}
