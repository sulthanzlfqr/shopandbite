import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { needsActionCount } from "./admin-alerts";
import { orderOptionLabel } from "./availability";
import { canAddToCart, checkoutPlan, orderBatchError, orderDadakanError, productOrderOption } from "./batch-availability";
import {
  DADAKAN_CLOSED_MESSAGE,
  DADAKAN_EXPIRED_MESSAGE,
  DADAKAN_PENDING_MESSAGE,
  DEFAULT_DADAKAN_SETTINGS,
  confirmationExpiresAt,
  dadakanDateRange,
  dadakanDays,
  dadakanOrderId,
  dadakanPaymentBlock,
  dadakanStage,
  decideDadakanUpdate,
  expireDadakanUpdate,
  orderTypeOf,
  parseDadakanSettings,
  requestedDateError,
  shoppingKeyOf,
  validateDadakanSettings,
} from "./dadakan";
import { formatNotifyMessage } from "./notify/messages";
import { parseCreateOrder } from "./order-input";
import { parsePaymentSettings } from "./payment-settings";
import { printableOrders } from "./print";
import { adminProofBlock } from "./proof/admin-upload";
import { proofStageOpen } from "./proof/rules";
import { activeUnpaidCount } from "./rate/rules";
import { planReorder } from "./reorder";
import { planStart } from "./shopping";
import { TERMS, TERMS_VERSION } from "./terms";
import type { VoucherWrites } from "./voucher-redeem";
import type { Batch, Order, Product, Restaurant } from "./types";

const NOW_ISO = "2026-12-10T12:00";
const at = (iso: string) => new Date(`${iso}:00+07:00`);
const settings = DEFAULT_DADAKAN_SETTINGS;

const batch: Batch = { id: "b1", number: 1, name: "Weekend Hunt", shoppingDate: "2026-12-19", deadline: "2026-12-18T19:45", status: "open", capacity: 50, orderCount: 3, restaurantIds: ["r-macan"] };
const macan = { id: "r-macan", name: "Roti Macan", isAvailable: true } as Restaurant;
const merak = { id: "r-merak", name: "Toko Roti Merak", isAvailable: true } as Restaurant;
const closedResto = { id: "r-tutup", name: "Resto Tutup", isAvailable: false } as Restaurant;
const product = (patch: Partial<Product> = {}) => ({ id: "p1", name: "Salt Bread", restaurantId: "r-macan", isAvailable: true, stock: "in-stock", price: 20000, jastipFee: 10000, ...patch }) as Product;

function order(patch: Partial<Order> = {}): Order {
  return {
    id: "SNB-01215-ABCD",
    createdAt: "2026-12-10T10:00",
    customerId: "u1",
    customerName: "Nadia",
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "",
    orderType: "dadakan",
    requestedDate: "2026-12-15",
    confirmation: { status: "pending", expiresAt: "2026-12-10T13:00" },
    restaurantIds: ["r-macan"],
    items: [{ productId: "p1", restaurantId: "r-macan", restaurantName: "Roti Macan", name: "Salt Bread", price: 20000, jastipFee: 10000, qty: 2 }],
    subtotal: 40000,
    jastipTotal: 20000,
    deliveryFee: 0,
    total: 60000,
    paymentMethod: { type: "bank", provider: "bca" },
    status: "pending-confirmation",
    paymentStatus: "unpaid",
    ...patch,
  };
}

function recorder() {
  const calls: { kind: "redeem" | "release"; code: string; orderId: string; discount: number }[] = [];
  const writes: VoucherWrites = {
    redeem: (code, _uid, orderId, discount) => calls.push({ kind: "redeem", code, orderId, discount }),
    release: (code, _uid, orderId, discount) => calls.push({ kind: "release", code, orderId, discount }),
  };
  return { calls, writes };
}

const voucher = { code: "HEMAT", type: "amount", value: 5000, discount: 5000, label: "Rp5.000" } as unknown as Order["voucher"];

describe("label ketersediaan di kartu menu", () => {
  it("produk di batch yang buka dapat label ikut batch", () => {
    const option = productOrderOption(product(), macan, [batch], true);
    assert.equal(option.kind, "batch");
    assert.equal(orderOptionLabel(option as never), "Ikut Weekend Hunt · belanja Sab, 19 Des");
    assert.equal(canAddToCart(option), true);
  });

  it("resto di luar batch tetap bisa ditambah lewat dadakan", () => {
    const option = productOrderOption(product({ restaurantId: "r-merak" }), merak, [batch], true);
    assert.equal(option.kind, "dadakan");
    assert.equal(orderOptionLabel(option), "Bisa order dadakan");
    assert.equal(canAddToCart(option), true);
  });

  it("produk yang dikecualikan dari batch jadi dadakan", () => {
    assert.equal(productOrderOption(product({ excludedBatchIds: ["b1"] }), macan, [batch], true).kind, "dadakan");
  });

  it("acceptDadakan false dan gak ada batch: belum ada jadwal, tombol mati", () => {
    const option = productOrderOption(product({ restaurantId: "r-merak" }), merak, [batch], false);
    assert.equal(orderOptionLabel(option), "Belum ada batch buka buat menu ini");
    assert.equal(canAddToCart(option), false);
  });

  it("batch penuh gak dihitung buka, lewat deadline tetap bisa ikut selama open", () => {
    assert.equal(productOrderOption(product(), macan, [{ ...batch, orderCount: 50 }], true).kind, "dadakan");
    assert.equal(productOrderOption(product(), macan, [batch], false).kind, "batch");
    assert.equal(productOrderOption(product(), macan, [{ ...batch, status: "closed" }], false).kind, "none");
  });

  it("produk habis atau resto tutup gak bisa ditambah sama sekali", () => {
    assert.equal(canAddToCart(productOrderOption(product({ stock: "sold-out" }), macan, [batch], true)), false);
    assert.equal(canAddToCart(productOrderOption(product({ restaurantId: "r-tutup" }), closedResto, [batch], true)), false);
  });
});

describe("pilihan checkout", () => {
  const line = (p: Product, r: Restaurant) => ({ productId: p.id, product: p, restaurant: r });

  it("batch muncul kalau semua item ada di batch", () => {
    const plan = checkoutPlan([line(product(), macan)], [batch], true);
    assert.equal(plan.fitBatch?.id, "b1");
    assert.equal(plan.defaultType, "batch");
  });

  it("item campuran: produk dikecualikan dan resto di luar restaurantIds diblok, default dadakan", () => {
    const excluded = product({ id: "p2", name: "Roti Sobek", excludedBatchIds: ["b1"] });
    const outside = product({ id: "p3", name: "Roti Merak", restaurantId: "r-merak" });
    const plan = checkoutPlan([line(product(), macan), line(excluded, macan), line(outside, merak)], [batch], true);
    assert.equal(plan.fitBatch, null);
    assert.deepEqual(
      plan.batchOptions[0].blocked.map((b) => [b.line.productId, b.issue]),
      [["p2", "excluded"], ["p3", "restaurant-not-in-batch"]],
    );
    assert.equal(plan.defaultType, "dadakan");
  });

  it("gak ada batch buka: default dadakan", () => {
    const plan = checkoutPlan([line(product(), macan)], [{ ...batch, status: "closed" }], true);
    assert.equal(plan.batchOptions.length, 0);
    assert.equal(plan.defaultType, "dadakan");
  });

  it("gak ada batch dan dadakan ditutup: gak ada pilihan", () => {
    const plan = checkoutPlan([line(product(), macan)], [], false);
    assert.equal(plan.defaultType, null);
    assert.equal(plan.dadakan, false);
  });
});

describe("rentang tanggal dadakan", () => {
  it("minimal pakai jeda jam, maksimal sekian hari dari hari ini (WIB)", () => {
    assert.deepEqual(dadakanDateRange(settings, at("2026-12-10T12:00")), { min: "2026-12-10", max: "2026-12-17" });
    assert.deepEqual(dadakanDateRange(settings, at("2026-12-10T22:30")), { min: "2026-12-11", max: "2026-12-17" });
  });

  it("validasi tanggal di luar rentang dan format salah", () => {
    const now = at("2026-12-10T12:00");
    assert.equal(requestedDateError("2026-12-10", settings, now), null);
    assert.equal(requestedDateError("2026-12-17", settings, now), null);
    assert.match(requestedDateError("2026-12-18", settings, now) ?? "", /Tanggal order dadakan bisa dipilih/);
    assert.match(requestedDateError("2026-12-09", settings, now) ?? "", /Tanggal order dadakan bisa dipilih/);
    assert.equal(requestedDateError("2026-02-30", settings, now), "Pilih tanggal belanja buat order dadakan.");
    assert.equal(requestedDateError(undefined, settings, now), "Pilih tanggal belanja buat order dadakan.");
  });

  it("acceptDadakan false nolak order dadakan", () => {
    assert.equal(requestedDateError("2026-12-12", { ...settings, acceptDadakan: false }, at(NOW_ISO)), DADAKAN_CLOSED_MESSAGE);
  });

  it("batas konfirmasi dihitung dari jam order", () => {
    assert.equal(confirmationExpiresAt(settings, at("2026-12-10T22:30")), "2026-12-11T01:30");
  });

  it("id order dadakan cocok dengan pola id yang ada", () => {
    assert.match(dadakanOrderId("2026-12-15", "ABCD"), /^SNB-\d{1,6}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(dadakanOrderId("2026-12-15", "ABCD"), "SNB-01215-ABCD");
  });
});

describe("pengaturan order dadakan", () => {
  it("default kalau belum diisi dan ikut di payment settings", () => {
    assert.deepEqual(parseDadakanSettings({}), { acceptDadakan: true, minLeadHours: 2, maxDaysAhead: 7, confirmHours: 3 });
    assert.deepEqual(parsePaymentSettings({ acceptDadakan: false, dadakanMaxDaysAhead: 14 }).dadakan, { acceptDadakan: false, minLeadHours: 2, maxDaysAhead: 14, confirmHours: 3 });
  });

  it("validasi input admin", () => {
    assert.deepEqual(validateDadakanSettings({ acceptDadakan: false, minLeadHours: 4, maxDaysAhead: 10, confirmHours: 6 }), { acceptDadakan: false, dadakanMinLeadHours: 4, dadakanMaxDaysAhead: 10, dadakanConfirmHours: 6 });
    assert.ok("error" in validateDadakanSettings({ confirmHours: 0 }));
    assert.ok("error" in validateDadakanSettings({ maxDaysAhead: 1.5 }));
    assert.ok("error" in validateDadakanSettings({ acceptDadakan: "ya" }));
  });
});

describe("pembayaran dadakan sebelum dikonfirmasi", () => {
  it("presign, upload bukti, dan ganti pembayaran ditolak waktu masih pending", () => {
    const pending = order();
    assert.deepEqual(dadakanPaymentBlock(pending, NOW_ISO), { status: 409, error: DADAKAN_PENDING_MESSAGE });
    assert.equal(proofStageOpen(pending), false);
    assert.equal(adminProofBlock(pending)?.status, 409);
  });

  it("udah diterima: bayar dan upload bukti kebuka", () => {
    const accepted = order({ confirmation: { status: "accepted", scheduledDate: "2026-12-15" } });
    assert.equal(dadakanPaymentBlock(accepted, NOW_ISO), null);
    assert.equal(proofStageOpen(accepted), true);
    assert.equal(adminProofBlock(accepted), null);
  });

  it("dibatalkan sebelum dikonfirmasi bukan dianggap ditolak", () => {
    const cancelled = order({ status: "cancelled" });
    assert.equal(dadakanStage(cancelled, NOW_ISO), "cancelled");
    assert.equal(dadakanPaymentBlock(cancelled, NOW_ISO)?.status, 409);
  });

  it("lewat batas konfirmasi: ditolak dengan pesan kedaluwarsa", () => {
    assert.deepEqual(dadakanPaymentBlock(order(), "2026-12-10T13:00"), { status: 409, error: DADAKAN_EXPIRED_MESSAGE });
  });
});

describe("admin terima atau tolak order dadakan", () => {
  it("terima pakai tanggal yang diminta kalau gak diubah", () => {
    const { calls, writes } = recorder();
    const result = decideDadakanUpdate(order(), "SNB-01215-ABCD", { accept: true, by: "owner@x", nowIso: NOW_ISO }, writes);
    assert.ok(!("error" in result));
    assert.deepEqual(result.patch.confirmation, { status: "accepted", expiresAt: "2026-12-10T13:00", decidedAt: NOW_ISO, scheduledDate: "2026-12-15" });
    assert.equal(result.patch.status, undefined);
    assert.equal(result.internal.decidedBy, "owner@x");
    assert.equal(calls.length, 0);
  });

  it("terima dengan tanggal baru, tapi gak boleh tanggal lewat", () => {
    const { writes } = recorder();
    const moved = decideDadakanUpdate(order(), "x", { accept: true, scheduledDate: "2026-12-16", by: "a", nowIso: NOW_ISO }, writes);
    assert.ok(!("error" in moved));
    assert.equal((moved.patch.confirmation as { scheduledDate: string }).scheduledDate, "2026-12-16");
    const past = decideDadakanUpdate(order(), "x", { accept: true, scheduledDate: "2026-12-09", by: "a", nowIso: NOW_ISO }, writes);
    assert.ok("error" in past);
  });

  it("tolak wajib alasan, batalkan order, dan lepas voucher tanpa refund", () => {
    const { calls, writes } = recorder();
    const withVoucher = order({ voucher, voucherDiscount: 5000 });
    assert.ok("error" in decideDadakanUpdate(withVoucher, "x", { accept: false, note: " ", by: "a", nowIso: NOW_ISO }, writes));
    const result = decideDadakanUpdate(withVoucher, "SNB-01215-ABCD", { accept: false, note: "Resto tutup tanggal itu", by: "a", nowIso: NOW_ISO }, writes);
    assert.ok(!("error" in result));
    assert.equal(result.patch.status, "cancelled");
    assert.equal(result.patch["voucher.released"], true);
    assert.equal(result.patch.refund, undefined);
    assert.deepEqual((result.patch.confirmation as { status: string; note: string }).note, "Resto tutup tanggal itu");
    assert.deepEqual(calls, [{ kind: "release", code: "HEMAT", orderId: "SNB-01215-ABCD", discount: 5000 }]);
  });

  it("gak bisa diputuskan dua kali atau buat order batch", () => {
    const { writes } = recorder();
    assert.ok("error" in decideDadakanUpdate(order({ confirmation: { status: "accepted", scheduledDate: "2026-12-15" } }), "x", { accept: true, by: "a", nowIso: NOW_ISO }, writes));
    assert.ok("error" in decideDadakanUpdate(order({ orderType: undefined, batchId: "b1", confirmation: undefined }), "x", { accept: true, by: "a", nowIso: NOW_ISO }, writes));
  });
});

describe("kedaluwarsa konfirmasi", () => {
  it("belum lewat batas: gak diapa-apain", () => {
    const { writes } = recorder();
    assert.equal(expireDadakanUpdate(order({ voucher }), "x", "2026-12-10T12:59", writes), null);
    assert.equal(dadakanStage(order(), "2026-12-10T12:59"), "pending");
  });

  it("lewat batas: batal otomatis dan voucher dilepas", () => {
    const { calls, writes } = recorder();
    const update = expireDadakanUpdate(order({ voucher, voucherDiscount: 5000 }), "SNB-01215-ABCD", "2026-12-10T13:00", writes);
    assert.ok(update);
    assert.equal(update.patch.status, "cancelled");
    assert.equal(update.patch["voucher.released"], true);
    assert.equal((update.patch.confirmation as { expired: boolean }).expired, true);
    assert.deepEqual(calls.map((c) => c.kind), ["release"]);
    assert.equal(dadakanStage({ ...order(), ...(update.patch as Partial<Order>) }, "2026-12-10T13:00"), "expired");
  });

  it("order dadakan kedaluwarsa gak dihitung di limit belum bayar, yang pending dihitung", () => {
    assert.equal(activeUnpaidCount([order(), order(), order()], "2026-12-10T12:30"), 3);
    assert.equal(activeUnpaidCount([order(), order(), order()], "2026-12-10T13:30"), 0);
  });

  it("badge aksi admin ngitung yang perlu konfirmasi", () => {
    assert.equal(needsActionCount([order(), order({ id: "b", confirmation: { status: "accepted", scheduledDate: "2026-12-15" } })], NOW_ISO), 1);
    assert.equal(needsActionCount([order()], "2026-12-10T13:30"), 0);
  });
});

describe("order lama tanpa orderType", () => {
  const legacy = order({ orderType: undefined, requestedDate: undefined, confirmation: undefined, batchId: "b14" });

  it("dianggap batch dan pembayarannya gak diblok", () => {
    assert.equal(orderTypeOf(legacy), "batch");
    assert.equal(dadakanPaymentBlock(legacy, NOW_ISO), null);
    assert.equal(dadakanStage(legacy, NOW_ISO), null);
    assert.equal(proofStageOpen(legacy), true);
    assert.equal(shoppingKeyOf(legacy), "b14");
    assert.equal(activeUnpaidCount([legacy], NOW_ISO), 1);
  });
});

describe("validasi server per tipe", () => {
  const body = {
    customerName: "Nadia",
    whatsapp: "081311223344",
    delivery: "pickup",
    paymentMethod: { type: "bank", provider: "bca" },
    items: [{ productId: "p1", qty: 1 }],
    termsAccepted: true,
    termsVersion: TERMS_VERSION,
  };

  it("batch tetap wajib batchId", () => {
    assert.deepEqual(parseCreateOrder({ ...body }), { error: "Pilih batch yang lagi buka." });
    const ok = parseCreateOrder({ ...body, batchId: "b1" });
    assert.ok(!("error" in ok));
    assert.equal(ok.orderType, "batch");
    assert.equal(ok.requestedDate, undefined);
  });

  it("dadakan wajib tanggal dan batchId dikosongkan", () => {
    assert.deepEqual(parseCreateOrder({ ...body, orderType: "dadakan" }), { error: "Pilih tanggal belanja buat order dadakan." });
    const ok = parseCreateOrder({ ...body, orderType: "dadakan", batchId: "b1", requestedDate: "2026-12-12" });
    assert.ok(!("error" in ok));
    assert.equal(ok.batchId, "");
    assert.equal(ok.requestedDate, "2026-12-12");
    assert.deepEqual(parseCreateOrder({ ...body, orderType: "kilat" }), { error: "Tipe pesanan gak valid." });
  });

  it("batch nolak menu yang gak ikut batch, dadakan cuma cek resto dan stok", () => {
    const restaurants = new Map([[macan.id, macan], [merak.id, merak], [closedResto.id, closedResto]]);
    const outside = product({ id: "p3", name: "Roti Merak", restaurantId: "r-merak" });
    assert.equal(orderBatchError([outside], restaurants, batch, "tutup"), "Roti Merak gak tersedia di batch ini.");
    assert.equal(orderDadakanError([outside], restaurants), null);
    assert.equal(orderDadakanError([product({ stock: "sold-out" })], restaurants), "Salt Bread lagi habis. Hapus dari keranjang dulu ya.");
    assert.equal(orderDadakanError([product({ restaurantId: "r-tutup" })], restaurants), "Resto Tutup lagi gak tersedia. Hapus menunya dari keranjang dulu ya.");
  });
});

describe("belanja dan cetak label per tanggal dadakan", () => {
  const accepted = order({ id: "A", confirmation: { status: "accepted", scheduledDate: "2026-12-15" }, paymentStatus: "paid" });
  const acceptedUnpaid = order({ id: "B", confirmation: { status: "accepted", scheduledDate: "2026-12-15" } });
  const pending = order({ id: "C" });

  it("cuma order yang diterima masuk tanggal belanjanya", () => {
    assert.equal(shoppingKeyOf(accepted), "dadakan-2026-12-15");
    assert.equal(shoppingKeyOf(pending), "");
    const plan = planStart([accepted, acceptedUnpaid, pending], "dadakan-2026-12-15");
    assert.deepEqual(plan.start.map((o) => o.id), ["A"]);
    assert.deepEqual(plan.unpaid.map((o) => o.id), ["B"]);
  });

  it("label dadakan cuma buat yang diterima dan lunas", () => {
    assert.deepEqual(printableOrders([accepted, acceptedUnpaid, pending], { batchId: "dadakan-2026-12-15", filter: "all" }).map((o) => o.id), ["A"]);
  });

  it("ringkasan per tanggal", () => {
    assert.deepEqual(dadakanDays([accepted, acceptedUnpaid, pending]), [{ date: "2026-12-15", key: "dadakan-2026-12-15", type: "dadakan", orders: 2, paid: 1, unpaid: 1, total: 60000 }]);
  });
});

describe("pesan lagi dari order dadakan yang ditolak", () => {
  it("menu tanpa batch tetap bisa masuk keranjang kalau dadakan dibuka", () => {
    const catalog = { products: [product({ restaurantId: "r-merak" })], restaurants: [merak], batches: [batch] };
    const plan = planReorder(order(), catalog, { acceptDadakan: true });
    assert.equal(plan.available.length, 1);
    assert.equal(plan.dadakan, true);
    assert.equal(plan.batchId, null);
    assert.equal(planReorder(order(), catalog).available.length, 0);
  });
});

describe("notif telegram order dadakan", () => {
  it("format pesan dadakan", () => {
    const text = formatNotifyMessage(
      {
        type: "dadakan",
        orderId: "SNB-01215-ABCD",
        customerName: "Nadia",
        total: 60000,
        requestedDate: "2026-12-15",
        confirmBy: "2026-12-10T13:00",
        delivery: "pickup",
        restaurants: [{ name: "Roti Macan", items: [{ name: "Salt Bread", qty: 2 }] }],
      },
      "https://shop.example",
    );
    assert.match(text, /⚡ <b>Order dadakan #SNB-01215-ABCD<\/b>/);
    assert.match(text, /Tanggal diminta: <b>Sel, 15 Des<\/b>/);
    assert.match(text, /Total: <b>Rp60\.000<\/b>/);
    assert.match(text, /<b>Roti Macan<\/b>\n• 2× Salt Bread/);
    assert.match(text, /Konfirmasi sebelum: <b>10 Des 2026 · 13:00<\/b>/);
    assert.match(text, /href="https:\/\/shop\.example\/admin\/orders\?open=SNB-01215-ABCD"/);
  });
});

describe("ketentuan baru", () => {
  it("poin 5 soal batch, dadakan, atau prioritas", () => {
    assert.equal(TERMS[4].title, "Batch, dadakan, atau prioritas.");
    assert.match(TERMS[4].body, /baru bayar setelah dikonfirmasi/);
  });

  it("ada poin order prioritas dengan biaya Rp15.000", () => {
    const p = TERMS.find((t) => t.title === "Order prioritas.");
    assert.ok(p);
    assert.equal(p.body, "Mau diantar di jam tertentu? Pilih order prioritas. Ada biaya tambahan Rp15.000 per order, selama restonya masih buka dan admin sudah konfirmasi.");
  });

  it("ganti varian gak lagi wajib harga sama", () => {
    const v = TERMS.find((t) => t.title === "Ganti varian.");
    assert.ok(v);
    assert.equal(v.body, "Kalau varian pengganti lebih mahal, kamu transfer kekurangannya. Kalau lebih murah, selisihnya direfund atau sesuai kesepakatan.");
    assert.ok(TERMS.every((t) => !/harga yang sama/.test(t.body)));
  });

  it("versi ketentuan naik biar order lama gak bisa pakai versi lama", () => {
    assert.notEqual(TERMS_VERSION, "2026-12-06-dadakan");
  });
});
