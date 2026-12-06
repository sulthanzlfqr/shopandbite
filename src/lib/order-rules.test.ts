import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminChatMessage, orderIdFromLocation } from "./format";
import { PRODUCTS } from "./menu-data";
import { parseCreateOrder, TERMS_REQUIRED_MESSAGE } from "./order-input";
import { cancelRefundPlan, canRequestCancel, decideCancel, effectiveTotals, markItemRefunded, markRefunded, REFUND_NEEDS_CHECK_MESSAGE, refundItem, replaceItem, requestCancel } from "./order-rules";
import { paymentMethodAllowed, parsePaymentSettings, validateBankAccounts } from "./payment-settings";
import { TERMS, TERMS_VERSION } from "./terms";
import type { Order, OrderStatus } from "./types";

const NOW = "2026-12-06T10:00";
const find = (restaurantId: string, name: string) => PRODUCTS.find((p) => p.restaurantId === restaurantId && p.name === name)!;

function order(patch: Partial<Order> = {}): Order {
  const keju = find("r-bolu-bakar-tunggal", "Bolu Bakar Keju");
  return {
    id: "SNB-14-ABCD",
    createdAt: NOW,
    customerId: "u1",
    customerName: "Nadia",
    whatsapp: "6281311223344",
    delivery: "courier",
    batchId: "b14",
    restaurantIds: [keju.restaurantId],
    items: [{ productId: keju.id, restaurantId: keju.restaurantId, restaurantName: "Bolu Bakar Tunggal", name: keju.name, price: keju.price, jastipFee: 20000, feeUnit: "box", qty: 2 }],
    subtotal: keju.price * 2,
    jastipTotal: 40000,
    deliveryFee: 0,
    total: keju.price * 2 + 40000,
    paymentMethod: { type: "bank", provider: "bca" },
    status: "processing",
    paymentStatus: "paid",
    ...patch,
  };
}

const validBody = {
  customerName: "Nadia",
  whatsapp: "081311223344",
  delivery: "pickup",
  batchId: "b14",
  paymentMethod: { type: "bank", provider: "bca" },
  items: [{ productId: "p1", qty: 1 }],
  termsAccepted: true,
  termsVersion: TERMS_VERSION,
};

describe("ketentuan jastip wajib", () => {
  it("nolak order tanpa centang ketentuan", () => {
    const { termsAccepted: _drop, ...rest } = validBody;
    void _drop;
    assert.deepEqual(parseCreateOrder(rest), { error: TERMS_REQUIRED_MESSAGE });
    assert.deepEqual(parseCreateOrder({ ...validBody, termsAccepted: false }), { error: TERMS_REQUIRED_MESSAGE });
  });

  it("nolak versi ketentuan yang beda", () => {
    assert.deepEqual(parseCreateOrder({ ...validBody, termsVersion: "lama" }), { error: TERMS_REQUIRED_MESSAGE });
  });

  it("nerima order yang setuju ketentuan dan nyimpen versinya", () => {
    const res = parseCreateOrder(validBody);
    assert.ok(!("error" in res));
    assert.equal(res.termsVersion, TERMS_VERSION);
  });

  it("ketentuan punya 11 poin", () => {
    assert.equal(TERMS.length, 11);
    assert.equal(TERMS[1].title, "Ongkir gak termasuk.");
  });
});

describe("metode pembayaran", () => {
  it("e-wallet ditolak", () => {
    assert.ok("error" in parseCreateOrder({ ...validBody, paymentMethod: { type: "ewallet", provider: "gopay" } }));
  });

  it("QRIS cuma boleh kalau admin udah upload gambar", () => {
    const empty = parsePaymentSettings({});
    assert.equal(paymentMethodAllowed({ type: "qris" }, empty), false);
    assert.equal(paymentMethodAllowed({ type: "qris" }, parsePaymentSettings({ qrisImageUrl: "https://cdn/x.png" })), true);
  });

  it("rekening default SeaBank, BCA, BNI dan bank lain ditolak", () => {
    const s = parsePaymentSettings({});
    assert.deepEqual(s.bankAccounts.map((b) => `${b.name} ${b.accountNumber}`), ["SeaBank 901643878319", "BCA 2802465841", "BNI 1487363213"]);
    assert.equal(paymentMethodAllowed({ type: "bank", provider: "bni" }, s), true);
    assert.equal(paymentMethodAllowed({ type: "bank", provider: "mandiri" }, s), false);
  });

  it("validasi daftar rekening dari admin", () => {
    assert.ok("error" in validateBankAccounts([{ name: "BCA", accountNumber: "12ab", accountName: "Putri" }]));
    const ok = validateBankAccounts([{ name: "Bank Jago", accountNumber: "1234 5678 90", accountName: "Putri Julietha" }]);
    assert.ok(!("error" in ok));
    assert.deepEqual(ok, [{ code: "bank-jago", name: "Bank Jago", accountNumber: "1234567890", accountName: "Putri Julietha" }]);
  });
});

describe("pembatalan pesanan", () => {
  it("bisa diajukan sebelum shopping", () => {
    for (const status of ["pending-confirmation", "awaiting-payment", "processing"] as OrderStatus[]) {
      const res = requestCancel(order({ status }), "Salah pilih menu", NOW);
      assert.ok(!("error" in res), status);
      assert.deepEqual(res.patch.cancelRequest, { reason: "Salah pilih menu", requestedAt: NOW, status: "pending" });
      assert.equal(res.patch.status, undefined);
    }
  });

  it("ditolak saat shopping atau setelahnya", () => {
    for (const status of ["shopping", "ready-to-ship", "shipping", "completed", "cancelled"] as OrderStatus[]) {
      const o = order({ status });
      assert.equal(canRequestCancel(o), false, status);
      const res = requestCancel(o, "Mau batal aja", NOW);
      assert.ok("error" in res, status);
      assert.equal(res.status, 409);
    }
  });

  it("gak bisa ajuin dua kali selama masih pending", () => {
    const o = order({ cancelRequest: { reason: "x", requestedAt: NOW, status: "pending" } });
    assert.ok("error" in requestCancel(o, "Mau batal aja", NOW));
  });

  it("approve pesanan lunas bikin status cancelled dan refund pending sebesar total", () => {
    const o = order({ cancelRequest: { reason: "Salah menu", requestedAt: NOW, status: "pending" } });
    const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.equal(res.cancelled, true);
    assert.equal(res.patch.status, "cancelled");
    assert.deepEqual(res.patch.refund, { status: "pending", amount: o.total });
    assert.deepEqual(res.patch.cancelRequest, { reason: "Salah menu", requestedAt: NOW, status: "approved", decidedBy: "admin@x", decidedAt: NOW });
  });

  it("approve pesanan yang belum dibayar gak bikin refund", () => {
    const o = order({ paymentStatus: "unpaid", status: "pending-confirmation", cancelRequest: { reason: "Salah menu", requestedAt: NOW, status: "pending" } });
    const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.equal(res.patch.refund, null);
  });

  it("tolak butuh catatan dan status order gak berubah", () => {
    const o = order({ cancelRequest: { reason: "Salah menu", requestedAt: NOW, status: "pending" } });
    assert.ok("error" in decideCancel(o, { approve: false, note: "", by: "a", now: NOW }));
    const res = decideCancel(o, { approve: false, note: "Udah dibelanjain", by: "a", now: NOW });
    assert.ok(!("error" in res));
    assert.equal(res.patch.status, undefined);
    assert.equal((res.patch.cancelRequest as { status: string }).status, "rejected");
  });

  it("approve ditolak kalau pesanan udah masuk shopping", () => {
    const o = order({ status: "shopping", cancelRequest: { reason: "x", requestedAt: NOW, status: "pending" } });
    assert.ok("error" in decideCancel(o, { approve: true, by: "a", now: NOW }));
  });

  it("refund ditandai sudah direfund dengan catatan dan tanggal", () => {
    const o = order({ status: "cancelled", refund: { status: "pending", amount: 100000 } });
    const res = markRefunded(o, { note: "Transfer BCA", refundedAt: "2026-12-07", by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.deepEqual(res.patch.refund, { status: "refunded", amount: 100000, refundedAt: "2026-12-07", refundedBy: "admin@x", note: "Transfer BCA" });
    assert.equal(res.patch.paymentStatus, "refunded");
    assert.ok("error" in markRefunded(o, { refundedAt: "7 Des", by: "a", now: NOW }));
  });
});

describe("stok habis saat belanja", () => {
  const keju = find("r-bolu-bakar-tunggal", "Bolu Bakar Keju");
  const samePrice = PRODUCTS.find((p) => p.restaurantId === keju.restaurantId && p.price === keju.price && p.id !== keju.id)!;
  const otherPrice = PRODUCTS.find((p) => p.restaurantId === keju.restaurantId && p.price !== keju.price)!;
  const otherResto = PRODUCTS.find((p) => p.restaurantId !== keju.restaurantId && p.price === keju.price);

  it("ganti varian lebih murah wajib pilih refund atau kesepakatan", () => {
    const cheaper = PRODUCTS.find((p) => p.restaurantId === keju.restaurantId && p.price < keju.price);
    if (!cheaper) return;
    const res = replaceItem(order({ status: "shopping" }), { productId: keju.id, replacement: cheaper, by: "a", now: NOW });
    assert.ok("error" in res);
    assert.ok(otherPrice);
  });

  it("ganti varian dari resto lain ditolak", () => {
    if (!otherResto) return;
    assert.ok("error" in replaceItem(order({ status: "shopping" }), { productId: keju.id, replacement: otherResto, by: "a", now: NOW }));
  });

  it("ganti varian harga sama diterima dan nyatet asal item", () => {
    const res = replaceItem(order({ status: "shopping" }), { productId: keju.id, replacement: samePrice, by: "a", now: NOW });
    assert.ok(!("error" in res));
    const [item] = res.patch.items as Order["items"];
    assert.equal(item.productId, samePrice.id);
    assert.equal(item.price, keju.price);
    assert.deepEqual(item.stockOut, { action: "replace", from: { productId: keju.id, name: keju.name, price: keju.price }, at: NOW, by: "a" });
  });

  it("refund item = harga + fee item itu, lalu bisa ditandai sudah direfund", () => {
    const o = order({ status: "shopping" });
    const res = refundItem(o, { productId: keju.id, by: "a", now: NOW });
    assert.ok(!("error" in res));
    const items = res.patch.items as Order["items"];
    assert.deepEqual(items[0].stockOut, { action: "refund", amount: (keju.price + 20000) * 2, status: "pending", at: NOW, by: "a" });
    const after = { ...o, items };
    assert.deepEqual(effectiveTotals(after), { subtotal: 0, jastip: 0 });
    const done = markItemRefunded(after, { productId: keju.id, refundedAt: "2026-12-08", note: "BCA", now: NOW });
    assert.ok(!("error" in done));
    assert.equal(((done.patch.items as Order["items"])[0].stockOut as { status: string }).status, "refunded");
  });
});

describe("tombol chat admin", () => {
  it("pesan otomatis nyebut nomor pesanan di halaman detail", () => {
    assert.equal(orderIdFromLocation("/account/orders/SNB-14-ABCD", null), "SNB-14-ABCD");
    assert.equal(orderIdFromLocation("/payment", new URLSearchParams("order=SNB-14-ABCD")), "SNB-14-ABCD");
    assert.equal(orderIdFromLocation("/restaurants", null), null);
    assert.equal(adminChatMessage("SNB-14-ABCD"), "Halo admin Shop and Bite, aku mau tanya soal pesanan #SNB-14-ABCD");
    assert.equal(adminChatMessage(null), "Halo admin Shop and Bite, aku mau tanya dong");
  });
});

describe("refund pembatalan", () => {
  const pending = { reason: "Salah menu", requestedAt: NOW, status: "pending" as const };
  const twoItems = (stockOutAmount: number, status: "pending" | "refunded" = "pending") => {
    const base = order();
    const first = base.items[0];
    const second = { ...first, productId: "p-kedua", name: "Menu kedua", price: 30000, jastipFee: 10000, qty: 1, stockOut: { action: "refund" as const, amount: stockOutAmount, status, at: NOW, by: "a" } };
    return order({ items: [first, second], total: base.total + 40000, cancelRequest: pending });
  };

  it("refund = total dikurangi refund item yang udah dicatat", () => {
    const o = twoItems(40000);
    const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.deepEqual(res.patch.refund, { status: "pending", amount: o.total - 40000 });
    assert.deepEqual(cancelRefundPlan(o), { total: o.total, itemRefunds: 40000, extraPaid: 0, amount: o.total - 40000, needsCheck: false });
  });

  it("refund item yang udah ditransfer tetap dikurangi biar gak dobel", () => {
    const o = twoItems(40000, "refunded");
    const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.equal((res.patch.refund as { amount: number }).amount, o.total - 40000);
  });

  it("refund gak pernah negatif", () => {
    const o = twoItems(10_000_000);
    const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
    assert.ok(!("error" in res));
    assert.equal(res.patch.refund, null);
    assert.equal(cancelRefundPlan(o), null);
  });

  for (const paymentStatus of ["proof-submitted", "verification"] as const) {
    it(`bukti ${paymentStatus} bikin refund pending dengan needsCheck`, () => {
      const o = order({ paymentStatus, status: "awaiting-payment", cancelRequest: pending });
      const res = decideCancel(o, { approve: true, by: "admin@x", now: NOW });
      assert.ok(!("error" in res));
      assert.deepEqual(res.patch.refund, { status: "pending", amount: o.total, needsCheck: true });
    });
  }

  it("pesan peringatan needsCheck sesuai", () => {
    assert.equal(REFUND_NEEDS_CHECK_MESSAGE, "Bukti bayar belum diverifikasi. Cek dulu uangnya udah masuk atau belum sebelum refund.");
  });

  it("belum bayar atau bukti ditolak gak bikin refund", () => {
    for (const paymentStatus of ["unpaid", "rejected"] as const) {
      assert.equal(cancelRefundPlan(order({ paymentStatus })), null);
    }
  });
});
