export type NumberRule = { min?: number; max?: number; required?: boolean };

const MAX_DIGITS = 12;

export function digitsOnly(raw: string) {
  const withoutCents = raw.replace(/,\d{1,2}\s*$/, "");
  const digits = withoutCents.replace(/\D/g, "").slice(0, MAX_DIGITS);
  return digits.replace(/^0+(?=\d)/, "");
}

export function formatDigits(digits: string, thousands: boolean) {
  return thousands ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : digits;
}

export function inputText(raw: string, thousands: boolean) {
  return formatDigits(digitsOnly(raw), thousands);
}

export function textOfValue(value: number | null | undefined, thousands: boolean) {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return "";
  return formatDigits(String(Math.round(value)), thousands);
}

export function valueOfText(text: string): number | null {
  const digits = digitsOnly(text);
  return digits === "" ? null : Number(digits);
}

function show(n: number, thousands: boolean) {
  return formatDigits(String(n), thousands);
}

export function numberError(value: number | null | undefined, rule: NumberRule, thousands = false): string | null {
  if (value === null || value === undefined || Number.isNaN(value)) return rule.required === false ? null : "Wajib diisi";
  if (rule.min !== undefined && value < rule.min) return `Minimal ${thousands ? "Rp" : ""}${show(rule.min, thousands)}`;
  if (rule.max !== undefined && value > rule.max) return `Maksimal ${thousands ? "Rp" : ""}${show(rule.max, thousands)}`;
  return null;
}

export function parseNumberText(text: string, rule: NumberRule, thousands = false): { value: number | null } | { error: string } {
  const value = valueOfText(text);
  const error = numberError(value, rule, thousands);
  return error ? { error } : { value };
}
