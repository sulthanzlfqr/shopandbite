"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage } from "@/lib/data/convert";
import type { Batch, Product, Restaurant } from "@/lib/types";

type Positioned = { id: string; position?: number };

export function byPosition<T extends Positioned>(a: T, b: T) {
  return (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id);
}

export function nextPosition(list: Positioned[]) {
  return Math.min(0, ...list.map((x) => x.position ?? 0)) - 1;
}

type Catalog = { restaurants: Restaurant[] | null; products: Product[] | null; batches: Batch[] | null };

export function useCatalog(notify: (message: string) => void) {
  const [data, setData] = useState<Catalog>({ restaurants: null, products: null, batches: null });

  useEffect(() => {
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
  }, [notify]);

  return {
    restaurants: data.restaurants ?? [],
    products: data.products ?? [],
    batches: data.batches ?? [],
    catalogReady: data.restaurants !== null && data.products !== null && data.batches !== null,
  };
}
