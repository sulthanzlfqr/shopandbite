import { toLocalIso } from "./data/convert";
import type { Batch, PaymentSettings, Product, Restaurant } from "./types";

export type CatalogData = {
  restaurants: Restaurant[];
  products: Product[];
  batches: Batch[];
  paymentSettings: PaymentSettings;
};

export type CatalogPart = Partial<CatalogData>;

function isTimestamp(value: object): value is { toDate: () => Date } {
  return "toDate" in value && typeof (value as { toDate: unknown }).toDate === "function";
}

export function plainValue(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) return value.map(plainValue);
  if (value instanceof Date) return toLocalIso(value);
  if (typeof value === "object") {
    if (isTimestamp(value)) return toLocalIso(value.toDate());
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || typeof v === "function") continue;
      out[k] = plainValue(v);
    }
    return out;
  }
  if (typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") return null;
  return value;
}

export function plainDoc<T>(id: string, data: Record<string, unknown> | undefined): T {
  return { ...(plainValue(data ?? {}) as Record<string, unknown>), id } as T;
}

export const BATCH_CLOSED_MESSAGE = "Yah, batch ini udah tutup. Cek batch berikutnya ya";
export const BATCH_FULL_MESSAGE = "Batch ini udah penuh";

export function batchOrderBlock(batch: Pick<Batch, "status" | "capacity" | "orderCount"> | null | undefined) {
  if (!batch || batch.status !== "open") return BATCH_CLOSED_MESSAGE;
  const capacity = typeof batch.capacity === "number" && Number.isFinite(batch.capacity) && batch.capacity > 0 ? batch.capacity : null;
  if (capacity !== null && (batch.orderCount ?? 0) >= capacity) return BATCH_FULL_MESSAGE;
  return null;
}
