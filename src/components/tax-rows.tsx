import { SummaryRow } from "@/components/ui";
import { rupiah } from "@/lib/format";
import { taxRowsFor } from "@/lib/tax";
import type { Order } from "@/lib/types";

export function TaxRows({ order, fallbackName }: { order: Pick<Order, "items"> & Partial<Pick<Order, "taxes" | "taxTotal">>; fallbackName?: string }) {
  const rows = taxRowsFor(order, fallbackName);
  return (
    <>
      {rows.map((t) => (
        <SummaryRow key={t.restaurantId} label={`${t.label} (${t.restaurantName})`} value={rupiah(t.taxAmount)} />
      ))}
    </>
  );
}
