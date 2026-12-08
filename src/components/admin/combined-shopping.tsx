"use client";

import { useSearchParams } from "next/navigation";
import { ShoppingMode } from "@/components/admin/shopping-mode";
import { combinedKey } from "@/lib/shopping-hub";
import { useNowIso } from "@/lib/use-mounted";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function CombinedShopping() {
  const params = useSearchParams();
  const nowIso = useNowIso();
  const raw = params.get("tanggal");
  const date = raw && DATE.test(raw) ? raw : nowIso?.slice(0, 10);
  if (!date) return null;
  return <ShoppingMode key={date} batchId={combinedKey(date)} />;
}
