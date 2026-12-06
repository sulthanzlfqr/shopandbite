import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dayKeyOf, emptyHours, openBetween, parseOpeningHours, sameAllDays, summarizeHours, validateOpeningHours, type OpeningHours } from "./opening-hours";
import { applyRestaurantInfo, normalizeInstagram } from "./restaurant-info";
import { planOpeningHours } from "./migrations/opening-hours";
import type { Restaurant } from "./types";

const rotiMacan: OpeningHours = { ...emptyHours("10:00", "14:00"), fri: null };

describe("jam buka", () => {
  it("validasi format 24 jam dan jam tutup setelah buka", () => {
    assert.deepEqual(validateOpeningHours(rotiMacan), rotiMacan);
    assert.match((validateOpeningHours({ ...rotiMacan, mon: { open: "14:00", close: "10:00" } }) as { error: string }).error, /Senin/);
    assert.match((validateOpeningHours({ ...rotiMacan, tue: { open: "9:00", close: "10:00" } }) as { error: string }).error, /Selasa/);
    assert.equal(parseOpeningHours({ mon: null }), null);
  });

  it("samakan semua hari menyalin hari sumber", () => {
    const same = sameAllDays({ ...rotiMacan, mon: { open: "08:00", close: "20:00" } }, "mon");
    assert.deepEqual(same.fri, { open: "08:00", close: "20:00" });
    assert.deepEqual(same.sun, { open: "08:00", close: "20:00" });
  });

  it("hari dari tanggal", () => {
    assert.equal(dayKeyOf("2026-12-04"), "fri");
    assert.equal(dayKeyOf("2026-12-06"), "sun");
  });

  it("ringkasan jam buka", () => {
    assert.equal(summarizeHours(emptyHours("07:00", "18:00")), "Setiap hari 07:00–18:00");
    assert.equal(summarizeHours(rotiMacan), "Sen–Kam 10:00–14:00 · Jum tutup · Sab–Min 10:00–14:00");
  });

  it("cek buka di rentang waktu", () => {
    assert.equal(openBetween(rotiMacan, "2026-12-07T08:00", "2026-12-07T11:00"), true);
    assert.equal(openBetween(rotiMacan, "2026-12-07T14:00", "2026-12-07T20:00"), false);
    assert.equal(openBetween(rotiMacan, "2026-12-04T08:00", "2026-12-04T20:00"), false);
    assert.equal(openBetween(rotiMacan, "2026-12-04T20:00", "2026-12-05T10:30"), true);
    assert.equal(openBetween(rotiMacan, "2026-12-07T12:00", "2026-12-07T11:00"), false);
  });
});

describe("Instagram resto", () => {
  it("normalisasi dan validasi username", () => {
    assert.equal(normalizeInstagram("@roti.macan_bdg"), "roti.macan_bdg");
    assert.equal(normalizeInstagram("https://www.instagram.com/rotimacan/?hl=id"), "rotimacan");
    assert.equal(normalizeInstagram("  "), "");
    assert.ok(typeof normalizeInstagram("roti macan") === "object");
    assert.ok(typeof normalizeInstagram("roti-macan") === "object");
  });

  it("resto baru menyimpan Instagram dan jam buka", () => {
    const blank = { id: "", name: "Resto Baru", instagram: undefined, openingHours: undefined } as Pick<Restaurant, "id" | "name" | "instagram" | "openingHours">;
    const result = applyRestaurantInfo(blank, { instagram: "@restobaru.id", openingHours: rotiMacan });
    assert.ok("restaurant" in result);
    assert.equal(result.restaurant.instagram, "restobaru.id");
    assert.deepEqual(result.restaurant.openingHours, rotiMacan);
  });

  it("Instagram kosong disimpan null, yang salah ditolak", () => {
    const blank = { instagram: "lama", openingHours: null } as Pick<Restaurant, "instagram" | "openingHours">;
    const empty = applyRestaurantInfo(blank, { instagram: "", openingHours: null });
    assert.ok("restaurant" in empty && empty.restaurant.instagram === null);
    const bad = applyRestaurantInfo(blank, { instagram: "nama resto!", openingHours: null });
    assert.ok("errors" in bad && !!bad.errors.instagram);
  });
});

describe("migrasi jam buka", () => {
  it("isi draf tanpa menimpa yang udah diisi", () => {
    const plan = planOpeningHours([
      { id: "r1", name: "Roti Macan" },
      { id: "r2", name: "Bolu Bakar Tunggal", openingHours: emptyHours("06:00", "12:00") },
      { id: "r3", name: "Donat Subur Jaya" },
    ]);
    assert.deepEqual(plan.updates.map((u) => u.id), ["r1"]);
    assert.equal(plan.updates[0].hours.fri, null);
    assert.deepEqual(plan.updates[0].hours.sat, { open: "10:00", close: "14:00" });
    assert.deepEqual(plan.skipped.map((s) => s.id), ["r2"]);
    assert.deepEqual(plan.missing, ["Batagor Kahuripan"]);
  });
});
