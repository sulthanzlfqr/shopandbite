import { getAvailability, isPurchasable } from "./availability";
import type { CartLine } from "./store";
import type { Batch } from "./types";

export function cartIssues(lines: CartLine[], batches: Batch[]) {
  const unavailable = lines.filter((l) => !isPurchasable(getAvailability(l.product, batches, l.batchId, l.restaurant)));
  const batchIds = Array.from(new Set(lines.map((l) => l.batchId)));
  return { unavailable, batchIds, mixed: batchIds.length > 1 };
}
