import "server-only";

import { adminDb } from "@/lib/firebase/admin";
import { isEmptyChange, type CatalogChanges } from "@/lib/catalog-snapshot";
import { patchCatalogSnapshot, patchListSnapshot, rebuildSnapshot, type SnapshotResult } from "@/lib/server/catalog-snapshot";
import { reportFirestoreFailure } from "@/lib/server/quota";
import { expireTags, refreshTagsInBackground } from "@/lib/server/revalidate";

export type ChangeOutcome = { ok: true; snapshot: SnapshotResult | null } | { ok: false; error: unknown };

function logFailure(kind: string, err: unknown) {
  reportFirestoreFailure(err);
  console.error(JSON.stringify({ event: "snapshot-update-failed", kind, error: err instanceof Error ? err.message : String(err) }));
}

export async function catalogChanged(changes: CatalogChanges, opts: { rebuild?: boolean } = {}): Promise<ChangeOutcome> {
  if (!opts.rebuild && isEmptyChange(changes)) return { ok: true, snapshot: null };
  try {
    const snapshot = opts.rebuild ? strip(await rebuildSnapshot(adminDb(), "public")) : await patchCatalogSnapshot(adminDb(), changes);
    expireTags("catalog");
    return { ok: true, snapshot };
  } catch (err) {
    logFailure("catalog", err);
    return { ok: false, error: err };
  }
}

export async function listChanged(key: "reviews" | "requests", ids: string[], opts: { background?: boolean } = {}): Promise<ChangeOutcome> {
  try {
    const snapshot = await patchListSnapshot(adminDb(), key, ids);
    if (opts.background) refreshTagsInBackground(key);
    else expireTags(key);
    return { ok: true, snapshot };
  } catch (err) {
    logFailure(key, err);
    return { ok: false, error: err };
  }
}

export const reviewsChanged = (ids: string[], opts?: { background?: boolean }) => listChanged("reviews", ids, opts);
export const requestsChanged = (ids: string[], opts?: { background?: boolean }) => listChanged("requests", ids, opts);

function strip({ key, version, mode }: SnapshotResult): SnapshotResult {
  return { key, version, mode };
}
