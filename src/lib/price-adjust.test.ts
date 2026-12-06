import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chargeUploadBlock, chargeUploadUpdate, chargeCheckUpdate, newChargeId, reviewCharge, waiveCharge, chargeKeyPattern, chargeProofKey, CHARGE_ID } from "./extra-charges";
import { cancelRefundPlan, effectiveTotals, itemRefundTotal, markItemRefunded, replaceItem } from "./order-rules";
import { chargeTotals, completionNeedsConfirm, moneySummary, outstandingCharges, pendingItemRefunds } from "./price-adjust";
import { notaLines } from "./print";
import type { Order, Product } from "./types";

const NOW = "2026-12-06T10:00";

function product(id: string, price: number, restaurantId = "r-a"): Product {
  return { id, restaurantId, name: id, price, jastipFee: 5000, feeUnit: "pcs", category: "Lainnya", description: "", image: "", available: true } as unknown as Product;
}

function order(patch: Partial<Order> = {}): Order {
  return {
    id: "SNB-1206-ABCD",
    createdAt: NOW,
    customerId: "u1",
    customerName: "Nadia",
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "b1",
    restaurantIds: ["r-a"],
    items: [{ productId: "p1", restaurantId: "r-a", restaurantName: "Resto A", name: "Bolu Keju", price: 30000, jastipFee: 5000, feeUnit: "pcs", qty: 2 }],
    subtotal: 60000,
    jastipTotal: 10000,
    deliveryFee: 0,
    total: 70000,
    paymentMethod: { type: "bank", provider: "bca" },
    paymentStatus: "paid",
    status: "shopping",
    ...patch,
  } as Order;
}

const apply = (o: Order, patch: Record<string, unknown>) => ({ ...o, ...patch }) as Order;

describe("ganti varian lebih murah", () => {
  it("refund: selisih masuk refund pending, total awal gak berubah", () => {
    const o = order();
    const res = replaceItem(o, { productId: "p1", replacement: product("p2", 25000), resolution: "refund", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const next = apply(o, res.patch);
    const so = next.items[0].stockOut;
    assert.equal(next.items[0].price, 25000);
    assert.ok(so?.action === "replace");
    assert.deepEqual(so.priceAdjustment, { type: "cheaper", amount: 10000, resolution: "refund", status: "pending" });
    assert.equal(next.total, 70000);
    assert.equal(itemRefundTotal(next), 10000);
    assert.equal(pendingItemRefunds(next).length, 1);
    assert.equal(effectiveTotals(next).subtotal, 50000);
    const m = moneySummary(next);
    assert.equal(m.diff, -10000);
    assert.equal(m.refunds, 10000);
    assert.equal(notaLines(next).refundTotal, 10000);
    assert.equal(notaLines(next).net, 60000);
  });

  it("refund selisih bisa ditandai selesai", () => {
    const o = order();
    const res = replaceItem(o, { productId: "p1", replacement: product("p2", 25000), resolution: "refund", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const next = apply(o, res.patch);
    const done = markItemRefunded(next, { productId: "p2", refundedAt: "2026-12-07", note: "BCA", now: NOW });
    assert.ok(!("error" in done));
    const after = apply(next, done.patch);
    const so = after.items[0].stockOut;
    assert.ok(so?.action === "replace" && so.priceAdjustment?.type === "cheaper" && so.priceAdjustment.resolution === "refund");
    assert.equal(so.priceAdjustment.status, "refunded");
    assert.equal(pendingItemRefunds(after).length, 0);
    assert.ok("error" in markItemRefunded(after, { productId: "p2", now: NOW }));
  });

  it("sesuai kesepakatan: wajib catatan, langsung settled tanpa refund", () => {
    const o = order();
    assert.ok("error" in replaceItem(o, { productId: "p1", replacement: product("p2", 25000), resolution: "other", note: " ", by: "a", now: NOW }));
    assert.ok("error" in replaceItem(o, { productId: "p1", replacement: product("p2", 25000), by: "a", now: NOW }));
    const res = replaceItem(o, { productId: "p1", replacement: product("p2", 25000), resolution: "other", note: "Diganti voucher", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const next = apply(o, res.patch);
    const so = next.items[0].stockOut;
    assert.ok(so?.action === "replace");
    assert.deepEqual(so.priceAdjustment, { type: "cheaper", amount: 10000, resolution: "other", note: "Diganti voucher", status: "settled" });
    assert.equal(itemRefundTotal(next), 0);
    assert.equal(pendingItemRefunds(next).length, 0);
  });
});

describe("ganti varian lebih mahal", () => {
  const replaced = () => {
    const o = order();
    const res = replaceItem(o, { productId: "p1", replacement: product("p3", 34000), chargeId: "xcabcdefgh", by: "a", now: NOW });
    assert.ok(!("error" in res));
    return apply(o, res.patch);
  };

  it("bikin tagihan tambahan sebesar selisih × qty, pesanan tetap jalan", () => {
    const o = replaced();
    assert.equal(o.status, "shopping");
    assert.equal(o.total, 70000);
    assert.equal(o.extraCharges?.length, 1);
    assert.equal(o.extraCharges?.[0].amount, 8000);
    assert.equal(o.extraCharges?.[0].status, "unpaid");
    assert.deepEqual(chargeTotals(o), { billed: 8000, paid: 0, outstanding: 8000, waived: 0, submitted: 0 });
    assert.equal(notaLines(o).extraOutstanding, 8000);
  });

  it("tanpa id tagihan ditolak", () => {
    assert.ok("error" in replaceItem(order(), { productId: "p1", replacement: product("p3", 34000), by: "a", now: NOW }));
  });

  it("upload bukti → dicek → disetujui jadi lunas", () => {
    const o = replaced();
    const key = chargeProofKey(o.id, "xcabcdefgh", "jpg", 1765000000000);
    assert.match(key, chargeKeyPattern(o.id, "xcabcdefgh"));
    const up = chargeUploadUpdate(o, "xcabcdefgh", { key, contentType: "image/jpeg", uploadedAt: NOW, uploadedBy: "customer" });
    assert.ok(!("error" in up));
    const submitted = apply(o, up);
    assert.equal(submitted.extraCharges?.[0].status, "submitted");
    assert.equal(submitted.extraCharges?.[0].uploads, 1);
    assert.deepEqual(chargeUploadBlock(submitted, "xcabcdefgh")?.status, 409);
    assert.equal(chargeUploadBlock(submitted, "xcabcdefgh", true), null);
    const checked = chargeCheckUpdate(submitted, "xcabcdefgh", key, { status: "match", reasons: [] });
    assert.ok(checked);
    assert.equal(chargeCheckUpdate(submitted, "xcabcdefgh", "lain", { status: "match", reasons: [] }), null);
    const approved = reviewCharge(apply(submitted, checked), "xcabcdefgh", { approve: true, by: "admin", now: NOW });
    assert.ok(!("error" in approved));
    const paid = apply(submitted, approved);
    assert.equal(paid.extraCharges?.[0].status, "paid");
    assert.equal(outstandingCharges(paid).length, 0);
    assert.equal(notaLines(paid).net, 78000);
    assert.equal(cancelRefundPlan(paid)?.amount, 78000);
  });

  it("bukti ditolak balik ke belum dibayar dengan alasan", () => {
    const o = replaced();
    const up = chargeUploadUpdate(o, "xcabcdefgh", { key: chargeProofKey(o.id, "xcabcdefgh", "png"), contentType: "image/png", uploadedAt: NOW, uploadedBy: "customer" });
    assert.ok(!("error" in up));
    const submitted = apply(o, up);
    assert.ok("error" in reviewCharge(submitted, "xcabcdefgh", { approve: false, reason: "x", by: "admin", now: NOW }));
    const rejected = reviewCharge(submitted, "xcabcdefgh", { approve: false, reason: "Nominal kurang", by: "admin", now: NOW });
    assert.ok(!("error" in rejected));
    assert.equal(rejected.extraCharges[0].status, "unpaid");
    assert.equal(rejected.extraCharges[0].rejection?.reason, "Nominal kurang");
  });

  it("customer maksimal upload 3 kali", () => {
    let o = replaced();
    for (let i = 0; i < 3; i++) {
      const up = chargeUploadUpdate(o, "xcabcdefgh", { key: `k${i}`, contentType: "image/png", uploadedAt: NOW, uploadedBy: "customer" });
      assert.ok(!("error" in up));
      o = apply(o, up);
      const rej = reviewCharge(o, "xcabcdefgh", { approve: false, reason: "Buram banget", by: "admin", now: NOW });
      assert.ok(!("error" in rej));
      o = apply(o, rej);
    }
    assert.equal(chargeUploadBlock(o, "xcabcdefgh")?.status, 429);
    assert.equal(chargeUploadBlock(o, "xcabcdefgh", true), null);
  });

  it("dibebaskan admin wajib catatan dan gak dihitung kurang bayar", () => {
    const o = replaced();
    assert.ok("error" in waiveCharge(o, "xcabcdefgh", { note: "", by: "admin", now: NOW }));
    const res = waiveCharge(o, "xcabcdefgh", { note: "Pelanggan setia", by: "admin", now: NOW });
    assert.ok(!("error" in res));
    const waived = apply(o, res);
    assert.equal(waived.extraCharges?.[0].status, "waived");
    assert.deepEqual(chargeTotals(waived), { billed: 0, paid: 0, outstanding: 0, waived: 8000, submitted: 0 });
    assert.ok("error" in waiveCharge(waived, "xcabcdefgh", { note: "lagi", by: "admin", now: NOW }));
    assert.ok("error" in chargeUploadUpdate(waived, "xcabcdefgh", { key: "k", contentType: "image/png", uploadedAt: NOW, uploadedBy: "customer" }));
  });

  it("tandai selesai saat masih ada tagihan butuh konfirmasi", () => {
    const o = replaced();
    assert.equal(completionNeedsConfirm(o, "completed"), true);
    assert.equal(completionNeedsConfirm(o, "packing"), false);
    const waived = apply(o, waiveCharge(o, "xcabcdefgh", { note: "Bonus", by: "a", now: NOW }) as Record<string, unknown>);
    assert.equal(completionNeedsConfirm(waived, "completed"), false);
  });
});

describe("id tagihan", () => {
  it("format id valid", () => {
    assert.match(newChargeId(), CHARGE_ID);
    assert.doesNotMatch("xc../etc", CHARGE_ID);
  });
});
