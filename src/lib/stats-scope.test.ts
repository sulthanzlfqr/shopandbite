import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_STATS_START, parseStatsStart, statsExpenses, statsOrders, validStatsStart, weekStart, weeklyRevenue } from "./stats-scope";

const o = (id: string, createdAt: string, extra: { isTest?: boolean; total?: number } = {}) => ({ id, createdAt, total: extra.total ?? 10000, isTest: extra.isTest });

describe("statsStartDate", () => {
  it("default Senin 7 Desember 2026", () => {
    assert.equal(DEFAULT_STATS_START, "2026-12-07");
    assert.equal(new Date(`${DEFAULT_STATS_START}T00:00:00Z`).getUTCDay(), 1);
    assert.equal(parseStatsStart(undefined), "2026-12-07");
    assert.equal(parseStatsStart("2026-02-30"), "2026-12-07");
    assert.equal(parseStatsStart("2026-12-14"), "2026-12-14");
    assert.equal(validStatsStart("7/12/2026"), false);
  });

  it("cuma order mulai tanggal itu (WIB) yang dihitung, order tes tetap dikecualikan", () => {
    const orders = [o("lama", "2026-12-06T23:59"), o("pas", "2026-12-07T00:00"), o("baru", "2026-12-08T10:00"), o("tes", "2026-12-08T11:00", { isTest: true })];
    assert.deepEqual(statsOrders(orders, "2026-12-07").map((x) => x.id), ["pas", "baru"]);
    assert.deepEqual(statsOrders(orders, "2026-12-08").map((x) => x.id), ["baru"]);
  });

  it("pengeluaran ikut difilter, yang belum punya tanggal tetap dihitung", () => {
    const expenses = [{ id: "a", createdAt: "2026-12-01T10:00" }, { id: "b", createdAt: "2026-12-07T08:00" }, { id: "c" }];
    assert.deepEqual(statsExpenses(expenses, "2026-12-07").map((e) => e.id), ["b", "c"]);
  });

  it("grafik revenue mingguan mulai dari minggu tanggal mulai", () => {
    const orders = [o("a", "2026-11-20T10:00", { total: 99999 }), o("b", "2026-12-07T10:00", { total: 20000 }), o("c", "2026-12-15T10:00", { total: 30000 })];
    const weeks = weeklyRevenue(orders, orders, "2026-12-07");
    assert.equal(weeks.length, 2);
    assert.equal(weeks[0].start, weekStart("2026-12-07"));
    assert.deepEqual(weeks.map((w) => w.value), [20000, 30000]);
    assert.equal(weeks.at(-1)?.label, "Now");
    assert.ok(!weeks.some((w) => w.value === 99999));
  });

  it("maksimal 9 minggu terakhir", () => {
    const orders = [o("a", "2026-12-07T10:00"), o("b", "2027-04-01T10:00")];
    assert.equal(weeklyRevenue(orders, orders, "2026-12-07").length, 9);
  });

  it("tanpa order tetap ada satu batang kosong", () => {
    assert.deepEqual(weeklyRevenue([], [], "2026-12-07").map((w) => w.value), [0]);
  });
});
