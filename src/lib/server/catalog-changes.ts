import "server-only";

import { adminDb } from "@/lib/firebase/admin";
import { isEmptyChange, type CatalogChanges } from "@/lib/catalog-snapshot";
import { patchCatalogSnapshot, patchListSnapshot, rebuildSnapshot, resolveSnapshot, type SnapshotResult } from "@/lib/server/catalog-snapshot";
import { reportFirestoreFailure } from "@/lib/server/quota";
import { expireTags, refreshTagsInBackground } from "@/lib/server/revalidate";

export type ChangeOutcome = { ok: true; snapshot: SnapshotResult | null } | { ok: false; error: unknown };

function logFailure(kind: string, err: unknown) {
  reportFirestoreFailure(err);
  console.error(JSON.stringify({ event: "snapshot-update-failed", kind, error: err instanceof Error ? err.message : String(err) }));
}

export type CatalogChangeOptions = { rebuild?: boolean; ensure?: boolean; route?: string };

async function applyCatalog(changes: CatalogChanges, opts: CatalogChangeOptions): Promise<SnapshotResult> {
  const db = adminDb();
  if (opts.ensure) {
    const res = await resolveSnapshot(db, "public", { route: opts.route });
    return { key: "public", version: res.version, mode: res.source === "fallback" ? "rebuild" : "patch" };
  }
  if (opts.rebuild) return strip(await rebuildSnapshot(db, "public", { reason: "admin", route: opts.route }));
  return patchCatalogSnapshot(db, changes, { route: opts.route });
}

export async function catalogChanged(changes: CatalogChanges, opts: CatalogChangeOptions = {}): Promise<ChangeOutcome> {
  if (!opts.rebuild && !opts.ensure && isEmptyChange(changes)) return { ok: true, snapshot: null };
  try {
    const snapshot = await applyCatalog(changes, opts);
    expireTags("catalog");
    return { ok: true, snapshot };
  } catch (err) {
    logFailure("catalog", err);
    return { ok: false, error: err };
  }
}

export async function listChanged(key: "reviews" | "requests", ids: string[], opts: { background?: boolean; route?: string } = {}): Promise<ChangeOutcome> {
  try {
    const snapshot = await patchListSnapshot(adminDb(), key, ids, { route: opts.route });
    if (opts.background) refreshTagsInBackground(key);
    else expireTags(key);
    return { ok: true, snapshot };
  } catch (err) {
    logFailure(key, err);
    return { ok: false, error: err };
  }
}

export const reviewsChanged = (ids: string[], opts?: { background?: boolean; route?: string }) => listChanged("reviews", ids, opts);
export const requestsChanged = (ids: string[], opts?: { background?: boolean; route?: string }) => listChanged("requests", ids, opts);

function strip({ key, version, mode }: SnapshotResult): SnapshotResult {
  return { key, version, mode };
}
