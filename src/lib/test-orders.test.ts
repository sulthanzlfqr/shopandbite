import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReviewOrder } from "./reviews";
import { countsTowardQuota, deleteConfirmOk, deleteConfirmWord, isTestOrder, orderDeletePlan, proofPrefix, realOrders, testMarkPlan, visibleOrders } from "./test-orders";
import type { Order } from "./types";

const NOW = "2026-12-08T10:00";
const voucher = { code: "HEMAT", title: "Hemat", type: "fixed", value: 5000, discount: 5000 } as unknown as NonNullable<Order["voucher"]>;
type O = Pick<Order, "id" | "status" | "voucher" | "customerId" | "batchId" | "proof"> & Partial<Order>;
const order = (over: Partial<O> = {}): O => ({ id: "SNB-1-ABCD", status: "awaiting-payment", customerId: "u1", batchId: "b1", voucher, proof: null, ...over });

describe("tandai order tes", () => {
  it("order aktif: kuota voucher dan kapasitas batch dikembalikan", () => {
    const plan = testMarkPlan(order(), true, NOW);
    assert.ok(!("error" in plan));
    assert.deepEqual(plan.patch, { isTest: true, testMarkedAt: NOW, "voucher.released": true });
    assert.deepEqual(plan.voucher, { kind: "release", code: "HEMAT", discount: 5000, uid: "u1" });
    assert.equal(plan.batchDelta, -1);
    assert.equal(plan.hideReview, true);
  });

  it("bisa dibatalkan: voucher dipakai lagi dan kapasitas batch terisi lagi", () => {
    const plan = testMarkPlan(order({ isTest: true, voucher: { ...voucher, released: true } }), false, NOW);
    assert.ok(!("error" in plan));
    assert.deepEqual(plan.patch, { isTest: false, testMarkedAt: null, "voucher.released": false });
    assert.equal(plan.voucher?.kind, "redeem");
    assert.equal(plan.batchDelta, 1);
    assert.equal(plan.hideReview, false);
  });

  it("order batal gak mengubah voucher atau kapasitas lagi", () => {
    const plan = testMarkPlan(order({ status: "cancelled", voucher: { ...voucher, released: true } }), true, NOW);
    assert.ok(!("error" in plan));
    assert.equal(plan.voucher, null);
    assert.equal(plan.batchDelta, 0);
  });

  it("tolak kalau statusnya sudah sama atau nilainya gak valid", () => {
    assert.ok("error" in testMarkPlan(order({ isTest: true }), true, NOW));
    assert.ok("error" in testMarkPlan(order(), false, NOW));
    assert.ok("error" in testMarkPlan(order(), "ya", NOW));
  });
});

describe("order tes dikecualikan", () => {
  it("dari statistik, kuota, dan kapasitas", () => {
    const list = [order({ id: "A" }), order({ id: "B", isTest: true }), order({ id: "C", status: "cancelled" })];
    assert.deepEqual(realOrders(list).map((o) => o.id), ["A", "C"]);
    assert.deepEqual(visibleOrders(list, true).map((o) => o.id), ["A", "C"]);
    assert.equal(visibleOrders(list, false).length, 3);
    assert.equal(countsTowardQuota(list[0]), true);
    assert.equal(countsTowardQuota(list[1]), false);
    assert.equal(countsTowardQuota(list[2]), false);
    assert.equal(isTestOrder(null), false);
  });

  it("dari ulasan terverifikasi", () => {
    assert.equal(canReviewOrder({ customerId: "u1", status: "completed", isTest: true }, "u1").ok, false);
    assert.equal(canReviewOrder({ customerId: "u1", status: "completed" }, "u1").ok, true);
  });
});

describe("hapus permanen", () => {
  it("konfirmasi pakai ID untuk satu order dan HAPUS untuk banyak", () => {
    assert.equal(deleteConfirmWord(["SNB-1-ABCD"]), "SNB-1-ABCD");
    assert.equal(deleteConfirmOk(["SNB-1-ABCD"], " SNB-1-ABCD "), true);
    assert.equal(deleteConfirmOk(["SNB-1-ABCD"], "HAPUS"), false);
    assert.equal(deleteConfirmOk(["A", "B"], "HAPUS"), true);
    assert.equal(deleteConfirmOk(["A", "B"], "hapus"), false);
    assert.equal(deleteConfirmOk([], "HAPUS"), false);
  });

  it("order aktif: voucher dikembalikan, kapasitas batch dikurangi, file bukti dan ulasan dibersihkan", () => {
    const plan = orderDeletePlan(
      order({ proof: { key: "proofs/SNB-1-ABCD/1.jpg", uploadedAt: NOW, contentType: "image/jpeg" }, extraCharges: [{ id: "c1", proof: { key: "legacy/c1.jpg" } } as unknown as NonNullable<Order["extraCharges"]>[number]] }),
      { status: "published", rating: 5 },
      { photoKey: "review-photos/u1/x.jpg", publicPhotoKey: "reviews/order_SNB-1-ABCD.jpg" },
    );
    assert.deepEqual(plan.voucher, { code: "HEMAT", uid: "u1", release: { discount: 5000 } });
    assert.equal(plan.batchDelta, -1);
    assert.equal(plan.reviewStatsDelta, -1);
    assert.deepEqual(plan.privatePrefixes, [proofPrefix("SNB-1-ABCD")]);
    assert.deepEqual(plan.privateKeys, ["legacy/c1.jpg", "review-photos/u1/x.jpg"]);
    assert.deepEqual(plan.publicKeys, ["reviews/order_SNB-1-ABCD.jpg"]);
  });

  it("order tes atau batal: voucher sudah dikembalikan, cuma catatan pemakaiannya yang dihapus", () => {
    const test = orderDeletePlan(order({ isTest: true, voucher: { ...voucher, released: true } }));
    assert.deepEqual(test.voucher, { code: "HEMAT", uid: "u1", release: null });
    assert.equal(test.batchDelta, 0);
    const cancelled = orderDeletePlan(order({ status: "cancelled", voucher: { ...voucher, released: true } }));
    assert.equal(cancelled.batchDelta, 0);
    assert.equal(cancelled.voucher?.release, null);
  });

  it("order tanpa voucher, batch, atau ulasan tetap aman", () => {
    const plan = orderDeletePlan(order({ voucher: undefined, batchId: undefined }), null, null);
    assert.equal(plan.voucher, null);
    assert.equal(plan.batchDelta, 0);
    assert.equal(plan.reviewStatsDelta, 0);
    assert.deepEqual(plan.privateKeys, []);
    assert.deepEqual(plan.publicKeys, []);
  });
});
