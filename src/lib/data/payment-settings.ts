"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { parsePaymentSettings } from "@/lib/payment-settings";
import type { PaymentSettings } from "@/lib/types";

export function usePaymentSettings() {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);

  useEffect(() => {
    return onSnapshot(
      doc(firestore(), "settings", "public"),
      (snap) => setSettings(parsePaymentSettings(snap.exists() ? snap.data() : {})),
      () => setSettings(parsePaymentSettings({})),
    );
  }, []);

  return { paymentSettings: settings ?? parsePaymentSettings({}), paymentSettingsReady: settings !== null };
}
