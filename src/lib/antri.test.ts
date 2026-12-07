import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANTRI_LOCKED_MESSAGE,
  ANTRI_TERMS_REQUIRED,
  ANTRI_TERMS_VERSION,
  antriTerms,
  DEFAULT_ANTRI_SETTINGS,
  isWeekendDate,
  parseAntriSettings,
  parseQueueInput,
  pricePreOrder,
  queueBookingError,
  queuePrice,
  queueStatusUpdate,
  validateAntriSettings,
  validateQueuePlace,
} from "./antri";
import { chooseModifiers, validateModifierGroups } from "./modifiers";
import { planTjiLakiAntri } from "./migrations/tji-laki-antri";
import { canRequestCancel, decideCancel, requestCancel } from "./order-rules";
import type { ModifierGroup, Order, OrderQueue, QueueMenuItem } from "./types";

const S = DEFAULT_ANTRI_SETTINGS;

describe("harga jasa antri", () => {
  it("weekday sampai 5 orang dan 6 orang ke atas", () => {
    assert.equal(queuePrice(S, "2026-12-09", 5).fee, 55000);
    assert.equal(queuePrice(S, "2026-12-09", 6).fee, 65000);
    assert.equal(queuePrice(S, "2026-12-09", 1).weekend, false);
  });

  it("Sabtu dan Minggu pakai harga weekend", () => {
    assert.deepEqual(queuePrice(S, "2026-12-12", 5), { fee: 65000, weekend: true, large: false });
    assert.deepEqual(queuePrice(S, "2026-12-13", 6), { fee: 75000, weekend: true, large: true });
  });

  it("tanggal merah di hari kerja dihitung weekend", () => {
    const withHoliday = { ...S, holidays: ["2026-12-25"] };
    assert.equal(isWeekendDate("2026-12-25", withHoliday.holidays), true);
    assert.equal(queuePrice(withHoliday, "2026-12-25", 3).fee, 65000);
    assert.equal(queuePrice(withHoliday, "2026-12-25", 8).fee, 75000);
    assert.equal(queuePrice(S, "2026-12-25", 3).fee, 55000);
  });

  it("ketentuan antri ikut harga dari pengaturan", () => {
    const terms = antriTerms(S.prices, S.largeFrom);
    assert.equal(terms.length, 6);
    assert.match(terms[1], /Rp55\.000 \(sampai 5 orang\) \/ Rp65\.000 \(6 orang ke atas\)/);
    assert.match(terms[1], /Rp65\.000 \/ Rp75\.000/);
  });
});

describe("pengaturan jasa antri", () => {
  it("default dan tanggal merah dirapikan", () => {
    assert.deepEqual(parseAntriSettings({}), S);
    assert.deepEqual(parseAntriSettings({ holidays: ["2026-12-25", "2026-12-25", "salah", "2026-01-01"] }).holidays, ["2026-01-01", "2026-12-25"]);
  });

  it("validasi harga dan tanggal merah", () => {
    assert.deepEqual(validateAntriSettings({ holidays: ["2026-12-25"], largeFrom: 6 }), { antriLargeFrom: 6, holidays: ["2026-12-25"] });
    assert.ok("error" in validateAntriSettings({ holidays: ["25-12-2026"] }));
    assert.ok("error" in validateAntriSettings({ prices: { weekdaySmall: 1 } }));
    assert.deepEqual(validateAntriSettings({ prices: S.prices }), { antriPrices: S.prices });
  });
});

describe("varian (modifier)", () => {
  const drinks: ModifierGroup[] = [
    { id: "suhu", name: "Suhu", required: true, multi: false, options: [{ id: "panas", name: "Panas", price: 0 }, { id: "dingin", name: "Dingin", price: 0 }], showWhen: null },
    { id: "es", name: "Es", required: true, multi: false, options: [{ id: "normal", name: "Normal", price: 0 }, { id: "less", name: "Less ice", price: 0 }], showWhen: { groupId: "suhu", optionId: "dingin" } },
    { id: "topping", name: "Topping", required: false, multi: true, options: [{ id: "boba", name: "Boba", price: 5000 }, { id: "jelly", name: "Jelly", price: 3000 }], showWhen: null },
  ];

  it("grup wajib harus dipilih", () => {
    assert.match((chooseModifiers(drinks, {}) as { error: string }).error, /Pilih Suhu/);
  });

  it("Es cuma tampil kalau Dingin", () => {
    assert.ok(!("error" in chooseModifiers(drinks, { suhu: ["panas"] })));
    assert.ok("error" in chooseModifiers(drinks, { suhu: ["panas"], es: ["normal"] }));
    assert.match((chooseModifiers(drinks, { suhu: ["dingin"] }) as { error: string }).error, /Pilih Es/);
    const ok = chooseModifiers(drinks, { suhu: ["dingin"], es: ["less"] });
    assert.ok(!("error" in ok));
    assert.deepEqual(ok.chosen.map((c) => c.optionName), ["Dingin", "Less ice"]);
  });

  it("pilihan tunggal gak boleh dobel, multi boleh dan harga tambahannya dijumlah", () => {
    assert.ok("error" in chooseModifiers(drinks, { suhu: ["panas", "dingin"] }));
    const res = chooseModifiers(drinks, { suhu: ["panas"], topping: ["boba", "jelly"] });
    assert.ok(!("error" in res));
    assert.equal(res.extra, 8000);
    assert.ok("error" in chooseModifiers(drinks, { suhu: ["beku"] }));
    assert.ok("error" in chooseModifiers(drinks, { lain: ["x"] }));
  });

  it("validasi grup dari admin", () => {
    assert.ok(Array.isArray(validateModifierGroups(drinks)));
    assert.ok("error" in validateModifierGroups([{ name: "Es", options: [{ name: "Normal" }], showWhen: { groupId: "suhu", optionId: "dingin" } }]));
    assert.ok("error" in validateModifierGroups([{ name: "Kosong", options: [] }]));
  });

  it("harga pre-order dihitung server termasuk varian", () => {
    const menu: QueueMenuItem[] = [{ id: "teh", name: "Teh", price: 20000, modifiers: drinks }];
    const res = pricePreOrder(menu, [{ itemId: "teh", qty: 2, modifiers: { suhu: ["panas"], topping: ["boba"] } }]);
    assert.ok(!("error" in res));
    assert.equal(res.total, 50000);
    assert.equal(res.lines[0].unitPrice, 25000);
    assert.ok("error" in pricePreOrder(menu, [{ itemId: "teh", qty: 1, modifiers: {} }]));
    assert.ok("error" in pricePreOrder(menu, [{ itemId: "kopi", qty: 1 }]));
  });
});

describe("input dan booking jasa antri", () => {
  const body = { antriTermsAccepted: true, antriTermsVersion: ANTRI_TERMS_VERSION, placeId: "tji", queueName: "Nadia", whatsapp: "081311223344", date: "2026-12-12", arrivalTime: "10:30", people: 4 };

  it("wajib setuju ketentuan antri versi terbaru", () => {
    assert.deepEqual(parseQueueInput({ ...body, antriTermsAccepted: false }), { error: ANTRI_TERMS_REQUIRED });
    assert.deepEqual(parseQueueInput({ ...body, antriTermsVersion: "lama" }), { error: ANTRI_TERMS_REQUIRED });
    const parsed = parseQueueInput(body);
    assert.ok(!("error" in parsed));
    assert.equal(parsed.whatsapp, "6281311223344");
  });

  it("cek tempat aktif, jumlah orang, tanggal, jam, dan pre-order wajib", () => {
    const place = { name: "Tji Laki 9", active: true, maxPeople: 20, preOrder: { enabled: true, required: true } };
    const input = { date: "2026-12-12", people: 4, arrivalTime: "10:30" };
    assert.match(queueBookingError(place, input, 0, "2026-12-07T10:00") ?? "", /wajib pre-order/);
    assert.equal(queueBookingError(place, input, 1, "2026-12-07T10:00"), null);
    assert.ok(queueBookingError({ ...place, active: false }, input, 1, "2026-12-07T10:00"));
    assert.match(queueBookingError(place, { ...input, people: 21 }, 1, "2026-12-07T10:00") ?? "", /Maksimal 20/);
    assert.ok(queueBookingError(place, { ...input, date: "2026-12-07", arrivalTime: "09:00" }, 1, "2026-12-07T10:00"));
    assert.ok(queueBookingError(place, { ...input, date: "2026-12-06" }, 1, "2026-12-07T10:00"));
    assert.ok(queueBookingError({ ...place, preOrder: { enabled: false, required: false } }, input, 1, "2026-12-07T10:00"));
  });

  it("tempat dari resto ambil nama resto, pre-order custom wajib ada menu", () => {
    const restaurants = [{ id: "r1", name: "Tji Laki 9", address: "Jl. Laki", instagram: "tjilaki9" }];
    const linked = validateQueuePlace({ restaurantId: "r1", preOrder: { enabled: true }, useRestaurantMenu: true }, restaurants);
    assert.ok(!("error" in linked));
    assert.equal(linked.name, "Tji Laki 9");
    assert.equal(linked.maxPeople, 20);
    assert.ok("error" in validateQueuePlace({ name: "Warung", preOrder: { enabled: true } }, restaurants));
    const custom = validateQueuePlace({ name: "Warung", preOrder: { enabled: true }, menu: [{ name: "Nasi", price: 20000 }] }, restaurants);
    assert.ok(!("error" in custom));
    assert.equal(custom.useRestaurantMenu, false);
  });
});

describe("status antri dan pembatalan", () => {
  const queue = (status: OrderQueue["status"]): OrderQueue => ({ placeId: "p", placeName: "Tji Laki 9", queueName: "Nadia", whatsapp: "62813", date: "2026-12-12", arrivalTime: "10:30", people: 4, status, weekend: true, preOrder: [], preOrderTotal: 0, termsVersion: ANTRI_TERMS_VERSION });
  const order = (status: OrderQueue["status"], patch: Partial<Order> = {}) =>
    ({ status: "processing", paymentStatus: "paid", orderType: "antri", queue: queue(status), total: 65000, items: [], cancelRequest: null, ...patch }) as Order;

  it("alur Terjadwal → Lagi diantriin → Giliran dipanggil → Selesai", () => {
    const a = queueStatusUpdate(order("scheduled"), "queueing", { by: "admin", now: "2026-12-12T09:00" });
    assert.ok(!("error" in a));
    assert.equal((a.patch.queue as OrderQueue).status, "queueing");
    const b = queueStatusUpdate(order("queueing"), "called", { by: "admin", now: "2026-12-12T10:20" });
    assert.ok(!("error" in b));
    const c = queueStatusUpdate(order("called"), "done", { by: "admin", now: "2026-12-12T10:40" });
    assert.ok(!("error" in c));
    assert.equal(c.patch.status, "completed");
    assert.ok("error" in queueStatusUpdate(order("scheduled"), "done", { by: "a", now: "x" }));
    assert.ok("error" in queueStatusUpdate(order("done"), "queueing", { by: "a", now: "x" }));
  });

  it("belum lunas belum bisa mulai antri, tapi bisa ditandai hangus", () => {
    assert.ok("error" in queueStatusUpdate(order("scheduled", { paymentStatus: "unpaid" }), "queueing", { by: "a", now: "x" }));
    const f = queueStatusUpdate(order("called"), "forfeited", { by: "a", now: "x" });
    assert.ok(!("error" in f));
    assert.equal(f.patch.status, "completed");
    assert.equal(f.patch.refund, undefined);
  });

  it("pembatalan cuma bisa sebelum mulai antri", () => {
    assert.equal(canRequestCancel(order("scheduled")), true);
    assert.ok(!("error" in requestCancel(order("scheduled"), "Gak jadi datang", "2026-12-10T10:00")));
    for (const s of ["queueing", "called", "done", "forfeited"] as const) {
      assert.equal(canRequestCancel(order(s)), false);
      const res = requestCancel(order(s), "Gak jadi datang", "2026-12-12T10:00");
      assert.ok("error" in res);
      assert.equal(res.error, ANTRI_LOCKED_MESSAGE);
    }
    const pending = order("queueing", { cancelRequest: { reason: "x", requestedAt: "2026-12-12T08:00", status: "pending" } });
    const decided = decideCancel(pending, { approve: true, by: "a", now: "2026-12-12T10:00" });
    assert.ok("error" in decided);
  });
});

describe("data contoh Tji Laki 9", () => {
  it("tiga bolu potong digabung jadi satu dengan varian butter wajib, minuman Hot/Ice dapat Suhu dan Es", () => {
    const products = [
      { id: "b1", restaurantId: "r", name: "Bolu Potong Butter Cinnamon", price: 25000, position: 1 },
      { id: "b2", restaurantId: "r", name: "Bolu Potong Butter Vanilla", price: 25000, position: 2 },
      { id: "b3", restaurantId: "r", name: "Bolu Potong Butter Strawberry", price: 25000, position: 3 },
      { id: "d1", restaurantId: "r", name: "Latte (Hot/Ice)", price: 25000, position: 4 },
      { id: "d2", restaurantId: "r", name: "Espresso", price: 25000, position: 5 },
    ];
    const plan = planTjiLakiAntri([{ id: "r", name: "Tji Laki 9" }], products, []);
    assert.deepEqual(plan.menu.map((m) => m.name), ["Bolu Potong", "Latte", "Espresso"]);
    const bolu = plan.menu[0];
    assert.equal(bolu.price, 25000);
    assert.deepEqual(bolu.modifiers?.[0].options.map((o) => o.name), ["Cinnamon", "Vanilla", "Strawberry"]);
    assert.equal(bolu.modifiers?.[0].required, true);
    assert.deepEqual(plan.productUpdates.map((u) => u.id), ["d1"]);
    assert.ok("error" in chooseModifiers(bolu.modifiers, {}));
    assert.equal(plan.place?.action, "create");
  });
});

describe("resto lain isi sendiri", () => {
  const base = { antriTermsAccepted: true, antriTermsVersion: ANTRI_TERMS_VERSION, queueName: "Rina", whatsapp: "081234567890", date: "2026-12-10", arrivalTime: "18:00", people: 4 };

  it("nama resto wajib, instagram opsional dan disimpan tanpa @", async () => {
    const { parseQueueInput, CUSTOM_PLACE_ID } = await import("./antri");
    const ok = parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID, customPlace: { name: "  Sate  Khas Senayan ", instagram: "@satekhas.senayan" } });
    assert.ok(!("error" in ok));
    assert.deepEqual(ok.customPlace, { name: "Sate Khas Senayan", instagram: "satekhas.senayan" });
    const noIg = parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID, customPlace: { name: "Bakmi GM" } });
    assert.ok(!("error" in noIg) && noIg.customPlace?.instagram === null);
    assert.ok("error" in parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID, customPlace: { name: "" } }));
    assert.ok("error" in parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID, customPlace: { name: "Bakmi", instagram: "bukan handle!" } }));
    assert.ok("error" in parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID }));
  });

  it("tempat dari daftar gak ikut nyimpan customPlace", async () => {
    const { parseQueueInput } = await import("./antri");
    const listed = parseQueueInput({ ...base, placeId: "qp-tji-laki-9", customPlace: { name: "Palsu" } });
    assert.ok(!("error" in listed) && listed.customPlace === undefined);
  });

  it("order resto custom: tanpa pre-order, harga sama, tersimpan di queue.customPlace", async () => {
    const { parseQueueInput, customQueuePlace, newQueue, queueBookingError, CUSTOM_PLACE_ID } = await import("./antri");
    const input = parseQueueInput({ ...base, placeId: CUSTOM_PLACE_ID, customPlace: { name: "Bakmi GM", instagram: "bakmigm" } });
    assert.ok(!("error" in input) && input.customPlace);
    const place = customQueuePlace(input.customPlace);
    assert.equal(place.preOrder.enabled, false);
    assert.equal(queueBookingError(place, input, 1, "2026-12-07T10:00:00"), "Tempat ini gak nerima pre-order.");
    assert.equal(queueBookingError(place, input, 0, "2026-12-07T10:00:00"), null);
    const q = newQueue(input, place, false, { lines: [], total: 0 });
    assert.equal(q.placeName, "Bakmi GM");
    assert.deepEqual(q.customPlace, { name: "Bakmi GM", instagram: "bakmigm" });
    assert.equal(q.restaurantId, null);
  });
});
