import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orderProgress, PAYMENT_NOTE, type ProgressOrder } from "./order-progress";
import type { OrderQueue, OrderType } from "./types";

const NOW = "2026-12-08T10:00";
const proof = { key: "proofs/x/1.jpg", uploadedAt: "2026-12-08T09:00", contentType: "image/jpeg" };
const accepted = { status: "accepted" as const, decidedAt: "2026-12-08T08:00" };

const queue = (status: OrderQueue["status"] = "scheduled", over: Partial<OrderQueue> = {}): OrderQueue => ({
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
  ...over,
});

function make(type: OrderType, over: Partial<ProgressOrder> = {}): ProgressOrder {
  const base: ProgressOrder = { orderType: type, status: "awaiting-payment", paymentStatus: "unpaid", proof: null, delivery: "courier" };
  if (type === "dadakan" || type === "prioritas") Object.assign(base, { status: "pending-confirmation", confirmation: accepted, scheduledDate: "2026-12-09" });
  if (type === "prioritas") Object.assign(base, { deliverBy: "2026-12-09T15:00" });
  if (type === "antri") Object.assign(base, { status: "pending-confirmation", confirmation: accepted, queue: queue() });
  return { ...base, ...over };
}

const TYPES: OrderType[] = ["batch", "dadakan", "prioritas", "antri"];

function currents(p: ReturnType<typeof orderProgress>) {
  return p.steps.filter((s) => s.state === "current");
}

describe("orderProgress: satu langkah aktif untuk semua jenis order", () => {
  for (const type of TYPES) {
    it(`${type}: belum bayar → cuma satu langkah aktif, yaitu Menunggu pembayaran`, () => {
      const p = orderProgress(make(type), { nowIso: NOW });
      assert.equal(currents(p).length, 1);
      assert.equal(p.current, "payment");
      assert.equal(currents(p)[0].title, "Menunggu pembayaran");
      assert.equal(currents(p)[0].note, PAYMENT_NOTE["awaiting-proof"]);
      assert.equal(currents(p)[0].action, "proof");
      assert.equal(p.badge.label, "Menunggu pembayaran");
    });

    it(`${type}: bukti terkirim tetap di langkah Menunggu pembayaran, verifikasi belum aktif`, () => {
      const p = orderProgress(make(type, { paymentStatus: "proof-submitted", proof, proofUploaded: true }), { nowIso: NOW });
      assert.equal(currents(p).length, 1);
      assert.equal(p.current, "payment");
      assert.equal(currents(p)[0].note, "Bukti bayar terkirim, lagi dicek admin.");
      assert.equal(currents(p)[0].action, undefined);
      assert.equal(p.steps.find((s) => s.key === "verified")?.state, "todo");
      assert.equal(p.badge.label, "Menunggu pembayaran");
      assert.ok(!p.steps.some((s) => /verifikasi/i.test(s.title) && s.state !== "todo"));
    });

    it(`${type}: bukti ditolak menampilkan alasan dan minta kirim ulang`, () => {
      const p = orderProgress(make(type, { paymentStatus: "rejected", proofRejection: { reason: "nominal kurang", at: NOW } as ProgressOrder["proofRejection"] }), { nowIso: NOW });
      assert.equal(p.current, "payment");
      assert.equal(currents(p)[0].note, "Bukti bayar ditolak: nominal kurang. Kirim ulang ya.");
      assert.equal(currents(p)[0].action, "proof");
    });

    it(`${type}: Pembayaran diverifikasi baru selesai setelah paid`, () => {
      const unpaid = orderProgress(make(type, { paymentStatus: "verification", proof }), { nowIso: NOW });
      assert.notEqual(unpaid.steps.find((s) => s.key === "verified")?.state, "done");
      const paid = orderProgress(make(type, { status: "processing", paymentStatus: "paid", proof }), { nowIso: NOW });
      assert.equal(paid.steps.find((s) => s.key === "payment")?.state, "done");
      assert.equal(paid.steps.find((s) => s.key === "verified")?.state, "done");
      assert.equal(currents(paid).length, 1);
      assert.notEqual(paid.current, "payment");
      assert.notEqual(paid.current, "verified");
    });
  }

  it("batch: alur belanja sampai selesai", () => {
    const shopping = orderProgress(make("batch", { status: "shopping", paymentStatus: "paid" }), { shoppingDate: "2026-12-10" });
    assert.equal(shopping.current, "shopping");
    assert.equal(shopping.badge.label, "Sedang dibelanjakan");
    assert.equal(currents(shopping).length, 1);
    const shipping = orderProgress(make("batch", { status: "shipping", paymentStatus: "paid" }));
    assert.equal(shipping.current, "ready");
    assert.equal(shipping.badge.label, "Dalam pengiriman");
    const pickup = orderProgress(make("batch", { status: "ready-to-ship", paymentStatus: "paid", delivery: "pickup" }));
    assert.equal(pickup.badge.label, "Siap diambil");
    const done = orderProgress(make("batch", { status: "completed", paymentStatus: "paid" }));
    assert.equal(done.current, null);
    assert.equal(currents(done).length, 0);
    assert.ok(done.steps.every((s) => s.state === "done"));
    assert.equal(done.badge.label, "Selesai");
  });

  it("batch tidak punya langkah konfirmasi admin", () => {
    const p = orderProgress(make("batch"));
    assert.ok(!p.steps.some((s) => s.key === "confirm"));
  });

  for (const type of ["dadakan", "prioritas", "antri"] as OrderType[]) {
    it(`${type}: sebelum dikonfirmasi, langkah aktif Konfirmasi admin`, () => {
      const p = orderProgress(make(type, { confirmation: { status: "pending", expiresAt: "2026-12-08T12:00" } as ProgressOrder["confirmation"] }), { nowIso: NOW });
      assert.equal(p.current, "confirm");
      assert.equal(currents(p).length, 1);
      assert.equal(p.badge.label, "Menunggu konfirmasi");
      assert.equal(p.steps.find((s) => s.key === "payment")?.state, "todo");
    });

    it(`${type}: ditolak admin berhenti di Pesanan dibuat lalu langkah akhir Ditolak`, () => {
      const p = orderProgress(make(type, { status: "cancelled", confirmation: { status: "rejected", note: "Resto tutup", decidedAt: NOW } as ProgressOrder["confirmation"] }), { nowIso: NOW });
      assert.equal(p.end?.kind, "rejected");
      assert.equal(p.end?.title, "Ditolak");
      assert.equal(p.end?.reason, "Alasan: Resto tutup");
      assert.deepEqual(p.steps.map((s) => s.key), ["created"]);
      assert.equal(currents(p).length, 0);
      assert.equal(p.badge.label, "Ditolak");
    });

    it(`${type}: kedaluwarsa berhenti di Pesanan dibuat lalu langkah akhir Kedaluwarsa`, () => {
      const p = orderProgress(make(type, { confirmation: { status: "pending", expiresAt: "2026-12-08T09:00" } as ProgressOrder["confirmation"] }), { nowIso: NOW });
      assert.equal(p.end?.kind, "expired");
      assert.equal(p.end?.title, "Kedaluwarsa");
      assert.deepEqual(p.steps.map((s) => s.key), ["created"]);
      assert.equal(p.badge.label, "Kedaluwarsa");
    });
  }

  for (const type of TYPES) {
    it(`${type}: dibatalkan sebelum bayar menyembunyikan langkah setelahnya`, () => {
      const p = orderProgress(make(type, { status: "cancelled" }), { nowIso: NOW });
      assert.equal(p.end?.kind, "cancelled");
      assert.equal(p.end?.title, "Dibatalkan");
      assert.ok(!p.steps.some((s) => s.key === "payment"));
      assert.ok(p.steps.every((s) => s.state === "done"));
      assert.equal(currents(p).length, 0);
      assert.equal(p.badge.label, "Dibatalkan");
    });

    it(`${type}: dibatalkan setelah lunas berhenti di Pembayaran diverifikasi dengan info refund`, () => {
      const p = orderProgress(
        make(type, {
          status: "cancelled",
          paymentStatus: "paid",
          cancelRequest: { status: "approved", reason: "Salah pesan", requestedAt: NOW, decidedAt: NOW } as ProgressOrder["cancelRequest"],
          refund: { status: "pending", amount: 50000 } as ProgressOrder["refund"],
        }),
        { nowIso: NOW },
      );
      assert.equal(p.end?.kind, "cancelled");
      assert.equal(p.steps.at(-1)?.key, "verified");
      assert.equal(p.end?.reason, "Alasan: Salah pesan");
      assert.equal(p.end?.refund, "Refund Rp50.000 lagi diproses admin.");
    });
  }

  it("antri: alur antri sampai giliran dipanggil dan selesai", () => {
    const paid = { paymentStatus: "paid" as const, status: "processing" as const };
    assert.equal(orderProgress(make("antri", paid)).current, "scheduled");
    assert.equal(orderProgress(make("antri", { ...paid, queue: queue("queueing") })).badge.label, "Lagi diantriin");
    const called = orderProgress(make("antri", { ...paid, queue: queue("called") }));
    assert.equal(called.current, "called");
    assert.equal(called.badge.label, "Giliran dipanggil");
    assert.equal(currents(called).length, 1);
    const done = orderProgress(make("antri", { ...paid, status: "completed", queue: queue("done") }));
    assert.equal(done.current, null);
    assert.equal(done.badge.label, "Selesai");
  });

  it("antri: hangus berhenti di Giliran dipanggil lalu langkah akhir Hangus", () => {
    const p = orderProgress(make("antri", { paymentStatus: "paid", status: "completed", queue: queue("forfeited", { forfeitedAt: NOW }) }), { nowIso: NOW });
    assert.equal(p.end?.kind, "forfeited");
    assert.equal(p.end?.title, "Hangus");
    assert.equal(p.steps.at(-1)?.key, "called");
    assert.ok(!p.steps.some((s) => s.key === "done"));
    assert.equal(p.badge.label, "Hangus");
    assert.equal(p.badge.tone, "error");
  });

  it("status badge dan timeline memakai sumber yang sama", () => {
    for (const type of TYPES) {
      const p = orderProgress(make(type, { paymentStatus: "proof-submitted", proof, proofUploaded: true }), { nowIso: NOW });
      assert.equal(p.badge.label, p.steps.find((s) => s.state === "current")?.title);
    }
  });
});
