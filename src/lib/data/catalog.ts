"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { apiFetch } from "@/lib/api";
import { decodeSnapshot, EMPTY_CATALOG, partId, SNAPSHOT_COLLECTION, snapshotMeta, type PublicCatalog } from "@/lib/catalog-snapshot";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { byPosition } from "@/lib/positions";
import type { Batch, Product, Restaurant } from "@/lib/types";

export type CatalogName = "restaurants" | "products" | "batches";
type Positioned = { id: string; position?: number };
export type LocalEdit = { name: CatalogName; id: string; doc: Positioned | null };
type Overlay = { key: number; edits: LocalEdit[]; until: number };

export const LIVE_BATCH_STATUSES = ["open", "closed"] as const;

export function overlayList<T extends Positioned>(base: T[], name: CatalogName, overlays: Overlay[], version: number, live?: Map<string, T>): T[] {
  const map = new Map(base.map((d) => [d.id, d]));
  if (live) for (const [id, d] of live) map.set(id, d);
  for (const o of overlays) {
    if (version >= o.until) continue;
    for (const e of o.edits) {
      if (e.name !== name) continue;
      if (e.doc) map.set(e.id, { ...(map.get(e.id) ?? {}), ...e.doc } as T);
      else map.delete(e.id);
    }
  }
  return [...map.values()].sort(byPosition);
}

async function readParts(main: Record<string, unknown>) {
  const meta = snapshotMeta(main);
  if (!meta) return null;
  const db = firestore();
  const rest = await Promise.all(Array.from({ length: meta.parts - 1 }, (_, i) => getDoc(doc(db, SNAPSHOT_COLLECTION, partId("public", i + 1))).then((s) => s.data())));
  return decodeSnapshot<PublicCatalog>(main, rest);
}

export function useAdminCatalog(enabled: boolean, notify: (message: string) => void) {
  const [snap, setSnap] = useState<{ catalog: PublicCatalog; version: number } | null>(null);
  const [liveBatches, setLiveBatches] = useState<Map<string, Batch> | null>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);
  const versionRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const db = firestore();
    let requested = false;
    let seq = 0;
    const off = onSnapshot(
      doc(db, SNAPSHOT_COLLECTION, partId("public", 0)),
      (s) => {
        const mine = ++seq;
        if (!s.exists()) {
          if (requested) return;
          requested = true;
          apiFetch<{ version?: number }>("/api/admin/revalidate", "POST", { tags: ["catalog"], ensure: true }).catch((err) => {
            setSnap((cur) => cur ?? { catalog: EMPTY_CATALOG, version: 0 });
            notifyRef.current(firestoreErrorMessage(err, "Gagal memuat data katalog"));
          });
          return;
        }
        readParts(s.data())
          .then((decoded) => {
            if (mine !== seq || !decoded) return;
            versionRef.current = decoded.meta.version;
            setSnap({ catalog: decoded.payload, version: decoded.meta.version });
            setOverlays((list) => (list.some((o) => decoded.meta.version >= o.until) ? list.filter((o) => decoded.meta.version < o.until) : list));
          })
          .catch((err) => notifyRef.current(firestoreErrorMessage(err, "Gagal memuat data katalog")));
      },
      (err) => {
        setSnap((cur) => cur ?? { catalog: EMPTY_CATALOG, version: 0 });
        notifyRef.current(firestoreErrorMessage(err, "Gagal memuat data katalog"));
      },
    );
    const offBatches = onSnapshot(
      query(collection(db, "batches"), where("status", "in", [...LIVE_BATCH_STATUSES])),
      (s) => setLiveBatches(new Map(s.docs.map((d) => [d.id, { ...d.data(), id: d.id } as Batch]))),
      () => setLiveBatches((cur) => cur ?? new Map()),
    );
    return () => {
      off();
      offBatches();
    };
  }, [enabled]);

  const keyRef = useRef(0);
  const applyLocal = useCallback((edits: LocalEdit[]) => {
    const key = ++keyRef.current;
    if (edits.length) setOverlays((list) => [...list, { key, edits, until: Number.MAX_SAFE_INTEGER }]);
    return (version?: number | null | "discard") => {
      const until = version === "discard" ? 0 : typeof version === "number" && version > 0 ? version : versionRef.current + 1;
      setOverlays((list) => (until <= versionRef.current ? list.filter((o) => o.key !== key) : list.map((o) => (o.key === key ? { ...o, until } : o))));
    };
  }, []);

  const version = snap?.version ?? 0;
  const base = snap?.catalog;
  const restaurants = useMemo(() => overlayList<Restaurant>(base?.restaurants ?? [], "restaurants", overlays, version), [base, overlays, version]);
  const products = useMemo(() => overlayList<Product>(base?.products ?? [], "products", overlays, version), [base, overlays, version]);
  const batches = useMemo(() => overlayList<Batch>(base?.batches ?? [], "batches", overlays, version, liveBatches ?? undefined), [base, overlays, version, liveBatches]);

  return {
    restaurants,
    products,
    batches,
    catalogReady: snap !== null && liveBatches !== null,
    applyLocal,
  };
}
