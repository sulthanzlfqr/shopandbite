import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminCompletePatch, autoCompleteDaysLeft, autoCompleteDue, canCompleteOrder, completionReminders, customerCompleteOrder, handoverPatch, parseAutoCompleteDays, planAutoComplete, validateAutoCompleteDays } from "./order-complete";
import { parsePaymentSettings } from "./payment-settings";
import { formatNotifyMessage, notifyTarget } from "./notify/messages";
import type { Order } from "./types";

const NOW = "2026-12-07T10:00";
const ms = (iso: string) => Date.parse(`${iso}:00+07:00`);

function order(over: Partial<Order> = {}): Order {
  return {
    id: "SNB-1207-ABCD",
    createdAt: "2026-12-01T10:00",
    customerId: "u1",
    customerName: "Budi",
    whatsapp: "6281234567890",
    delivery: "courier",
    batchId: "b1",
    restaurantIds: ["r1"],
    items: [{ productId: "p1", restaurantId: "r1", restaurantName: "Resto", name: "Roti", price: 20000, jastipFee: 10000, qty: 2 }],
    subtotal: 40000,
    jastipTotal: 20000,
    deliveryFee: 0,
    total: 60000,
    paymentMethod: { type: "qris" },
    status: "shipping",
    paymentStatus: "paid",
    ...over,
  };
}

describe("tombol pesanan selesai", () => {
  it("muncul waktu dikirim, atau siap diambil buat ambil sendiri", () => {
    assert.equal(canCompleteOrder(order()), true);
    assert.equal(canCompleteOrder(order({ status: "ready-to-ship" })), false);
    assert.equal(canCompleteOrder(order({ status: "ready-to-ship", delivery: "pickup" })), true);
    assert.equal(canCompleteOrder(order({ status: "shopping" })), false);
    for (const orderType of ["batch", "dadakan", "prioritas"] as const) assert.equal(canCompleteOrder(order({ orderType })), true);
  });

  it("customer pemilik bisa selesaikan dari status yang diizinkan", () => {
    const res = customerCompleteOrder(order(), "u1", NOW);
    assert.deepEqual(res, { patch: { status: "completed", completedBy: "customer", completedAt: NOW } });
    const pickup = customerCompleteOrder(order({ status: "ready-to-ship", delivery: "pickup" }), "u1", NOW);
    assert.ok("patch" in pickup);
  });

  it("menolak status yang belum boleh, bukan pemilik, dan jasa antri", () => {
    assert.deepEqual(customerCompleteOrder(order({ status: "processing" })!, "u1", NOW), { status: 409, error: "Pesanan bisa diselesaikan setelah dikirim." });
    assert.equal((customerCompleteOrder(order({ status: "ready-to-ship" }), "u1", NOW) as { status: number }).status, 409);
    assert.equal((customerCompleteOrder(order({ status: "completed" }), "u1", NOW) as { status: number }).status, 409);
    assert.equal((customerCompleteOrder(order({ status: "cancelled" }), "u1", NOW) as { status: number }).status, 409);
    assert.deepEqual(customerCompleteOrder(order(), "u2", NOW), { status: 404, error: "Pesanan gak ketemu." });
    assert.deepEqual(customerCompleteOrder(undefined, "u1", NOW), { status: 404, error: "Pesanan gak ketemu." });
    assert.equal((customerCompleteOrder(order({ orderType: "antri" }), "u1", NOW) as { status: number }).status, 409);
  });

  it("tetap boleh selesai walau ada tagihan atau refund pending, tapi admin diingatkan", () => {
    const o = order({
      extraCharges: [{ id: "xcabcdef12", reason: "Kurang", amount: 5000, status: "unpaid", createdAt: NOW, createdBy: "a" }],
      items: [{ productId: "p1", restaurantId: "r1", restaurantName: "Resto", name: "Roti", price: 20000, jastipFee: 10000, qty: 2, stockOut: { action: "refund", amount: 60000, status: "pending", at: NOW, by: "a" } }],
    });
    assert.ok("patch" in customerCompleteOrder(o, "u1", NOW));
    assert.deepEqual(completionReminders({ ...o, status: "completed" }), ["Masih ada tagihan tambahan yang belum lunas.", "Masih ada refund yang belum ditransfer."]);
    assert.deepEqual(completionReminders({ ...order(), status: "completed" }), []);
  });

  it("admin selesaikan manual dicatat sebagai admin", () => {
    assert.deepEqual(adminCompletePatch(order(), "completed", NOW), { completedBy: "admin", completedAt: NOW });
    assert.deepEqual(adminCompletePatch(order({ status: "completed" }), "completed", NOW), {});
    assert.deepEqual(adminCompletePatch(order(), "shipping", NOW), {});
  });

  it("waktu serah terima dicatat saat dikirim atau siap diambil", () => {
    assert.deepEqual(handoverPatch(order({ status: "ready-to-ship" }), "shipping", NOW), { handoverAt: NOW });
    assert.deepEqual(handoverPatch(order({ status: "shopping", delivery: "pickup" }), "ready-to-ship", NOW), { handoverAt: NOW });
    assert.deepEqual(handoverPatch(order({ status: "shopping" }), "ready-to-ship", NOW), {});
    assert.deepEqual(handoverPatch(order({ status: "ready-to-ship", delivery: "pickup", handoverAt: "2026-12-05T10:00" }), "shipping", NOW), {});
  });
});

describe("otomatis selesai", () => {
  it("default 3 hari dan bisa diatur 1–30", () => {
    assert.equal(parsePaymentSettings({}).autoCompleteDays, 3);
    assert.equal(parsePaymentSettings({ autoCompleteDays: 5 }).autoCompleteDays, 5);
    assert.equal(parseAutoCompleteDays(0), 3);
    assert.deepEqual(validateAutoCompleteDays(7), { autoCompleteDays: 7 });
    assert.ok("error" in validateAutoCompleteDays(31));
  });

  it("selesai otomatis setelah lewat batas sejak dikirim", () => {
    const o = order({ handoverAt: "2026-12-04T09:00" });
    assert.equal(autoCompleteDue(o, 3, ms(NOW)), true);
    assert.equal(autoCompleteDue(order({ handoverAt: "2026-12-05T09:00" }), 3, ms(NOW)), false);
    assert.equal(autoCompleteDue(order({ handoverAt: "2026-12-01T09:00", orderType: "antri" }), 3, ms(NOW)), false);
    assert.equal(autoCompleteDue(order({ status: "shopping", handoverAt: "2026-12-01T09:00" }), 3, ms(NOW)), false);
    assert.equal(autoCompleteDue(order(), 3, ms(NOW)), false);
    assert.equal(autoCompleteDue(order(), 3, ms(NOW), "2026-12-01T09:00"), true);
  });

  it("customer lihat sisa hari", () => {
    assert.equal(autoCompleteDaysLeft(order({ handoverAt: "2026-12-06T10:00" }), 3, ms(NOW)), 2);
    assert.equal(autoCompleteDaysLeft(order(), 3, ms(NOW)), 3);
    assert.equal(autoCompleteDaysLeft(order({ handoverAt: "2026-12-01T10:00" }), 3, ms(NOW)), 0);
  });

  it("rencana proses lazy cuma ambil order yang jatuh tempo", () => {
    const list = [
      { ...order({ handoverAt: "2026-12-01T10:00" }), id: "A" },
      { ...order({ handoverAt: "2026-12-07T09:00" }), id: "B" },
      { ...order({ status: "completed", handoverAt: "2026-12-01T10:00" }), id: "C" },
      { ...order(), id: "D", updatedAt: "2026-11-30T10:00" },
    ];
    assert.deepEqual(planAutoComplete(list, 3, ms(NOW)), ["A", "D"]);
  });
});

describe("notif pesanan selesai", () => {
  it("pesan dan penanda dedupe", () => {
    const event = { type: "complete" as const, orderId: "SNB-1207-ABCD", completedAt: NOW, customerName: "Budi" };
    assert.match(formatNotifyMessage(event, "https://x.test"), /✅ <b>Pesanan #SNB-1207-ABCD diselesaikan customer<\/b>/);
    assert.deepEqual(notifyTarget(event), { collection: "orders", id: "SNB-1207-ABCD", key: "complete", ref: NOW });
  });
});
