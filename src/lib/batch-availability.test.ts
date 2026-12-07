import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getAvailability, productAvailabilityView } from "./availability";
import { countProductsInBatch, orderBatchError, productBatchIssue } from "./batch-availability";
import { createBatchHandlers, type BatchRouteDeps } from "./batch-routes";
import { planBatchRestaurants, planFeeFixes } from "./migrations/batch-restaurants";
import type { Batch, Product, Restaurant } from "./types";

const CLOSED = "Yah, batch ini udah tutup. Cek batch berikutnya ya";

const batch: Batch = { id: "b1", number: 1, name: "Weekend Hunt", shoppingDate: "2026-12-19", deadline: "2026-12-18T19:45", status: "open", capacity: 50, restaurantIds: ["r-macan", "r-tunggal"] };
const macan = { id: "r-macan", name: "Roti Macan", isAvailable: true } as Restaurant;
const merak = { id: "r-merak", name: "Toko Roti Merak", isAvailable: true } as Restaurant;
const product = (patch: Partial<Product> = {}) => ({ id: "p1", name: "Salt Bread", restaurantId: "r-macan", isAvailable: true, stock: "in-stock", batchIds: ["b14"], ...patch }) as Product;

describe("ketersediaan produk berbasis resto", () => {
  it("tersedia kalau restonya ikut batch, walau batchIds lama gak nyambung", () => {
    assert.equal(productBatchIssue(product(), macan, batch), null);
    assert.equal(getAvailability(product(), [batch], undefined, macan), "available");
  });

  it("gak tersedia kalau resto gak ikut batch", () => {
    const p = product({ restaurantId: "r-merak" });
    assert.equal(productBatchIssue(p, merak, batch), "restaurant-not-in-batch");
    assert.equal(getAvailability(p, [batch], undefined, merak), "next");
  });

  it("excludedBatchIds mengecualikan produk dari batch itu saja", () => {
    const p = product({ excludedBatchIds: ["b1"] });
    assert.equal(productBatchIssue(p, macan, batch), "excluded");
    assert.equal(productBatchIssue(p, macan, { ...batch, id: "b2" }), null);
  });

  it("batch open tetap bisa dipesan walau lewat deadline, batch gak open ditolak", () => {
    assert.equal(productBatchIssue(product(), macan, batch), null);
    assert.equal(getAvailability(product(), [batch], undefined, macan), "available");
    assert.equal(productBatchIssue(product(), macan, { ...batch, status: "closed" }), "batch-closed");
    assert.equal(getAvailability(product(), [{ ...batch, status: "closed" }], undefined, macan), "next");
  });

  it("resto atau produk nonaktif / stok habis", () => {
    assert.equal(productBatchIssue(product(), { ...macan, isAvailable: false }, batch), "restaurant-unavailable");
    assert.equal(productBatchIssue(product({ isAvailable: false }), macan, batch), "product-unavailable");
    assert.equal(productBatchIssue(product({ stock: "sold-out" }), macan, batch), "product-unavailable");
    assert.equal(getAvailability(product({ stock: "sold-out" }), [batch], undefined, macan), "sold-out");
    assert.equal(getAvailability(product({ stock: "limited" }), [batch], undefined, macan), "limited");
  });

  it("batch lama tanpa restaurantIds dianggap mencakup semua resto", () => {
    const { restaurantIds: _ids, ...legacy } = batch;
    void _ids;
    assert.equal(productBatchIssue(product({ restaurantId: "r-merak" }), merak, legacy), null);
    assert.equal(productBatchIssue(product({ restaurantId: "r-merak" }), merak, { ...batch, restaurantIds: [] }), "restaurant-not-in-batch");
  });

  it("jumlah menu per batch dihitung dari resto dan pengecualian", () => {
    const list = [product(), product({ id: "p2", excludedBatchIds: ["b1"] }), product({ id: "p3", restaurantId: "r-merak" })];
    assert.equal(countProductsInBatch(list, batch), 1);
  });
});

describe("validasi order di server", () => {
  const restaurants = new Map([[macan.id, macan], [merak.id, merak]]);

  it("menolak produk yang restonya gak ikut batch", () => {
    assert.equal(orderBatchError([product(), product({ id: "p3", name: "Roti Merak Keju", restaurantId: "r-merak" })], restaurants, batch, CLOSED), "Roti Merak Keju gak tersedia di batch ini.");
  });

  it("menolak produk yang dikecualikan, habis, atau resto nonaktif", () => {
    assert.equal(orderBatchError([product({ excludedBatchIds: ["b1"] })], restaurants, batch, CLOSED), "Salt Bread gak tersedia di batch ini.");
    assert.equal(orderBatchError([product({ stock: "sold-out" })], restaurants, batch, CLOSED), "Salt Bread lagi habis. Hapus dari keranjang dulu ya.");
    assert.equal(orderBatchError([product()], new Map([[macan.id, { ...macan, isAvailable: false }]]), batch, CLOSED), "Roti Macan lagi gak tersedia. Hapus menunya dari keranjang dulu ya.");
    assert.equal(orderBatchError([product()], restaurants, batch, CLOSED), null);
    assert.equal(orderBatchError([product()], restaurants, { ...batch, status: "closed" }, CLOSED), CLOSED);
  });

  it("lolos kalau semua produk ikut batch, sama dengan hasil di client", () => {
    assert.equal(orderBatchError([product()], restaurants, batch, CLOSED), null);
    for (const p of [product(), product({ restaurantId: "r-merak" }), product({ excludedBatchIds: ["b1"] }), product({ isAvailable: false })]) {
      const r = restaurants.get(p.restaurantId)!;
      const client = getAvailability(p, [batch], batch.id, r);
      const server = orderBatchError([p], restaurants, batch, CLOSED);
      assert.equal(client === "available" || client === "limited", server === null, p.restaurantId);
    }
  });
});

describe("simpan batch memicu revalidate katalog", () => {
  function setup(admin = true) {
    const saved: { id: string; isNew: boolean; data: unknown }[] = [];
    const removed: string[] = [];
    let expired = 0;
    const deps: BatchRouteDeps = {
      verify: async () => ({ uid: "u1" }),
      isAdmin: () => admin,
      newId: () => "bNEW",
      save: async (id, data, isNew) => { saved.push({ id, data, isNew }); },
      remove: async (id) => { removed.push(id); },
      expireCatalog: () => { expired++; },
    };
    return { handlers: createBatchHandlers(deps), saved, removed, count: () => expired };
  }
  const body = { number: 2, name: "Payday Hunt", shoppingDate: "2026-12-26", deadline: "2026-12-25T19:00", status: "closed", capacity: 40, restaurantIds: ["r-macan", "r-macan", "r-tunggal"] };
  const req = (method: string, data: unknown) => new Request("http://x/api/admin/batches", { method, body: JSON.stringify(data) });

  it("bikin batch baru: disimpan lalu tag catalog di-expire", async () => {
    const t = setup();
    const res = await t.handlers.POST(req("POST", body));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, id: "bNEW" });
    assert.equal(t.saved[0].isNew, true);
    assert.deepEqual((t.saved[0].data as { restaurantIds: string[] }).restaurantIds, ["r-macan", "r-tunggal"]);
    assert.equal(t.count(), 1);
  });

  it("ubah status (buka/tutup) juga meng-expire katalog", async () => {
    const t = setup();
    await t.handlers.POST(req("POST", { ...body, id: "b1", status: "open" }));
    await t.handlers.POST(req("POST", { ...body, id: "b1", status: "closed" }));
    assert.deepEqual(t.saved.map((s) => [s.id, s.isNew]), [["b1", false], ["b1", false]]);
    assert.equal(t.count(), 2);
  });

  it("hapus batch meng-expire katalog", async () => {
    const t = setup();
    const res = await t.handlers.DELETE(req("DELETE", { id: "b1" }));
    assert.equal(res.status, 200);
    assert.deepEqual(t.removed, ["b1"]);
    assert.equal(t.count(), 1);
  });

  it("input gak valid atau bukan admin: gak disimpan dan gak revalidate", async () => {
    const t = setup();
    assert.equal((await t.handlers.POST(req("POST", { ...body, restaurantIds: [] }))).status, 400);
    assert.equal((await t.handlers.POST(req("POST", { ...body, deadline: "2026-12-27T10:00" }))).status, 400);
    const u = setup(false);
    assert.equal((await u.handlers.POST(req("POST", body))).status, 403);
    assert.equal(t.saved.length + u.saved.length, 0);
    assert.equal(t.count() + u.count(), 0);
  });
});

describe("rencana migrasi", () => {
  const restos = [macan, { ...merak, isAvailable: false }, { id: "r-tunggal", name: "Bolu Bakar Tunggal", isAvailable: true } as Restaurant];

  it("isi restaurantIds untuk batch open/upcoming dengan resto aktif, closed/completed gak diubah", () => {
    const plan = planBatchRestaurants(
      [
        { ...batch, restaurantIds: undefined },
        { ...batch, id: "b-up", status: "closed", shoppingDate: "2026-12-30", restaurantIds: undefined },
        { ...batch, id: "b-old", status: "closed", shoppingDate: "2026-11-01", restaurantIds: undefined },
        { ...batch, id: "b-done", status: "completed", restaurantIds: undefined },
        { ...batch, id: "b-set", restaurantIds: ["r-macan"] },
      ],
      restos,
      "2026-12-06",
    );
    assert.deepEqual(plan.updates.map((u) => [u.id, u.restaurantIds]), [["b1", ["r-macan", "r-tunggal"]], ["b-up", ["r-macan", "r-tunggal"]]]);
    assert.deepEqual(plan.skipped.map((s) => s.id), ["b-old", "b-done", "b-set"]);
  });

  it("fee Roti Macan dikoreksi ke Rp10.000/pcs, resto di luar aturan cuma dilaporkan", () => {
    const rest = [
      { ...macan, feeRule: { amount: 15000, unit: "pcs" }, bundleFee: 35000 } as Restaurant,
      { id: "r-baru", name: "Resto Baru", isAvailable: true, feeRule: { amount: 15000, unit: "pcs" } } as Restaurant,
    ];
    const prods = [
      product({ jastipFee: 15000, feeUnit: "pcs" }),
      product({ id: "p-b", isBundle: true, jastipFee: 35000, feeUnit: "bundling" }),
      product({ id: "p-x", restaurantId: "r-baru", jastipFee: 15000, feeUnit: "pcs" }),
    ];
    const plan = planFeeFixes(rest, prods);
    assert.deepEqual(plan.restaurants.map((r) => [r.id, r.patch]), [["r-macan", { feeRule: { amount: 10000, unit: "pcs" } }]]);
    assert.deepEqual(plan.products.map((p) => [p.id, p.patch]), [["p1", { jastipFee: 10000, feeUnit: "pcs" }]]);
    assert.deepEqual(plan.unknownRestaurants.map((u) => u.id), ["r-baru"]);
  });
});

describe("label ketersediaan admin dan customer dari fungsi yang sama", () => {
  it("batchIds lama gak dipakai: resto ikut batch berarti menu tersedia", () => {
    const view = productAvailabilityView(product({ batchIds: ["b-lama"] }), macan, [batch], false);
    assert.equal(view.availability, "available");
    assert.equal(view.label, "Ikut Weekend Hunt · belanja Sab, 19 Des");
    assert.equal(view.canBuy, true);
  });

  it("resto di luar batch: Batch berikutnya, kecuali order dadakan dibuka", () => {
    assert.equal(productAvailabilityView(product({ restaurantId: "r-merak" }), merak, [batch], false).availability, "next");
    const flex = productAvailabilityView(product({ restaurantId: "r-merak" }), merak, [batch], true);
    assert.equal(flex.availability, "available");
    assert.equal(flex.label, "Bisa order dadakan");
  });

  it("batch lewat deadline tapi masih open tetap tersedia", () => {
    const view = productAvailabilityView(product(), macan, [{ ...batch, deadline: "2020-01-01T00:00" }], false);
    assert.equal(view.availability, "available");
    assert.equal(view.canBuy, true);
  });

  it("menu habis atau resto tutup", () => {
    assert.equal(productAvailabilityView(product({ stock: "sold-out" }), macan, [batch], true).label, "Lagi habis");
    assert.equal(productAvailabilityView(product(), { ...macan, isAvailable: false }, [batch], true).label, "Resto lagi tutup");
  });
});
