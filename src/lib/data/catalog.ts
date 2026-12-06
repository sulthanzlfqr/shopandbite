"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { byPosition } from "@/lib/positions";
import type { Batch, Product, Restaurant } from "@/lib/types";

type Positioned = { id: string; position?: number };

type Catalog = { restaurants: Restaurant[] | null; products: Product[] | null; batches: Batch[] | null };

export function useLiveCatalog(enabled: boolean, notify: (message: string) => void) {
  const [data, setData] = useState<Catalog>({ restaurants: null, products: null, batches: null });

  useEffect(() => {
    if (!enabled) return;
    const db = firestore();
    const listen = <K extends keyof Catalog>(name: K) =>
      onSnapshot(
        collection(db, name),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Positioned).sort(byPosition);
          setData((s) => ({ ...s, [name]: list }));
        },
        (err) => {
          setData((s) => ({ ...s, [name]: s[name] ?? [] }));
          notify(firestoreErrorMessage(err, "Gagal memuat data katalog"));
        },
      );
    const offs = [listen("restaurants"), listen("products"), listen("batches")];
    return () => offs.forEach((off) => off());
  }, [enabled, notify]);

  return {
    restaurants: data.restaurants ?? [],
    products: data.products ?? [],
    batches: data.batches ?? [],
    catalogReady: data.restaurants !== null && data.products !== null && data.batches !== null,
  };
}
