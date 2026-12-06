"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { queuePlaceFromDoc } from "@/lib/queue-place-doc";
import type { QueuePlace } from "@/lib/types";

export function useQueuePlaces(scope: "public" | "admin") {
  const [list, setList] = useState<QueuePlace[] | null>(null);
  useEffect(() => {
    const ref = collection(firestore(), "queuePlaces");
    const q = scope === "public" ? query(ref, where("active", "==", true)) : ref;
    return onSnapshot(
      q,
      (snap) => setList(snap.docs.map((d) => queuePlaceFromDoc(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name))),
      () => setList([]),
    );
  }, [scope]);
  return list;
}
