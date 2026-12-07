import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { includeAllMessage, planIncludeAll } from "./batch-include";
import { productListedInBatch } from "./batch-availability";

const restaurants = [
  { id: "r1", isAvailable: true },
  { id: "r2", isAvailable: true },
  { id: "r3", isAvailable: false },
];
const products = [
  { id: "p1", restaurantId: "r1", isAvailable: true, excludedBatchIds: ["b1", "b2"] },
  { id: "p2", restaurantId: "r1", isAvailable: true },
  { id: "p3", restaurantId: "r2", isAvailable: false, excludedBatchIds: ["b1"] },
  { id: "p4", restaurantId: "r3", isAvailable: true },
  { id: "p5", restaurantId: "r2", isAvailable: true, excludedBatchIds: ["b2"] },
];

describe("masukkan semua resto & menu aktif", () => {
  it("restaurantIds jadi semua resto aktif dan id batch dihapus dari excludedBatchIds menu aktif", () => {
    const plan = planIncludeAll("b1", restaurants, products);
    assert.deepEqual(plan.restaurantIds, ["r1", "r2"]);
    assert.deepEqual(plan.unexclude, ["p1"]);
    assert.equal(plan.restaurantCount, 2);
    assert.equal(plan.productCount, 3);
  });

  it("setelah diterapkan semua menu aktif dari resto aktif masuk batch", () => {
    const plan = planIncludeAll("b1", restaurants, products);
    const batch = { id: "b1", restaurantIds: plan.restaurantIds };
    const after = products.map((p) => (plan.unexclude.includes(p.id) ? { ...p, excludedBatchIds: p.excludedBatchIds?.filter((x) => x !== "b1") } : p));
    const listed = after.filter((p) => p.isAvailable && productListedInBatch(p, batch)).map((p) => p.id);
    assert.deepEqual(listed, ["p1", "p2", "p5"]);
    assert.deepEqual(after[0].excludedBatchIds, ["b2"]);
  });

  it("pesan toast", () => {
    assert.equal(includeAllMessage({ restaurantCount: 2, productCount: 3 }, "Weekend Hunt"), "2 resto dan 3 menu masuk batch Weekend Hunt");
  });
});
