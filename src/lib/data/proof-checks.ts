"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firestore } from "../firebase/client";
import { INTERNAL_COLLECTION, PROOF_CHECK_DOC } from "../proof/state";
import type { ProofCheck } from "../types";
import { proofCheckFromDoc, type ProofCheckDoc } from "./order-doc";

export const MAX_WATCHED_PROOF_CHECKS = 60;

type Entry = { check: ProofCheck | null };

export function useProofChecks(ids: string[]) {
  const key = useMemo(() => Array.from(new Set(ids)).sort().slice(0, MAX_WATCHED_PROOF_CHECKS).join(","), [ids]);
  const [state, setState] = useState<{ key: string; checks: Record<string, Entry> }>({ key: "", checks: {} });

  useEffect(() => {
    if (!key) return;
    const offs = key.split(",").map((id) =>
      onSnapshot(
        doc(firestore(), "orders", id, INTERNAL_COLLECTION, PROOF_CHECK_DOC),
        (snap) => {
          const data = snap.data({ serverTimestamps: "estimate" }) as ProofCheckDoc | undefined;
          const entry: Entry = { check: data && data.status ? proofCheckFromDoc(data) : null };
          setState((prev) => ({ key, checks: { ...(prev.key === key ? prev.checks : {}), [id]: entry } }));
        },
        () => undefined,
      ),
    );
    return () => offs.forEach((off) => off());
  }, [key]);

  return state.key === key ? state.checks : {};
}
