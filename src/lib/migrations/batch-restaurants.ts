import { resolveFee, DRINK_FEE } from "../fees";
import type { Batch, FeeRule, Product, Restaurant } from "../types";
import { V13_FEE_SPECS, type FeeSpec } from "./fee-spec";

export type BatchPlan = {
  updates: { id: string; label: string; restaurantIds: string[] }[];
  skipped: { id: string; label: string; reason: string }[];
};

const label = (b: Pick<Batch, "number" | "name">) => `Batch #${b.number} · ${b.name}`;

export function isUpcomingOrOpen(batch: Pick<Batch, "status" | "shoppingDate">, today: string) {
  if (batch.status === "open") return true;
  return batch.status === "closed" && typeof batch.shoppingDate === "string" && batch.shoppingDate >= today;
}

export function planBatchRestaurants(batches: Batch[], restaurants: Pick<Restaurant, "id" | "isAvailable">[], today: string): BatchPlan {
  const active = restaurants.filter((r) => r.isAvailable).map((r) => r.id).sort();
  const plan: BatchPlan = { updates: [], skipped: [] };
  for (const b of batches) {
    if (!isUpcomingOrOpen(b, today)) {
      plan.skipped.push({ id: b.id, label: label(b), reason: `status ${b.status}${b.status === "closed" ? ", tanggal belanja udah lewat" : ""}, gak diubah` });
      continue;
    }
    if (Array.isArray(b.restaurantIds) && b.restaurantIds.length > 0) {
      plan.skipped.push({ id: b.id, label: label(b), reason: `udah punya ${b.restaurantIds.length} resto, gak ditimpa` });
      continue;
    }
    plan.updates.push({ id: b.id, label: label(b), restaurantIds: active });
  }
  return plan;
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

export function specFor(restaurant: Pick<Restaurant, "id" | "name">, specs: FeeSpec[] = V13_FEE_SPECS) {
  return specs.find((s) => s.id === restaurant.id) ?? specs.find((s) => s.aliases.includes(norm(restaurant.name)));
}

const sameRule = (a: FeeRule | undefined, b: FeeRule) =>
  !!a && a.amount === b.amount && a.unit === b.unit && (a.minQty ?? 0) === (b.minQty ?? 0) && (a.boxMultiple ?? 0) === (b.boxMultiple ?? 0);

const ruleText = (r: FeeRule | undefined) => (r ? `Rp${r.amount}/${r.unit}${r.minQty ? ` min ${r.minQty}` : ""}${r.boxMultiple ? ` kelipatan ${r.boxMultiple}` : ""}` : "(kosong)");

export type FeePlan = {
  restaurants: { id: string; name: string; patch: Partial<Pick<Restaurant, "feeRule" | "bundleFee">>; changes: string[] }[];
  products: { id: string; name: string; restaurantName: string; patch: Pick<Product, "jastipFee" | "feeUnit">; change: string }[];
  drinkOverrides: { id: string; name: string; restaurantName: string; fee: string }[];
  unknownRestaurants: { id: string; name: string; fee: string }[];
};

export function planFeeFixes(restaurants: Restaurant[], products: Product[], specs: FeeSpec[] = V13_FEE_SPECS): FeePlan {
  const plan: FeePlan = { restaurants: [], products: [], drinkOverrides: [], unknownRestaurants: [] };
  const fixed = new Map<string, Restaurant>();
  for (const r of restaurants) {
    const spec = specFor(r, specs);
    if (!spec) {
      plan.unknownRestaurants.push({ id: r.id, name: r.name, fee: ruleText(r.feeRule) });
      continue;
    }
    const patch: Partial<Pick<Restaurant, "feeRule" | "bundleFee">> = {};
    const changes: string[] = [];
    if (!sameRule(r.feeRule, spec.feeRule)) {
      patch.feeRule = spec.feeRule;
      changes.push(`feeRule ${ruleText(r.feeRule)} -> ${ruleText(spec.feeRule)}`);
    }
    if (spec.bundleFee !== undefined && r.bundleFee !== spec.bundleFee) {
      patch.bundleFee = spec.bundleFee;
      changes.push(`bundleFee ${r.bundleFee ?? "(kosong)"} -> ${spec.bundleFee}`);
    }
    if (changes.length) plan.restaurants.push({ id: r.id, name: r.name, patch, changes });
    fixed.set(r.id, { ...r, ...patch });
  }
  for (const p of products) {
    const r = fixed.get(p.restaurantId);
    if (!r) continue;
    const fee = resolveFee(p, r);
    if (p.isDrink && (fee.amount !== DRINK_FEE.amount || fee.unit !== DRINK_FEE.unit)) {
      plan.drinkOverrides.push({ id: p.id, name: p.name, restaurantName: r.name, fee: `Rp${fee.amount}/${fee.unit}` });
    }
    if (p.jastipFee !== fee.amount || p.feeUnit !== fee.unit) {
      plan.products.push({ id: p.id, name: p.name, restaurantName: r.name, patch: { jastipFee: fee.amount, feeUnit: fee.unit }, change: `Rp${p.jastipFee}/${p.feeUnit ?? "-"} -> Rp${fee.amount}/${fee.unit}` });
    }
  }
  return plan;
}
