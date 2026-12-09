"use client";

import { flexibleOrdering } from "@/lib/payment-settings";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ShoppingBag } from "lucide-react";
import { Modal } from "@/components/modal";
import { rupiah } from "@/lib/format";
import { planReorder } from "@/lib/reorder";
import { useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

export function ReorderModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const router = useRouter();
  const { products, restaurants, batches, addManyToCart, catalogReady, paymentSettings } = useStore();
  const acceptDadakan = flexibleOrdering(paymentSettings);
  const drinkFee = paymentSettings.pricing.drinkFee;
  const plan = useMemo(() => planReorder(order, { products, restaurants, batches }, { acceptDadakan, drinkFee }), [order, products, restaurants, batches, acceptDadakan, drinkFee]);
  const batch = batches.find((b) => b.id === plan.batchId);

  const add = () => {
    if (!plan.available.length) return;
    addManyToCart(
      plan.available.map((l) => ({ productId: l.productId, qty: l.qty })),
      plan.batchId ?? "",
    );
    onClose();
    router.push("/cart");
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Pesan lagi"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={!plan.available.length} onClick={add}>
            <ShoppingBag className="size-4" /> Masukin ke keranjang
          </button>
        </div>
      }
    >
      {!catalogReady ? (
        <p className="text-sm text-ink/60">Lagi ngecek menu terbaru...</p>
      ) : (
        <div className="space-y-5">
          {plan.available.length > 0 ? (
            <div>
              <p className="kicker text-pink-deep">Bisa dipesan lagi{batch ? ` · ${batch.name}` : plan.dadakan ? " · order dadakan" : ""}</p>
              <ul className="mt-2 space-y-2">
                {plan.available.map((l) => (
                  <li key={l.productId} className="rounded-lg border-2 border-ink bg-paper px-3 py-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-semibold">{l.qty}× {l.name}</span>
                        <span className="text-xs text-ink/60">{l.restaurantName}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        {rupiah(l.price)}
                        <span className="block text-xs text-ink/60">+ biaya jasa {rupiah(l.jastipFee)}</span>
                      </span>
                    </div>
                    {l.priceChanged && (
                      <p className="mt-1.5 rounded bg-yellow px-2 py-1 text-xs font-semibold">
                        Harga berubah: dulu {rupiah(l.oldPrice)} + fee {rupiah(l.oldFee)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-lg border-2 border-dashed border-ink p-4 text-sm">Yah, semua menu dari pesanan ini lagi gak bisa dipesan. Cek resto lain dulu ya.</p>
          )}
          {plan.unavailable.length > 0 && (
            <div>
              <p className="kicker text-ink/60">Lagi gak bisa dipesan</p>
              <ul className="mt-2 space-y-1.5">
                {plan.unavailable.map((m, i) => (
                  <li key={`${m.name}-${i}`} className="flex items-start gap-2 text-sm text-ink/70">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" />
                    <span><span className="font-semibold text-ink">{m.name}</span> · {m.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-ink/55">Harga ngikutin data terbaru. Minimal beli, kelipatan box, dan kuota tetap dicek lagi di keranjang.</p>
        </div>
      )}
    </Modal>
  );
}
