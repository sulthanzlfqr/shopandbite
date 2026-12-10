import type { Order } from "../types";

export function mergeOrders(active: Map<string, Order>, history: Map<string, Order>) {
  const out = new Map(history);
  for (const [id, o] of active) out.set(id, o);
  return [...out.values()].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}
