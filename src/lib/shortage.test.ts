import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allocationError, allocationOrders, allUnfulfilled, defaultAllocation, deliveredLines, planShortage, shortageForOrder, shortageNotifyOrders, shortageSummary, shortageWarnings } from "./shortage";
import { cancelRefundPlan, effectiveTotals, itemRefundTotal, markItemRefunded } from "./order-rules";
import { fulfilledQtyOf, moneySummary, pendingItemRefunds } from "./price-adjust";
import { labelGroups, notaLines } from "./print";
import { aggregateShopping } from "./shopping";
import type { Order, OrderItem, OrderType } from "./types";

const NOW = "2026-12-07T10:00";

function item(over: Partial<OrderItem> = {}): OrderItem {
  return { productId: "donat", restaurantId: "r1", restaurantName: "Donat Subur", name: "Donat Gula", price: 20000, jastipFee: 5000, qty: 3, ...over };
}

function order(id: string, over: Partial<Order> = {}, orderType: OrderType = "batch"): Order {
  const items = over.items ?? [item()];
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const jastip = items.reduce((s, i) => s + i.jastipFee * i.qty, 0);
  return {
    id,
    createdAt: "2026-12-05T10:00",
    customerId: "u1",
    customerName: `Cust ${id}`,
    whatsapp: "6281234567890",
    delivery: "pickup",
    batchId: "b1",
    orderType,
    restaurantIds: ["r1"],
    items,
    subtotal,
    jastipTotal: jastip,
    deliveryFee: 0,
    total: subtotal + jastip - (over.voucherDiscount ?? 0),
    paymentMethod: { type: "qris" },
    status: "shopping",
    paymentStatus: "paid",
    ...over,
  };
}

const X = order("SNB-1-AAAA", { verifiedAt: "2026-12-05T12:00" });
const Y = order("SNB-2-BBBB", { items: [item({ qty: 2 })], verifiedAt: "2026-12-05T11:00" });

describe("alokasi stok", () => {
  it("default prioritas dulu, lalu waktu bayar paling awal", () => {
    const P = order("SNB-3-CCCC", { items: [item({ qty: 1 })], verifiedAt: "2026-12-06T09:00" }, "prioritas");
    const refs = allocationOrders([X, Y, P], "donat");
    assert.deepEqual(defaultAllocation(refs, 1), { "SNB-3-CCCC": 1, "SNB-2-BBBB": 0, "SNB-1-AAAA": 0 });
    assert.deepEqual(defaultAllocation(refs, 4), { "SNB-3-CCCC": 1, "SNB-2-BBBB": 2, "SNB-1-AAAA": 1 });
    assert.deepEqual(defaultAllocation(allocationOrders([X, Y], "donat"), 1), { "SNB-2-BBBB": 1, "SNB-1-AAAA": 0 });
  });

  it("total alokasi harus sama dengan jumlah dibeli", () => {
    const refs = allocationOrders([X, Y], "donat");
    assert.equal(allocationError(refs, 1, { "SNB-1-AAAA": 1, "SNB-2-BBBB": 0 }), null);
    assert.equal(allocationError(refs, 1, { "SNB-1-AAAA": 1, "SNB-2-BBBB": 1 }), "Total alokasi 2, harus sama dengan jumlah dibeli (1).");
    assert.equal(allocationError(refs, 1, { "SNB-1-AAAA": 4, "SNB-2-BBBB": 0 }), "Alokasi SNB-1-AAAA harus 0 sampai 3.");
    assert.equal(allocationError(refs, 6, { "SNB-1-AAAA": 3, "SNB-2-BBBB": 2 }), "Jumlah dibeli harus 0 sampai 5.");
  });

  it("skenario 5 dibutuhkan, cuma ada 1: qty asli dan total gak berubah, kekurangan direfund", () => {
    const plan = planShortage([X, Y], { productId: "donat", bought: 1, allocations: [{ orderId: "SNB-1-AAAA", qty: 1 }, { orderId: "SNB-2-BBBB", qty: 0 }] }, "admin", NOW);
    assert.ok("updates" in plan);
    const x = { ...X, ...plan.updates[0].patch } as Order;
    const y = { ...Y, ...plan.updates[1].patch } as Order;
    assert.equal(x.items[0].qty, 3);
    assert.equal(x.total, X.total);
    assert.equal(fulfilledQtyOf(x.items[0]), 1);
    assert.deepEqual(x.items[0].shortage, { qty: 2, resolution: "refund", refundQty: 2, refundAmount: 50000, substitute: null, status: "pending", at: NOW, by: "admin" });
    assert.equal(y.items[0].shortage?.refundAmount, 50000);
    assert.equal(fulfilledQtyOf(y.items[0]), 0);
    assert.equal(pendingItemRefunds(x).length, 1);
    assert.equal(moneySummary(x).refunds, 50000);
    assert.deepEqual(effectiveTotals(x), { subtotal: 20000, jastip: 5000, tax: 0 });
  });

  it("menolak kalau udah dibagi atau ada pesanan yang kelewat", () => {
    const done = { ...X, items: [item({ fulfilledQty: 1, shortage: { qty: 2, resolution: "refund" as const, refundQty: 2, refundAmount: 50000, status: "pending" as const, at: NOW, by: "a" } })] };
    assert.equal((planShortage([done, Y], { productId: "donat", bought: 1, allocations: [{ orderId: done.id, qty: 1 }, { orderId: Y.id, qty: 0 }] }, "a", NOW) as { status: number }).status, 409);
    assert.equal((planShortage([X, Y], { productId: "donat", bought: 1, allocations: [{ orderId: X.id, qty: 1 }] }, "a", NOW) as { status: number }).status, 409);
  });
});

describe("refund kekurangan", () => {
  it("voucher yang motong fee dikurangi proporsional", () => {
    const o = order("SNB-4-DDDD", { items: [item(), item({ productId: "kopi", name: "Kopi", qty: 1 })], voucherDiscount: 4000 });
    const res = shortageForOrder(o, { productId: "donat", fulfilled: 1, by: "a", now: NOW });
    assert.ok("patch" in res);
    assert.equal(res.shortage?.refundAmount, 48000);
  });

  it("total refund gak boleh melebihi yang dibayar", () => {
    const o = order("SNB-5-EEEE", { refund: { status: "pending", amount: 60000 } });
    const res = shortageForOrder(o, { productId: "donat", fulfilled: 0, by: "a", now: NOW });
    assert.deepEqual(res, { error: "SNB-5-EEEE: Total refund Rp135.000 melebihi yang dibayar Rp75.000.", status: 409 });
  });

  it("campuran refund + ganti varian lebih murah (selisih direfund)", () => {
    const res = shortageForOrder(X, { productId: "donat", fulfilled: 1, substitute: { productId: "donat-coklat", qty: 1, resolution: "refund" }, replacement: { id: "donat-coklat", name: "Donat Coklat", price: 15000, restaurantId: "r1" }, by: "a", now: NOW });
    assert.ok("patch" in res);
    const sh = res.shortage!;
    assert.equal(sh.resolution, "substitute");
    assert.equal(sh.refundQty, 1);
    assert.equal(sh.refundAmount, 25000);
    assert.deepEqual(sh.substitute?.priceAdjustment, { type: "cheaper", amount: 5000, resolution: "refund", status: "pending" });
    const after = { ...X, ...res.patch } as Order;
    assert.equal(itemRefundTotal(after), 30000);
    assert.deepEqual(deliveredLines(after.items[0]).map((l) => [l.name, l.qty]), [["Donat Gula", 1], ["Donat Coklat", 1]]);
  });

  it("ganti varian lebih mahal jadi tagihan tambahan", () => {
    const res = shortageForOrder(X, { productId: "donat", fulfilled: 1, substitute: { productId: "donat-keju", qty: 2 }, replacement: { id: "donat-keju", name: "Donat Keju", price: 26000, restaurantId: "r1" }, chargeId: "xcabcdef12", by: "a", now: NOW });
    assert.ok("patch" in res);
    assert.equal(res.shortage?.refundAmount, 0);
    assert.equal(res.shortage?.status, "none");
    const charges = res.patch.extraCharges as { amount: number; reason: string }[];
    assert.equal(charges[0].amount, 12000);
    assert.match(charges[0].reason, /Donat Gula → Donat Keju \(2×\)/);
  });

  it("ganti varian harus dari resto yang sama dan jumlahnya gak lebih dari kekurangan", () => {
    assert.equal((shortageForOrder(X, { productId: "donat", fulfilled: 2, substitute: { productId: "x", qty: 2 }, replacement: { id: "x", name: "X", price: 20000, restaurantId: "r1" }, by: "a", now: NOW }) as { status: number }).status, 400);
    assert.equal((shortageForOrder(X, { productId: "donat", fulfilled: 2, substitute: { productId: "x", qty: 1 }, replacement: { id: "x", name: "X", price: 20000, restaurantId: "r2" }, by: "a", now: NOW }) as { status: number }).status, 400);
  });

  it("refund kekurangan bisa ditandai selesai", () => {
    const res = shortageForOrder(X, { productId: "donat", fulfilled: 1, by: "a", now: NOW });
    assert.ok("patch" in res);
    const after = { ...X, ...res.patch } as Order;
    const marked = markItemRefunded(after, { productId: "donat", refundedAt: "2026-12-08", now: NOW });
    assert.ok("patch" in marked);
    const items = marked.patch.items as OrderItem[];
    assert.equal(items[0].shortage?.status, "refunded");
    assert.equal(pendingItemRefunds({ items }).length, 0);
  });
});

describe("semua habis", () => {
  it("batal & refund penuh tanpa dobel", () => {
    const res = shortageForOrder(X, { productId: "donat", fulfilled: 0, by: "a", now: NOW });
    assert.ok("patch" in res);
    const after = { ...X, ...res.patch } as Order;
    assert.equal(allUnfulfilled(after), true);
    assert.equal(cancelRefundPlan(after), null);
    assert.equal(itemRefundTotal(after), after.total);
    const partial = { ...X, ...(shortageForOrder(X, { productId: "donat", fulfilled: 1, by: "a", now: NOW }) as { patch: Record<string, unknown> }).patch } as Order;
    assert.equal(allUnfulfilled(partial), false);
    const p2 = cancelRefundPlan(partial)!;
    assert.equal(p2.amount + p2.itemRefunds, partial.total);
  });
});

describe("minQty dan boxMultiple cuma peringatan", () => {
  it("donat jadi 4 pcs gak pas kelipatan box 6", () => {
    const o = order("SNB-6-FFFF", { items: [item({ qty: 6 })], boxRestaurantIds: ["r1"] });
    const res = shortageForOrder(o, { productId: "donat", fulfilled: 4, by: "a", now: NOW });
    assert.ok("patch" in res);
    const after = { ...o, ...res.patch } as Order;
    const restaurants = [{ id: "r1", name: "Donat", feeRule: { amount: 5000, unit: "pcs" as const, boxMultiple: 6, minQty: 5 } }];
    assert.deepEqual(shortageWarnings(after, restaurants), ["Donat jadi 4 pcs, gak pas kelipatan box 6.", "Donat jadi 4 pcs, kurang dari minimal 5 pcs."]);
  });
});

describe("order lama tanpa fulfilledQty", () => {
  it("dianggap fulfilledQty = qty", () => {
    const old = order("SNB-7-GGGG");
    assert.equal(fulfilledQtyOf(old.items[0]), 3);
    assert.deepEqual(deliveredLines(old.items[0]).map((l) => l.qty), [3]);
    assert.equal(shortageSummary(old), null);
    assert.deepEqual(labelGroups(old)[0].items[0].qty, 3);
    assert.equal(fulfilledQtyOf(item({ stockOut: { action: "refund", amount: 1, status: "pending", at: NOW, by: "a" } })), 0);
  });
});

describe("tampilan setelah dibagi", () => {
  it("label, nota, ringkasan WA, dan notif pakai jumlah yang didapat", () => {
    const res = shortageForOrder(X, { productId: "donat", fulfilled: 1, substitute: { productId: "donat-coklat", qty: 1, resolution: "refund" }, replacement: { id: "donat-coklat", name: "Donat Coklat", price: 15000, restaurantId: "r1" }, by: "a", now: NOW });
    const after = { ...X, ...(res as { patch: Record<string, unknown> }).patch } as Order;
    assert.deepEqual(labelGroups(after)[0].items.map((l) => [l.name, l.qty, l.replacedFrom ?? null]), [["Donat Gula", 1, null], ["Donat Coklat", 1, "Donat Gula"]]);
    const nota = notaLines(after);
    assert.equal(nota.items.length, 2);
    assert.equal(nota.refundTotal, 30000);
    assert.ok(nota.refunds.some((r) => r.name === "kurang 2× Donat Gula" && r.amount === 30000));
    assert.match(shortageSummary(after)!, /Donat Gula: dapat 1 dari 3 \(ganti 1× Donat Coklat, refund 1× Rp25\.000, refund selisih Rp5\.000\)/);
    assert.deepEqual(shortageNotifyOrders([after, Y]), [{ orderId: X.id, lines: [{ name: "Donat Gula", fulfilled: 1, qty: 3, handling: "ganti 1× Donat Coklat, refund 1× Rp25.000, refund selisih Rp5.000" }] }]);
    const groups = aggregateShopping([after], "b1");
    assert.equal(groups[0].items[0].allocated, true);
    assert.equal(groups[0].items[0].orders[0].fulfilled, 1);
  });
});
