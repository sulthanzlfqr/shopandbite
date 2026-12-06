"use client";

import { useEffect, useState } from "react";
import { collection, collectionGroup, getDocs, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { requestFromDoc, type RequestRow } from "@/lib/request-doc";

export type { RequestRow } from "@/lib/request-doc";

export function useAdminRequests() {
  const [list, setList] = useState<RequestRow[] | null>(null);
  useEffect(() => {
    return onSnapshot(
      collection(firestore(), "restaurantRequests"),
      (snap) => setList(snap.docs.map((d) => requestFromDoc(d.id, d.data()))),
      () => setList([]),
    );
  }, []);
  return list;
}

export function useMyVotes(uid: string | null) {
  const [votes, setVotes] = useState<{ uid: string; map: Record<string, boolean> }>({ uid: "", map: {} });
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    getDocs(query(collectionGroup(firestore(), "votes"), where("uid", "==", uid)))
      .then((snap) => {
        const map: Record<string, boolean> = {};
        for (const d of snap.docs) {
          const requestId = d.ref.parent.parent?.id;
          if (requestId) map[requestId] = true;
        }
        if (alive) setVotes((v) => ({ uid, map: { ...map, ...(v.uid === uid ? v.map : {}) } }));
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, [uid]);
  const map = votes.uid === uid ? votes.map : {};
  return {
    voted: (id: string) => map[id] === true,
    set: (id: string, value: boolean) => uid && setVotes((v) => ({ uid, map: { ...(v.uid === uid ? v.map : {}), [id]: value } })),
  };
}
