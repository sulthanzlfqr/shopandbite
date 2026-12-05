"use client";

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage, tsMillis } from "@/lib/data/convert";
import type { Expense } from "@/lib/types";

type AdminData = { expenses: Expense[] | null; checklist: Record<string, string[]> | null; paymentRecipientNames: string[] | null };

export function useAdminData(admin: boolean, notify: (message: string) => void) {
  const [data, setData] = useState<AdminData>({ expenses: null, checklist: null, paymentRecipientNames: null });

  useEffect(() => {
    if (!admin) return;
    const db = firestore();
    const offExpenses = onSnapshot(
      collection(db, "expenses"),
      (snap) => {
        const expenses = snap.docs
          .map((d) => ({ id: d.id, at: d.data({ serverTimestamps: "estimate" }).createdAt, data: d.data() }))
          .sort((a, b) => tsMillis(a.at) - tsMillis(b.at))
          .map(({ id, data: e }) => ({ id, label: e.label, amount: e.amount, batchId: e.batchId || undefined }) as Expense);
        setData((s) => ({ ...s, expenses }));
      },
      (err) => {
        setData((s) => ({ ...s, expenses: [] }));
        notify(firestoreErrorMessage(err, "Gagal memuat pengeluaran"));
      },
    );
    const offChecklist = onSnapshot(
      doc(db, "settings", "checklist"),
      (snap) => {
        const raw = (snap.exists() ? snap.data() : {}) as Record<string, unknown>;
        const checklist = Object.fromEntries(Object.entries(raw).filter(([, v]) => Array.isArray(v))) as Record<string, string[]>;
        setData((s) => ({ ...s, checklist }));
      },
      (err) => {
        setData((s) => ({ ...s, checklist: {} }));
        notify(firestoreErrorMessage(err, "Gagal memuat ceklis belanja"));
      },
    );
    const offPayment = onSnapshot(
      doc(db, "settings", "payment"),
      (snap) => {
        const raw = snap.exists() ? snap.data().paymentRecipientNames : [];
        const paymentRecipientNames = Array.isArray(raw) ? raw.filter((n): n is string => typeof n === "string") : [];
        setData((s) => ({ ...s, paymentRecipientNames }));
      },
      (err) => {
        setData((s) => ({ ...s, paymentRecipientNames: [] }));
        notify(firestoreErrorMessage(err, "Gagal memuat nama penerima pembayaran"));
      },
    );
    return () => {
      offExpenses();
      offChecklist();
      offPayment();
    };
  }, [admin, notify]);

  return {
    expenses: admin ? data.expenses ?? [] : [],
    checklist: admin ? data.checklist ?? {} : {},
    paymentRecipientNames: admin ? data.paymentRecipientNames ?? [] : [],
  };
}
