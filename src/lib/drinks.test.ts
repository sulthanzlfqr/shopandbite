import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DRINK_CATALOG, ES_GROUP, drinkModifiers, normalizeName, planDrinks } from "./migrations/drinks";
import { DRINK_GROUPS } from "./migrations/tji-laki-antri";
import { cartTotals } from "./cart-check";
import { needsModifiers } from "./modifiers";
import type { Product } from "./types";

const restaurants = [
  { id: "merak", name: "Roti Merak" },
  { id: "tjilaki", name: "Tji Laki 9" },
  { id: "tahu", name: "Tahu Priangan" },
];
const batches = [
  { id: "b-open", status: "open", number: 7, name: "Minggu", restaurantIds: ["merak"] },
  { id: "b-old", status: "completed", number: 6, name: "Lama", restaurantIds: [] },
];

describe("planDrinks", () => {
  it("mengaktifkan minuman lama, set isDrink, fee, buka exclusion batch aktif", () => {
    const plan = planDrinks(restaurants, [
      { id: "p1", restaurantId: "tjilaki", name: "Hojicha Susu (P/D)", price: 25000, isAvailable: false, category: "Minuman", excludedBatchIds: ["b-open", "b-old"], jastipFee: 10000, feeUnit: "pcs" },
    ], batches);
    const change = plan.activate.find((c) => c.id === "p1")!;
    assert.equal(change.patch.isAvailable, true);
    assert.equal(change.patch.isDrink, true);
    assert.equal(change.patch.jastipFee, 5000);
    assert.equal(change.patch.feeUnit, "cup");
    assert.deepEqual(change.patch.excludedBatchIds, ["b-old"]);
    assert.deepEqual(change.patch.modifiers, DRINK_GROUPS);
    assert.ok(!plan.create.some((c) => normalizeName(c.name) === "hojicha susu"));
  });

  it("gak bikin duplikat, cocokkan nama tanpa (P/D) dan coklat/cokelat", () => {
    const plan = planDrinks(restaurants, [
      { id: "x", restaurantId: "merak", name: "Susu Merak Coklat", price: 29000, isDrink: true, jastipFee: 5000, feeUnit: "cup" },
    ], batches);
    assert.ok(!plan.create.some((c) => c.name === "Susu Merak Cokelat"));
    assert.equal(plan.create.filter((c) => c.restaurant === "Roti Merak").length, DRINK_CATALOG[0].drinks.length - 1);
  });

  it("produk baru: fee Rp5.000/cup, kategori Minuman, modifier sesuai suhu", () => {
    const plan = planDrinks(restaurants, [], batches);
    const latte = plan.create.find((c) => c.restaurant === "Roti Merak" && c.name === "Latte")!;
    assert.equal(latte.data.jastipFee, 5000);
    assert.equal(latte.data.feeUnit, "cup");
    assert.equal(latte.data.isDrink, true);
    assert.equal(latte.data.category, "Minuman Kopi");
    assert.deepEqual(plan.categories.find((c) => c.id === "merak")!.add, ["Minuman Susu", "Minuman Kopi", "Teh Susu", "Kombucha"]);
    assert.deepEqual(latte.data.modifiers, DRINK_GROUPS);
    const es = plan.create.find((c) => c.name === "Es Kopi Tji Laki")!;
    assert.deepEqual(es.data.modifiers, [ES_GROUP]);
    const hot = plan.create.find((c) => c.name === "Hot Cappuccino")!;
    assert.deepEqual(hot.data.modifiers, []);
    assert.deepEqual(plan.missingRestaurants, ["Brownies Tjihapit", "Donat Subur Jaya"]);
  });

  it("Tahu Priangan cuma diaktifkan dan dilaporkan, gak ada produk baru", () => {
    const plan = planDrinks(restaurants, [
      { id: "t1", restaurantId: "tahu", name: "Es Teh Manis", price: 8000, isAvailable: false, category: "Minuman" },
      { id: "t2", restaurantId: "tahu", name: "Tahu Isi", price: 20000, category: "Makanan" },
    ], batches);
    assert.ok(!plan.create.some((c) => c.restaurant === "Tahu Priangan"));
    assert.deepEqual(plan.reported[0].drinks.map((x) => x.id), ["t1"]);
    assert.equal(plan.activate.find((c) => c.id === "t1")!.patch.isAvailable, true);
    assert.ok(plan.batches[0].addRestaurantIds.includes("tahu"));
    assert.ok(plan.batches[0].addRestaurantIds.includes("tjilaki"));
    assert.ok(!plan.batches.some((b) => b.id === "b-old"));
  });

  it("harga beda cuma dilaporkan, nama mirip minuman tanpa kategori jadi suspect", () => {
    const plan = planDrinks(restaurants, [
      { id: "m1", restaurantId: "merak", name: "Latte (Hot/Ice)", price: 33000, isDrink: true, jastipFee: 5000, feeUnit: "cup", modifiers: DRINK_GROUPS },
      { id: "m2", restaurantId: "merak", name: "Roti Kopi", price: 15000, category: "Roti" },
    ], batches);
    assert.deepEqual(plan.priceDiffs.map((p) => [p.id, p.current, p.catalog]), [["m1", 33000, 35000]]);
    assert.ok(!plan.activate.some((c) => c.id === "m1"));
    assert.deepEqual(plan.suspects.map((s) => s.id), ["m2"]);
  });
});

describe("fee minuman dengan modifier", () => {
  it("modifier Suhu/Es gratis, fee Rp5.000 per cup, Es wajib cuma kalau Dingin", () => {
    const product = { id: "l", price: 25000, jastipFee: 5000, feeUnit: "cup", isDrink: true, modifiers: drinkModifiers("both") } as unknown as Product;
    const totals = cartTotals([{ product, qty: 2, modifiers: { suhu: ["dingin"], es: ["less-ice"] } }]);
    assert.equal(totals.subtotal, 50000);
    assert.equal(totals.jastip, 10000);
    assert.equal(needsModifiers(product.modifiers, { suhu: ["panas"] }), false);
    assert.equal(needsModifiers(product.modifiers, { suhu: ["dingin"] }), true);
    assert.equal(needsModifiers(product.modifiers, {}), true);
  });
});
