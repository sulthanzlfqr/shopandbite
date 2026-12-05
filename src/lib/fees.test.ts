import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartRuleIssues } from "./cart-check";
import { applyFees, checkRestaurantRules, feeLabel, resolveFee } from "./fees";
import { PRODUCTS, RESTAURANTS } from "./menu-data";
import type { Product, Restaurant } from "./types";

const resto = (id: string) => RESTAURANTS.find((r) => r.id === id)!;
const product = (restaurantId: string, name: string) => PRODUCTS.find((p) => p.restaurantId === restaurantId && p.name === name)!;
const feeOf = (restaurantId: string, name: string) => {
  const p = product(restaurantId, name);
  const f = resolveFee(p, resto(restaurantId));
  return `${f.amount}/${f.unit}`;
};

describe("fee per resto", () => {
  it("pakai fee default resto sesuai satuan", () => {
    assert.equal(feeOf("r-roti-macan", "Parmesan Choco"), "10000/pcs");
    assert.equal(feeOf("r-roti-merak", "Roti Merak Keju"), "15000/pcs");
    assert.equal(feeOf("r-puln", "Kataifi Rolls · Personal"), "35000/box");
    assert.equal(feeOf("r-puln", "Kataifi Rolls · Sharing"), "35000/box");
    assert.equal(feeOf("r-sepotong-warisan", "Kue Warisan Original"), "20000/box");
    assert.equal(feeOf("r-subur-jaya", "Donat Gula"), "10000/pcs");
    assert.equal(feeOf("r-bolen-tjihapit", "Bolen Krim Keju"), "20000/box");
    assert.equal(feeOf("r-brownies-tjihapit", "Brownies Original · Whole"), "20000/box");
    assert.equal(feeOf("r-brownies-tjihapit", "Brownies Original · Slice"), "20000/box");
    assert.equal(feeOf("r-batagor-kahuripan", "Batagor Kering"), "20000/box");
    assert.equal(feeOf("r-tahu-priangan", "Tahu Goreng Polos"), "10000/pcs");
    assert.equal(feeOf("r-bolu-bakar-tunggal", "Bolu Bakar Keju"), "20000/box");
    assert.equal(feeOf("r-rochi", "Rochi Peanut"), "10000/roti");
    assert.equal(feeOf("r-salt", "Saltbread Plain"), "10000/pcs");
  });

  it("produk bundling Roti Macan pakai fee bundling", () => {
    for (const name of ["All in Cage", "Lab's Fave", "Cranberry Roar", "Choco Quake", "Flaky Trio", "Salt Bread Hunter (4)", "Salt Bread Hunter (6)"]) {
      assert.equal(product("r-roti-macan", name).isBundle, true, name);
      assert.equal(feeOf("r-roti-macan", name), "35000/bundling", name);
    }
  });

  it("minuman Tji Laki 9 pakai fee per cup dan ikut batch", () => {
    assert.equal(feeOf("r-tji-laki-9", "Bolu Pisang Keju"), "20000/box");
    assert.equal(feeOf("r-tji-laki-9", "Matcha Susu"), "5000/cup");
    assert.ok(product("r-tji-laki-9", "Matcha Susu").batchIds.length > 0);
  });

  it("minuman Roti Merak, Brownies, dan Tahu Priangan gak ikut jastip", () => {
    assert.deepEqual(product("r-roti-merak", "Susu Merak Original").batchIds, []);
    assert.deepEqual(product("r-brownies-tjihapit", "Matcha Latte").batchIds, []);
    assert.deepEqual(product("r-tahu-priangan", "Air Mineral").batchIds, []);
  });

  it("override produk menang dari aturan resto", () => {
    const p = { ...product("r-roti-macan", "Choco Quake"), feeOverride: { amount: 12000, unit: "box" as const } };
    assert.deepEqual(resolveFee(p, resto("r-roti-macan")), { amount: 12000, unit: "box", source: "product" });
  });

  it("resto tanpa feeRule tetap pakai fee lama produk", () => {
    const p = { isBundle: false, isDrink: false, jastipFee: 7000 };
    assert.deepEqual(resolveFee(p, {}), { amount: 7000, unit: "pcs", source: "legacy" });
  });

  it("applyFees ngikutin perubahan fee resto", () => {
    const r: Restaurant = { ...resto("r-puln"), feeRule: { amount: 40000, unit: "box" } };
    const [p] = applyFees([product("r-puln", "Kataifi Rolls · Personal")], [r]);
    assert.equal(p.jastipFee, 40000);
    assert.equal(feeLabel(p), "Fee jastip Rp40.000/box");
  });
});

const line = (p: Product, qty: number) => ({ product: p, qty, restaurant: resto(p.restaurantId) });

describe("aturan minQty Roti Merak", () => {
  const keju = product("r-roti-merak", "Roti Merak Keju");
  const coklat = product("r-roti-merak", "Roti Merak Cokelat Keju");

  it("kurang dari 3 pcs diblokir", () => {
    const issues = cartRuleIssues([line(keju, 1), line(coklat, 1)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].kind, "min-qty");
    assert.match(issues[0].message, /Roti Merak minimal 3 pcs ya/);
  });

  it("total 3 pcs dari beberapa varian lolos", () => {
    assert.deepEqual(cartRuleIssues([line(keju, 2), line(coklat, 1)]), []);
  });

  it("resto lain gak ikut dihitung", () => {
    const donat = product("r-subur-jaya", "Donat Gula");
    const issues = cartRuleIssues([line(keju, 2), line(donat, 5)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].qty, 2);
  });
});

describe("aturan boxMultiple Subur Jaya", () => {
  const gula = product("r-subur-jaya", "Donat Gula");
  const keju = product("r-subur-jaya", "Donat Keju");

  it("tanpa box bebas jumlahnya", () => {
    assert.deepEqual(cartRuleIssues([line(gula, 7)]), []);
  });

  it("pakai box harus kelipatan 6", () => {
    const issues = cartRuleIssues([line(gula, 4), line(keju, 3)], ["r-subur-jaya"]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].kind, "box-multiple");
    assert.equal(issues[0].qty, 7);
  });

  it("pakai box dengan 6 atau 12 pcs lolos", () => {
    assert.deepEqual(cartRuleIssues([line(gula, 3), line(keju, 3)], ["r-subur-jaya"]), []);
    assert.deepEqual(cartRuleIssues([line(gula, 12)], ["r-subur-jaya"]), []);
  });

  it("pilihan box di resto tanpa boxMultiple diabaikan", () => {
    const merak = product("r-roti-merak", "Roti Merak Keju");
    assert.deepEqual(checkRestaurantRules([{ restaurantId: merak.restaurantId, qty: 4 }], new Map([[merak.restaurantId, resto(merak.restaurantId)]]), [merak.restaurantId]), []);
  });
});
