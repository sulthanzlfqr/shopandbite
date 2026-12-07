import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adminStatusChangeError,
  antriActions,
  antriPaymentPatch,
  antriStage,
  canonicalAntriStatus,
  orderStatusLabel,
  paymentNotice,
  proofCardMode,
  statusFilterOptions,
  statusKey,
} from "./order-status";
import type { Order, OrderQueue } from "./types";

const queue = (status: OrderQueue["status"] = "scheduled"): OrderQueue => ({
  placeId: "qp",
  placeName: "Tji Laki 9",
  queueName: "Rina",
  whatsapp: "6281234567890",
  date: "2026-12-09",
  arrivalTime: "10:00",
  people: 2,
  status,
  weekend: false,
  preOrder: [],
  preOrderTotal: 0,
  termsVersion: "v",
});

type O = Pick<Order, "status" | "paymentStatus"> & Partial<Order>;
const proof = { key: "proofs/x/1.jpg", uploadedAt: "2026-12-07T10:00", contentType: "image/jpeg" };
const antri = (over: Partial<O> = {}): O => ({ orderType: "antri", status: "pending-confirmation", paymentStatus: "unpaid", confirmation: { status: "accepted", decidedAt: "2026-12-07T09:00" }, queue: queue(), proof: null, ...over });

describe("status jasa antri cuma dari alur antri", () => {
  it("kasus SNB-21209-K88U: tersimpan 'shopping' + lunas tetap tampil Terjadwal", () => {
    const order = antri({ status: "shopping", paymentStatus: "paid", proof });
    assert.equal(antriStage(order), "scheduled");
    assert.equal(orderStatusLabel(order), "Terjadwal");
    assert.notEqual(orderStatusLabel(order), "Sedang dibelanjakan");
    assert.equal(canonicalAntriStatus(order), "processing");
  });

  it("urutan tahap: konfirmasi → bayar → verifikasi → terjadwal → antri → dipanggil → selesai", () => {
    assert.equal(orderStatusLabel(antri({ confirmation: { status: "pending", expiresAt: "2099-01-01T00:00" } }), "2026-12-07T10:00"), "Menunggu konfirmasi");
    assert.equal(orderStatusLabel(antri()), "Menunggu pembayaran");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "proof-submitted", proof })), "Menunggu verifikasi");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "paid", status: "processing" })), "Terjadwal");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "paid", status: "processing", queue: queue("queueing") })), "Lagi diantriin");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "paid", status: "processing", queue: queue("called") })), "Giliran dipanggil");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "paid", status: "completed", queue: queue("done") })), "Selesai");
    assert.equal(orderStatusLabel(antri({ paymentStatus: "paid", status: "completed", queue: queue("forfeited") })), "Hangus");
  });

  it("dibatalkan, ditolak, dan kedaluwarsa", () => {
    assert.equal(orderStatusLabel(antri({ status: "cancelled" })), "Dibatalkan");
    assert.equal(orderStatusLabel(antri({ status: "cancelled", confirmation: { status: "rejected", expired: true } })), "Kedaluwarsa");
    assert.equal(orderStatusLabel(antri({ confirmation: { status: "pending", expiresAt: "2026-12-07T08:00" } }), "2026-12-07T10:00"), "Kedaluwarsa");
  });

  it("order jastip tetap pakai label jastip, termasuk dadakan yang udah diterima", () => {
    assert.equal(orderStatusLabel({ orderType: "batch", status: "shopping", paymentStatus: "paid" }), "Sedang dibelanjakan");
    assert.equal(orderStatusLabel({ orderType: "dadakan", status: "pending-confirmation", paymentStatus: "unpaid", confirmation: { status: "accepted" } }), "Menunggu pembayaran");
    assert.equal(statusKey({ orderType: "prioritas", status: "processing", paymentStatus: "paid" }), "processing");
  });

  it("filter admin punya grup jastip dan jasa antri", () => {
    const options = statusFilterOptions();
    assert.ok(options.some((o) => o.value === "antri:scheduled" && o.label === "Terjadwal"));
    assert.ok(options.some((o) => o.value === "shopping" && o.group === "Jastip"));
    assert.ok(!options.some((o) => o.group === "Jasa antri" && /dibelanjakan|dikirim/i.test(o.label)));
  });
});

describe("transisi admin untuk jasa antri", () => {
  it("status jastip ditolak buat order antri", () => {
    const order = antri({ status: "processing", paymentStatus: "paid" });
    for (const next of ["shopping", "ready-to-ship", "shipping", "completed", "processing"] as const) {
      if (next === order.status) continue;
      assert.ok(adminStatusChangeError(order, next), `harus ditolak: ${next}`);
    }
    assert.equal(adminStatusChangeError({ orderType: "batch", status: "processing", paymentStatus: "paid" }, "shopping"), null);
  });

  it("batal cuma boleh sebelum mulai antri", () => {
    assert.equal(adminStatusChangeError(antri({ paymentStatus: "paid", status: "processing" }), "cancelled"), null);
    assert.ok(adminStatusChangeError(antri({ paymentStatus: "paid", status: "processing", queue: queue("queueing") }), "cancelled"));
  });

  it("aksi yang tersedia per tahap", () => {
    assert.deepEqual(antriActions(antri({ paymentStatus: "paid", status: "processing" })), ["queueing", "forfeited", "cancel"]);
    assert.deepEqual(antriActions(antri({ paymentStatus: "paid", status: "completed", queue: queue("done") })), []);
  });

  it("tandai lunas manual memindahkan status antri ke diproses", () => {
    assert.deepEqual(antriPaymentPatch(antri(), "paid"), { status: "processing" });
    assert.deepEqual(antriPaymentPatch({ orderType: "batch", status: "pending-confirmation", paymentStatus: "unpaid" }, "paid"), {});
  });
});

describe("banner bayar dan kartu bukti sesuai status", () => {
  const accepted = ["Jasa antri diterima", "Sekarang kamu udah bisa bayar."] as const;
  for (const type of ["antri", "dadakan", "prioritas"] as const) {
    it(`${type}: banner 'udah bisa bayar' hilang setelah bukti masuk dan setelah lunas`, () => {
      const base = { orderType: type, status: "pending-confirmation" as const, confirmation: { status: "accepted" as const }, queue: type === "antri" ? queue() : null };
      assert.equal(paymentNotice({ ...base, paymentStatus: "unpaid", proof: null }, ...accepted)?.kind, "pay");
      assert.equal(paymentNotice({ ...base, paymentStatus: "proof-submitted", proof }, ...accepted)?.kind, "verifying");
      const paid = paymentNotice({ ...base, status: "processing", paymentStatus: "paid", proof }, ...accepted);
      assert.equal(paid?.kind, "paid");
      assert.doesNotMatch(paid!.body, /udah bisa bayar/);
      assert.equal(paymentNotice({ ...base, confirmation: { status: "pending" }, paymentStatus: "unpaid" }, ...accepted), null);
    });
  }

  it("kartu bukti: upload → ringkas menunggu verifikasi → terverifikasi", () => {
    assert.equal(proofCardMode(antri(), true, false), "upload");
    assert.equal(proofCardMode(antri({ paymentStatus: "proof-submitted", proof }), false, false), "submitted");
    assert.equal(proofCardMode(antri({ paymentStatus: "paid", proof, status: "processing" }), false, false), "verified");
    assert.equal(proofCardMode(antri({ paymentStatus: "rejected", proof }), true, false), "upload");
    assert.equal(proofCardMode(antri({ paymentStatus: "proof-submitted", proof }), true, true), "upload");
  });
});

describe("order antri gak masuk mode belanja dan print label", () => {
  it("planStart, planFinish, dan printableOrders melewati order antri", async () => {
    const { planStart, planFinish } = await import("./shopping");
    const { printableOrders } = await import("./print");
    const orders = [
      { id: "SNB-1-AAAA", batchId: "b1", orderType: "batch" as const, status: "processing" as const, paymentStatus: "paid" as const, createdAt: "2026-12-07T10:00" },
      { id: "SNB-2-BBBB", batchId: "b1", orderType: "antri" as const, status: "processing" as const, paymentStatus: "paid" as const, createdAt: "2026-12-07T10:00" },
      { id: "SNB-3-CCCC", batchId: "b1", orderType: "antri" as const, status: "shopping" as const, paymentStatus: "paid" as const, createdAt: "2026-12-07T10:00" },
    ];
    assert.deepEqual(planStart(orders, "b1").start.map((o) => o.id), ["SNB-1-AAAA"]);
    assert.deepEqual(planFinish(orders, "b1").finish, []);
    assert.deepEqual(printableOrders(orders, { orderId: "SNB-2-BBBB", filter: "all" }), []);
    assert.deepEqual(printableOrders(orders, { batchId: "b1", filter: "all" }).map((o) => o.id), ["SNB-1-AAAA"]);
  });
});

describe("migrasi status antri", () => {
  it("memperbaiki status jastip yang nyasar ke order antri", async () => {
    const { planAntriStatusFix } = await import("./migrations/antri-status");
    assert.deepEqual(planAntriStatusFix(antri({ status: "shopping", paymentStatus: "paid" })), { action: "update", from: "shopping", to: "processing", label: "Terjadwal" });
    assert.deepEqual(planAntriStatusFix(antri({ status: "shipping", paymentStatus: "paid", queue: queue("done") })), { action: "update", from: "shipping", to: "completed", label: "Selesai" });
    assert.deepEqual(planAntriStatusFix(antri({ status: "ready-to-ship", paymentStatus: "unpaid" })), { action: "update", from: "ready-to-ship", to: "pending-confirmation", label: "Menunggu pembayaran" });
    assert.equal(planAntriStatusFix(antri({ status: "processing", paymentStatus: "paid" })), null);
    assert.equal(planAntriStatusFix({ orderType: "batch", status: "shopping", paymentStatus: "paid" }), null);
    assert.equal(planAntriStatusFix(antri({ status: "completed", paymentStatus: "paid" }))?.action, "review");
  });
});
