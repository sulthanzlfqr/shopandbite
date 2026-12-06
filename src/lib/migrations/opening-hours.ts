import { DAY_KEYS, parseOpeningHours, type DayHours, type DayKey, type OpeningHours } from "../opening-hours";

type Spec = { match: string; label: string; hours: OpeningHours };

function build(fill: DayHours, overrides: Partial<Record<DayKey, DayHours>> = {}): OpeningHours {
  return Object.fromEntries(DAY_KEYS.map((k) => [k, k in overrides ? overrides[k] ?? null : fill])) as OpeningHours;
}

export const OPENING_HOURS_DRAFTS: Spec[] = [
  { match: "roti macan", label: "Roti Macan", hours: build({ open: "10:00", close: "14:00" }, { fri: null }) },
  { match: "bolu bakar tunggal", label: "Bolu Bakar Tunggal", hours: build({ open: "07:00", close: "18:00" }) },
  { match: "batagor kahuripan", label: "Batagor Kahuripan", hours: build({ open: "08:00", close: "17:00" }) },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type OpeningHoursPlan = {
  updates: { id: string; name: string; hours: OpeningHours }[];
  skipped: { id: string; name: string; reason: string }[];
  missing: string[];
};

export function planOpeningHours(restaurants: { id: string; name: string; openingHours?: unknown }[]): OpeningHoursPlan {
  const plan: OpeningHoursPlan = { updates: [], skipped: [], missing: [] };
  for (const spec of OPENING_HOURS_DRAFTS) {
    const matches = restaurants.filter((r) => norm(r.name).includes(spec.match));
    if (!matches.length) plan.missing.push(spec.label);
    for (const r of matches) {
      if (parseOpeningHours(r.openingHours)) plan.skipped.push({ id: r.id, name: r.name, reason: "jam buka udah diisi admin, gak ditimpa" });
      else plan.updates.push({ id: r.id, name: r.name, hours: spec.hours });
    }
  }
  return plan;
}
