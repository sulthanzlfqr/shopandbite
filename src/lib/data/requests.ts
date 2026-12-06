"use client";

import { useEffect, useState } from "react";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { tsToLocal } from "@/lib/data/convert";
import { PUBLIC_REQUEST_STATUSES } from "@/lib/requests";
import type { RequestStatus, RestaurantRequest } from "@/lib/types";

export type RequestRow = RestaurantRequest & { restaurantSlug?: string | null; mergedIds?: string[] };

export function requestFromDoc(id: string, d: Record<string, unknown>): RequestRow {
  return {
    id,
    name: String(d.name ?? ""),
    instagram: String(d.instagram ?? ""),
    menu: typeof d.menu === "string" ? d.menu : "",
    reason: typeof d.reason === "string" ? d.reason : "",
    status: (d.status as RequestStatus) ?? "review",
    voteCount: Number(d.voteCount ?? 0),
    restaurantId: typeof d.restaurantId === "string" ? d.restaurantId : null,
    restaurantSlug: typeof d.restaurantSlug === "string" ? d.restaurantSlug : null,
    createdBy: String(d.createdBy ?? ""),
    createdAt: tsToLocal(d.createdAt),
    mergedIds: Array.isArray(d.mergedIds) ? (d.mergedIds as string[]) : [],
  };
}

export function useRequests(all: boolean) {
  const [list, setList] = useState<RequestRow[] | null>(null);
  useEffect(() => {
    const ref = collection(firestore(), "restaurantRequests");
    const q = all ? ref : query(ref, where("status", "in", PUBLIC_REQUEST_STATUSES));
    return onSnapshot(
      q,
      (snap) => setList(snap.docs.map((d) => requestFromDoc(d.id, d.data()))),
      () => setList([]),
    );
  }, [all]);
  return list;
}

export function useMyVotes(uid: string | null, ids: string[]) {
  const [votes, setVotes] = useState<{ uid: string; map: Record<string, boolean> }>({ uid: "", map: {} });
  const key = ids.join(",");
  useEffect(() => {
    if (!uid || !key) return;
    let alive = true;
    const list = key.split(",");
    Promise.all(list.map((id) => getDoc(doc(firestore(), "restaurantRequests", id, "votes", uid)).then((s) => [id, s.exists()] as const).catch(() => [id, false] as const))).then((entries) => {
      if (alive) setVotes((v) => ({ uid, map: { ...(v.uid === uid ? v.map : {}), ...Object.fromEntries(entries) } }));
    });
    return () => {
      alive = false;
    };
  }, [uid, key]);
  const map = votes.uid === uid ? votes.map : {};
  return {
    voted: (id: string) => map[id] === true,
    set: (id: string, value: boolean) => uid && setVotes((v) => ({ uid, map: { ...(v.uid === uid ? v.map : {}), [id]: value } })),
  };
}
