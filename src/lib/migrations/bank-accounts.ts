import { DEFAULT_BANK_ACCOUNTS } from "../config";
import { bankAccountLine } from "../format";
import type { BankAccount } from "../types";

export type BankAccountPlan = {
  bankAccounts: BankAccount[] | null;
  changes: string[];
  kept: string[];
  waTemplates: Record<string, string> | null;
  templateChanges: { id: string; before: string; after: string }[];
  recipientNames: string[] | null;
};

function cleanList(raw: unknown): BankAccount[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((a): a is Record<string, unknown> => !!a && typeof a === "object")
    .map((a) => ({
      code: typeof a.code === "string" ? a.code : "",
      name: typeof a.name === "string" ? a.name : "",
      accountNumber: typeof a.accountNumber === "string" ? a.accountNumber : "",
      accountName: typeof a.accountName === "string" ? a.accountName : "",
    }));
}

const digits = (s: string) => s.replace(/\D/g, "");

export function fixTemplateText(text: string, expected: BankAccount[] = DEFAULT_BANK_ACCOUNTS) {
  const numbers = expected.map((b) => b.accountNumber);
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const hardcoded = !line.includes("{rekening}") && (numbers.some((n) => digits(line).includes(n)) || /\ba\.n\.\s/i.test(line));
    if (!hardcoded) {
      out.push(line);
      continue;
    }
    if (out[out.length - 1] !== "{rekening}") out.push("{rekening}");
  }
  return out.join("\n");
}

export function planBankAccounts(input: { bankAccounts: unknown; waTemplates: unknown; recipientNames: unknown }, expected: BankAccount[] = DEFAULT_BANK_ACCOUNTS): BankAccountPlan {
  const current = cleanList(input.bankAccounts);
  const changes: string[] = [];
  const kept: string[] = [];
  let next: BankAccount[];
  if (!current) {
    next = expected.map((b) => ({ ...b }));
    changes.push(`bankAccounts belum ada di Firestore, diisi: ${expected.map(bankAccountLine).join(" | ")}`);
  } else {
    next = current.map((b) => ({ ...b }));
    for (const want of expected) {
      const i = next.findIndex((b) => b.code === want.code || digits(b.accountNumber) === want.accountNumber);
      if (i < 0) {
        next.push({ ...want });
        changes.push(`tambah ${bankAccountLine(want)}`);
        continue;
      }
      const have = next[i];
      const fixed = { ...have, code: have.code || want.code, name: have.name.trim() || want.name, accountNumber: want.accountNumber, accountName: want.accountName };
      if (fixed.accountName !== have.accountName) changes.push(`${want.name}: nama pemilik "${have.accountName}" → "${want.accountName}"`);
      if (fixed.accountNumber !== have.accountNumber) changes.push(`${want.name}: nomor "${have.accountNumber}" → "${want.accountNumber}"`);
      if (fixed.name !== have.name) changes.push(`${want.name}: nama bank "${have.name}" → "${fixed.name}"`);
      if (fixed.code !== have.code) changes.push(`${want.name}: kode "${have.code}" → "${fixed.code}"`);
      next[i] = fixed;
    }
    for (const b of next) if (!expected.some((w) => w.code === b.code || w.accountNumber === digits(b.accountNumber))) kept.push(`${bankAccountLine(b)} (rekening lain, gak diubah)`);
  }

  const templates = input.waTemplates && typeof input.waTemplates === "object" && !Array.isArray(input.waTemplates) ? (input.waTemplates as Record<string, unknown>) : {};
  const templateChanges: BankAccountPlan["templateChanges"] = [];
  const nextTemplates: Record<string, string> = {};
  for (const [id, value] of Object.entries(templates)) {
    if (typeof value !== "string") continue;
    const after = fixTemplateText(value, expected);
    nextTemplates[id] = after;
    if (after !== value) templateChanges.push({ id, before: value, after });
  }

  const names = Array.isArray(input.recipientNames) ? input.recipientNames.filter((n): n is string => typeof n === "string") : [];
  const owners = Array.from(new Set(expected.map((b) => b.accountName)));
  const missing = owners.filter((o) => !names.some((n) => n.trim().toLowerCase() === o.toLowerCase()));

  return {
    bankAccounts: changes.length ? next : null,
    changes,
    kept,
    waTemplates: templateChanges.length ? nextTemplates : null,
    templateChanges,
    recipientNames: missing.length ? [...names, ...missing] : null,
  };
}
