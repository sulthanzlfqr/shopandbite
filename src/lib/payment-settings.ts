import { DEFAULT_BANK_ACCOUNTS } from "./config";
import { parseWaTemplates } from "./wa-templates";
import { parseDadakanSettings } from "./dadakan";
import { parsePrioritasSettings } from "./prioritas";
import { parseAntriSettings } from "./antri";
import { parseAutoCompleteDays } from "./order-complete";
import { DEFAULT_DRINK_FEE } from "./fees";
import { DEFAULT_TAX_ROUNDING, isTaxRounding } from "./tax";
import type { BankAccount, PaymentMethod, PaymentSettings, PricingSettings } from "./types";

export const DEFAULT_PRICING: PricingSettings = { drinkFee: DEFAULT_DRINK_FEE, taxRounding: DEFAULT_TAX_ROUNDING };

export const PRICING_LIMITS = { drinkFee: { min: 0, max: 1_000_000 } } as const;

export function parsePricingSettings(raw: unknown): PricingSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fee = data.drinkFee;
  const drinkFee = typeof fee === "number" && Number.isInteger(fee) && fee >= PRICING_LIMITS.drinkFee.min && fee <= PRICING_LIMITS.drinkFee.max ? fee : DEFAULT_PRICING.drinkFee;
  return { drinkFee, taxRounding: isTaxRounding(data.taxRounding) ? data.taxRounding : DEFAULT_PRICING.taxRounding };
}

export function validatePricingSettings(raw: unknown): { drinkFee?: number; taxRounding?: 1 | 100 } | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Pengaturan biaya gak valid." };
  const b = raw as Record<string, unknown>;
  const patch: { drinkFee?: number; taxRounding?: 1 | 100 } = {};
  if (b.drinkFee !== undefined) {
    const v = b.drinkFee;
    if (typeof v !== "number" || !Number.isInteger(v) || v < PRICING_LIMITS.drinkFee.min || v > PRICING_LIMITS.drinkFee.max) return { error: "Biaya jasa minuman harus angka bulat 0 sampai 1 juta." };
    patch.drinkFee = v;
  }
  if (b.taxRounding !== undefined) {
    if (!isTaxRounding(b.taxRounding)) return { error: "Pembulatan PPN harus Rp1 atau Rp100." };
    patch.taxRounding = b.taxRounding;
  }
  if (!Object.keys(patch).length) return { error: "Gak ada perubahan yang dikirim." };
  return patch;
}

export const MAX_BANK_ACCOUNTS = 10;

function cleanAccount(raw: unknown): BankAccount | null {
  if (!raw || typeof raw !== "object") return null;
  const { code, name, accountNumber, accountName } = raw as Record<string, unknown>;
  if (typeof code !== "string" || typeof name !== "string" || typeof accountNumber !== "string" || typeof accountName !== "string") return null;
  return { code, name, accountNumber, accountName };
}

export function parsePaymentSettings(raw: unknown): PaymentSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const bankAccounts = Array.isArray(data.bankAccounts)
    ? data.bankAccounts.map(cleanAccount).filter((a): a is BankAccount => !!a)
    : DEFAULT_BANK_ACCOUNTS;
  const qrisImageUrl = typeof data.qrisImageUrl === "string" && data.qrisImageUrl ? data.qrisImageUrl : null;
  return { pricing: parsePricingSettings(data), bankAccounts, qrisImageUrl, dadakan: parseDadakanSettings(data), prioritas: parsePrioritasSettings(data), antri: parseAntriSettings(data), autoCompleteDays: parseAutoCompleteDays(data.autoCompleteDays), waTemplates: parseWaTemplates(data.waTemplates), waPickupInfo: typeof data.waPickupInfo === "string" ? data.waPickupInfo : "" };
}

const codeOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

export function validateBankAccounts(raw: unknown): BankAccount[] | { error: string } {
  if (!Array.isArray(raw)) return { error: "Daftar rekening gak valid." };
  if (raw.length > MAX_BANK_ACCOUNTS) return { error: `Maksimal ${MAX_BANK_ACCOUNTS} rekening.` };
  const out: BankAccount[] = [];
  for (const item of raw) {
    const a = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const name = typeof a.name === "string" ? a.name.trim() : "";
    const accountNumber = typeof a.accountNumber === "string" ? a.accountNumber.replace(/[\s-]/g, "") : "";
    const accountName = typeof a.accountName === "string" ? a.accountName.trim() : "";
    if (name.length < 2 || name.length > 40) return { error: "Nama bank 2–40 karakter." };
    if (!/^\d{5,20}$/.test(accountNumber)) return { error: `Nomor rekening ${name} harus 5–20 digit angka.` };
    if (accountName.length < 3 || accountName.length > 80) return { error: `Nama pemilik rekening ${name} 3–80 karakter.` };
    const code = (typeof a.code === "string" && /^[a-z0-9-]{2,40}$/.test(a.code) ? a.code : codeOf(name)) || "bank";
    if (out.some((x) => x.code === code)) return { error: `Bank ${name} dobel. Pakai nama yang beda ya.` };
    out.push({ code, name, accountNumber, accountName });
  }
  return out;
}

export function paymentMethodShape(raw: unknown): PaymentMethod | null {
  if (!raw || typeof raw !== "object") return null;
  const { type, provider } = raw as { type?: unknown; provider?: unknown };
  if (type === "qris") return { type: "qris" };
  if (type === "bank" && typeof provider === "string" && /^[a-z0-9-]{1,40}$/.test(provider)) return { type, provider };
  return null;
}

export function paymentMethodAllowed(method: PaymentMethod, settings: PaymentSettings) {
  if (method.type === "qris") return !!settings.qrisImageUrl;
  if (method.type === "bank") return settings.bankAccounts.some((b) => b.code === method.provider);
  return false;
}

export function defaultPaymentMethod(settings: PaymentSettings): PaymentMethod | null {
  if (settings.bankAccounts.length) return { type: "bank", provider: settings.bankAccounts[0].code };
  if (settings.qrisImageUrl) return { type: "qris" };
  return null;
}

export function flexibleOrdering(settings: Pick<PaymentSettings, "dadakan" | "prioritas">) {
  return settings.dadakan.acceptDadakan || settings.prioritas.acceptPrioritas;
}
