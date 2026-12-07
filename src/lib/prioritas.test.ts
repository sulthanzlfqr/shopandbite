import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dadakanExpired, dadakanPaymentBlock, decideDadakan, expireDadakanPatch, flexKeyInfo, shoppingKeyOf, shoppingPath } from "./dadakan";
import { parseCreateOrder } from "./order-input";
import { emptyHours } from "./opening-hours";
import {
  acceptDeliverByError,
  DEFAULT_PRIORITAS_SETTINGS,
  deliverByError,
  deliverByRange,
  parsePrioritasSettings,
  prioritasConfirmExpiresAt,
  prioritasOrderId,
  restaurantWindowCheck,
  validatePrioritasSettings,
} from "./prioritas";
import { TERMS_VERSION } from "./terms";
import { evaluateVoucher } from "./vouchers";
import type { Order, Voucher } from "./types";

const NOW = new Date("2026-12-07T03:00:00Z");
const NOW_ISO = "2026-12-07T10:00";
const S = DEFAULT_PRIORITAS_SETTINGS;

describe("validasi jam antar prioritas", () => {
  it("minimal 2 jam dari sekarang", () => {
    assert.match(deliverByError("2026-12-07T11:30", S, NOW) ?? "", /2 jam/);
    assert.equal(deliverByError("2026-12-07T12:00", S, NOW), null);
  });

  it("maksimal 7 hari ke depan", () => {
    assert.equal(deliverByError("2026-12-14T23:59", S, NOW), null);
    assert.ok(deliverByError("2026-12-15T09:00", S, NOW));
    assert.deepEqual(deliverByRange(S, NOW), { min: "2026-12-07T12:00", max: "2026-12-14T23:59" });
  });

  it("format jam harus valid dan order prioritas harus dibuka", () => {
    assert.ok(deliverByError("2026-12-07", S, NOW));
    assert.ok(deliverByError("2026-02-30T10:00", S, NOW));
    assert.match(deliverByError("2026-12-08T10:00", { ...S, acceptPrioritas: false }, NOW) ?? "", /gak dibuka/);
  });
});

describe("cek jam buka resto buat prioritas", () => {
  const open = (o: string, c: string) => ({ name: "Roti", openingHours: emptyHours(o, c) });

  it("lolos kalau resto buka sebelum jam antar dikurangi 30 menit", () => {
    assert.deepEqual(restaurantWindowCheck([open("10:00", "14:00")], NOW_ISO, "2026-12-07T13:00"), { closed: [], unknown: [] });
  });

  it("ditolak kalau resto baru buka setelah jam antar dikurangi 30 menit", () => {
    assert.deepEqual(restaurantWindowCheck([open("12:45", "20:00")], NOW_ISO, "2026-12-07T13:00"), { closed: ["Roti"], unknown: [] });
    assert.deepEqual(restaurantWindowCheck([open("12:00", "20:00")], NOW_ISO, "2026-12-07T13:00"), { closed: [], unknown: [] });
  });

  it("ditolak kalau resto udah tutup sebelum sekarang dan baru buka besok setelah jam antar", () => {
    assert.deepEqual(restaurantWindowCheck([open("07:00", "09:00")], NOW_ISO, "2026-12-07T20:00"), { closed: ["Roti"], unknown: [] });
    assert.deepEqual(restaurantWindowCheck([open("07:00", "09:00")], NOW_ISO, "2026-12-08T10:00"), { closed: [], unknown: [] });
  });

  it("jam buka kosong tetap boleh tapi ditandai hoursUnknown", () => {
    assert.deepEqual(restaurantWindowCheck([{ name: "Bolu", openingHours: null }, open("10:00", "14:00")], NOW_ISO, "2026-12-07T13:00"), { closed: [], unknown: ["Bolu"] });
  });
});

describe("biaya prioritas gak kepotong voucher", () => {
  it("voucher gratis biaya jasa cuma motong biaya jasa", () => {
    const voucher = { code: "GRATIS", active: true, type: "free", value: 0, maxDiscount: null, startsAt: "2026-01-01T00:00", endsAt: "2027-01-01T00:00", quota: null, usedCount: 0, perUserLimit: 5, firstOrderOnly: false, batchIds: [], restaurantIds: [], minSubtotal: 0 } as unknown as Voucher;
    const items = [{ productId: "p1", restaurantId: "r1", jastipFee: 5000, qty: 2 }] as Order["items"];
    const res = evaluateVoucher(voucher, { subtotal: 50000, batchId: "", items }, { now: "2026-12-07T10:00", userUses: 0, hasPriorOrder: false });
    assert.ok(!("error" in res));
    assert.equal(res.discount, 10000);
    const total = 50000 + 10000 + S.fee - res.discount;
    assert.equal(total, 50000 + S.fee);
  });
});

describe("konfirmasi order prioritas", () => {
  const order = (patch: Partial<Order> = {}) =>
    ({ status: "pending-confirmation", paymentStatus: "unpaid", orderType: "prioritas", deliverBy: "2026-12-07T15:00", confirmation: { status: "pending", expiresAt: "2026-12-07T11:00" }, ...patch }) as Order;

  it("belum bisa bayar sebelum diterima", () => {
    assert.match(dadakanPaymentBlock(order(), NOW_ISO)?.error ?? "", /Order prioritas/);
  });

  it("terima pakai jam antar asli, jadwal belanja ikut tanggalnya", () => {
    const res = decideDadakan(order(), { accept: true, by: "admin", nowIso: NOW_ISO });
    assert.ok(!("error" in res));
    assert.equal((res.patch.confirmation as { scheduledDate: string }).scheduledDate, "2026-12-07");
    assert.equal(res.patch.deliverBy, undefined);
    const accepted = { ...order(), ...res.patch } as Order;
    assert.equal(shoppingKeyOf(accepted), "prioritas-2026-12-07");
    assert.equal(dadakanPaymentBlock(accepted, NOW_ISO), null);
  });

  it("jam antar kurang dari 1 jam lagi wajib diganti dulu", () => {
    const soon = order({ deliverBy: "2026-12-07T10:45" });
    const res = decideDadakan(soon, { accept: true, by: "admin", nowIso: NOW_ISO });
    assert.ok("error" in res);
    const changed = decideDadakan(soon, { accept: true, deliverBy: "2026-12-07T13:00", by: "admin", nowIso: NOW_ISO });
    assert.ok(!("error" in changed));
    assert.equal(changed.patch.deliverBy, "2026-12-07T13:00");
    assert.equal(acceptDeliverByError("2026-12-07T11:00", NOW_ISO), null);
    assert.ok(acceptDeliverByError("2026-12-07T10:59", NOW_ISO));
  });

  it("tolak wajib alasan dan bikin order batal", () => {
    assert.ok("error" in decideDadakan(order(), { accept: false, note: "", by: "a", nowIso: NOW_ISO }));
    const res = decideDadakan(order(), { accept: false, note: "Resto tutup", by: "a", nowIso: NOW_ISO });
    assert.ok(!("error" in res));
    assert.equal(res.patch.status, "cancelled");
  });

  it("lewat batas konfirmasi otomatis kedaluwarsa", () => {
    assert.equal(dadakanExpired(order(), "2026-12-07T10:59"), false);
    assert.equal(dadakanExpired(order(), "2026-12-07T11:00"), true);
    const patch = expireDadakanPatch(order(), "2026-12-07T11:05");
    assert.equal(patch?.status, "cancelled");
    assert.ok("error" in decideDadakan(order(), { accept: true, by: "a", nowIso: "2026-12-07T11:05" }));
  });

  it("batas konfirmasi 60 menit, tapi gak lewat 1 jam sebelum jam antar", () => {
    assert.equal(prioritasConfirmExpiresAt(S, NOW), "2026-12-07T11:00");
    assert.equal(prioritasConfirmExpiresAt(S, NOW, "2026-12-07T11:30"), "2026-12-07T10:30");
    assert.equal(prioritasConfirmExpiresAt(S, NOW, "2026-12-08T11:30"), "2026-12-07T11:00");
  });
});

describe("kunci belanja dan id prioritas", () => {
  it("kunci prioritas per tanggal", () => {
    assert.deepEqual(flexKeyInfo("prioritas-2026-12-07"), { type: "prioritas", date: "2026-12-07" });
    assert.equal(flexKeyInfo("prioritas-2026-13-07"), null);
    assert.equal(shoppingPath("prioritas-2026-12-07"), "/admin/shopping/prioritas/2026-12-07");
    assert.match(prioritasOrderId("2026-12-07T15:00", "ABCD"), /^SNB-11207-ABCD$/);
  });
});

describe("pengaturan dan input prioritas", () => {
  it("default dan validasi pengaturan", () => {
    assert.deepEqual(parsePrioritasSettings({}), S);
    assert.deepEqual(parsePrioritasSettings({ prioritasFee: 20000, acceptPrioritas: false }), { ...S, fee: 20000, acceptPrioritas: false });
    assert.deepEqual(validatePrioritasSettings({ fee: 20000, confirmMinutes: 30 }), { prioritasFee: 20000, prioritasConfirmMinutes: 30 });
    assert.ok("error" in validatePrioritasSettings({ fee: -1 }));
  });

  it("input order prioritas wajib jam antar", () => {
    const body = { termsAccepted: true, termsVersion: TERMS_VERSION, customerName: "Nadia", whatsapp: "081311223344", delivery: "pickup", orderType: "prioritas", paymentMethod: { type: "qris" }, items: [{ productId: "p1", qty: 1 }] };
    assert.ok("error" in parseCreateOrder(body));
    const parsed = parseCreateOrder({ ...body, deliverBy: "2026-12-07T15:00" });
    assert.ok(!("error" in parsed));
    assert.equal(parsed.orderType, "prioritas");
    assert.equal(parsed.deliverBy, "2026-12-07T15:00");
    assert.equal(parsed.batchId, "");
  });
});
