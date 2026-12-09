import type { ChosenModifier, ModifierGroup, ModifierOption } from "./types";

export const MAX_MODIFIER_GROUPS = 10;
export const MAX_MODIFIER_OPTIONS = 20;

const ID = /^[a-z0-9-]{1,40}$/;

export type ModifierSelection = Record<string, string[]>;

export function modifierSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
}

export function visibleGroups(groups: ModifierGroup[], selection: ModifierSelection) {
  return groups.filter((g) => !g.showWhen || (selection[g.showWhen.groupId] ?? []).includes(g.showWhen.optionId));
}

export function modifierExtra(chosen: Pick<ChosenModifier, "price">[]) {
  return chosen.reduce((s, c) => s + c.price, 0);
}

export function chooseModifiers(groups: ModifierGroup[] | undefined, raw: unknown): { chosen: ChosenModifier[]; extra: number } | { error: string } {
  const list = groups ?? [];
  const selection: ModifierSelection = {};
  if (raw !== undefined && raw !== null) {
    if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Pilihan varian gak valid." };
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return { error: "Pilihan varian gak valid." };
      selection[k] = Array.from(new Set(v as string[]));
    }
  }
  for (const key of Object.keys(selection)) {
    if (!list.some((g) => g.id === key)) return { error: "Pilihan varian gak valid." };
  }
  const visible = visibleGroups(list, selection);
  const chosen: ChosenModifier[] = [];
  for (const g of list) {
    const picked = selection[g.id] ?? [];
    const shown = visible.includes(g);
    if (!shown) {
      if (picked.length) return { error: `${g.name} gak bisa dipilih buat pilihan ini.` };
      continue;
    }
    if (g.required && picked.length === 0) return { error: `Pilih ${g.name} dulu ya.` };
    if (!g.multi && picked.length > 1) return { error: `${g.name} cuma bisa pilih satu.` };
    for (const id of picked) {
      const opt = g.options.find((o) => o.id === id);
      if (!opt) return { error: `Pilihan ${g.name} gak valid.` };
      chosen.push({ groupId: g.id, groupName: g.name, optionId: opt.id, optionName: opt.name, price: opt.price });
    }
  }
  return { chosen, extra: modifierExtra(chosen) };
}

export function isSelection(raw: unknown): raw is ModifierSelection {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const entries = Object.entries(raw as Record<string, unknown>);
  return entries.length <= MAX_MODIFIER_GROUPS && entries.every(([k, v]) => ID.test(k) && Array.isArray(v) && v.length <= MAX_MODIFIER_OPTIONS && v.every((x) => typeof x === "string" && ID.test(x)));
}

export function selectionExtra(groups: ModifierGroup[] | undefined, selection: ModifierSelection | undefined) {
  if (!groups?.length || !selection) return 0;
  const res = chooseModifiers(groups, selection);
  return "error" in res ? 0 : res.extra;
}

export function selectionLabel(groups: ModifierGroup[] | undefined, selection: ModifierSelection | undefined) {
  if (!groups?.length || !selection) return "";
  const res = chooseModifiers(groups, selection);
  return "error" in res ? "" : modifierLabel(res.chosen);
}

export function needsModifiers(groups: ModifierGroup[] | undefined, selection: ModifierSelection | undefined) {
  if (!groups?.length) return false;
  return "error" in chooseModifiers(groups, selection ?? {});
}

export function modifierLabel(chosen: Pick<ChosenModifier, "optionName">[]) {
  return chosen.map((c) => c.optionName).join(", ");
}

export function validateModifierGroups(raw: unknown): ModifierGroup[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return { error: "Daftar varian gak valid." };
  if (raw.length > MAX_MODIFIER_GROUPS) return { error: `Maksimal ${MAX_MODIFIER_GROUPS} grup varian.` };
  const groups: ModifierGroup[] = [];
  for (const item of raw) {
    const g = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const name = typeof g.name === "string" ? g.name.trim() : "";
    if (name.length < 1 || name.length > 40) return { error: "Nama grup varian 1–40 karakter." };
    const id = typeof g.id === "string" && ID.test(g.id) ? g.id : modifierSlug(name) || `grup-${groups.length + 1}`;
    if (groups.some((x) => x.id === id)) return { error: `Grup varian ${name} dobel.` };
    if (!Array.isArray(g.options) || g.options.length === 0) return { error: `Grup ${name} butuh minimal satu pilihan.` };
    if (g.options.length > MAX_MODIFIER_OPTIONS) return { error: `Grup ${name} maksimal ${MAX_MODIFIER_OPTIONS} pilihan.` };
    const options: ModifierOption[] = [];
    for (const o of g.options) {
      const opt = o && typeof o === "object" ? (o as Record<string, unknown>) : {};
      const optName = typeof opt.name === "string" ? opt.name.trim() : "";
      if (optName.length < 1 || optName.length > 40) return { error: `Nama pilihan di ${name} 1–40 karakter.` };
      const price = opt.price === undefined || opt.price === null ? 0 : opt.price;
      if (typeof price !== "number" || !Number.isInteger(price) || price < 0 || price > 1_000_000) return { error: `Harga tambahan ${optName} harus 0–1.000.000.` };
      const optId = typeof opt.id === "string" && ID.test(opt.id) ? opt.id : modifierSlug(optName) || `opsi-${options.length + 1}`;
      if (options.some((x) => x.id === optId)) return { error: `Pilihan ${optName} di ${name} dobel.` };
      options.push({ id: optId, name: optName, price });
    }
    let showWhen: ModifierGroup["showWhen"] = null;
    if (g.showWhen && typeof g.showWhen === "object") {
      const sw = g.showWhen as Record<string, unknown>;
      if (typeof sw.groupId === "string" && typeof sw.optionId === "string" && sw.groupId && sw.optionId) showWhen = { groupId: sw.groupId, optionId: sw.optionId };
    }
    groups.push({ id, name, required: g.required === true, multi: g.multi === true, options, showWhen });
  }
  for (const g of groups) {
    if (!g.showWhen) continue;
    const parent = groups.find((x) => x.id === g.showWhen!.groupId);
    if (!parent || parent.id === g.id || !parent.options.some((o) => o.id === g.showWhen!.optionId)) return { error: `Syarat tampil grup ${g.name} gak valid.` };
  }
  return groups;
}
