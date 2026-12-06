import { takeSlot } from "@/lib/proof/rate-limit";

export type SlotTx = {
  get(ref: SlotRef): Promise<{ data(): Record<string, unknown> | undefined }>;
  set(ref: SlotRef, data: Record<string, unknown>): unknown;
};
export type SlotRef = object;
export type SlotDb = {
  collection(name: string): { doc(id: string): SlotRef };
  runTransaction<T>(fn: (tx: SlotTx) => Promise<T>): Promise<T>;
};

export async function takeRateSlot(db: SlotDb, key: string, limit: number, windowMs: number, now = Date.now()) {
  const ref = db.collection("rateLimits").doc(key);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const slot = takeSlot(snap.data()?.history, now, limit, windowMs);
    if (slot.allowed) tx.set(ref, { history: slot.history, updatedAt: new Date(now) });
    return slot;
  });
}
