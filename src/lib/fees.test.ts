import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartRuleIssues, checkRestaurantRules } from "./cart-check";
import { applyFees, feeLabel, feeRuleSummary, resolveFee } from "./fees";
import { PRODUCTS, RESTAURANTS } from "./menu-data";
import type { Product, Restaurant } from "./types";

const resto = (id: string) => RESTAURANTS.find((r) => r.id === id)!;
const product = (restaurantId: string, name: string) => {
  const p = PRODUCTS.find((x) => x.restaurantId === restaurantId && x.name === name);
  if (!p) throw new Error(`menu not found: ${name}`);
  return p;
};
const feeOf = (restaurantId: string, name: string) => {
  const f = resolveFee(product(restaurantId, name), resto(restaurantId));
  return `${f.amount}/${f.unit}`;
};

describe("fee per resto", () => {
  it("pakai fee resto sesuai satuan", () => {
    assert.equal(feeOf("r-roti-macan", "Parmesan Choco"), "10000/pcs");
    assert.equal(feeOf("r-roti-merak", "Roti Merak Keju"), "15000/pcs");
    assert.equal(feeOf("r-puln", "Kataifi Rolls · Personal"), "35000/box");
    assert.equal(feeOf("r-tji-laki-9", "Bolu Pisang Keju"), "20000/box");
    assert.equal(feeOf("r-sepotong-warisan", "Kue Warisan Original"), "20000/box");
    assert.equal(feeOf("r-subur-jaya", "Donat Gula"), "10000/pcs");
    assert.equal(feeOf("r-bolen-tjihapit", "Bolen Krim Keju"), "20000/box");
    assert.equal(feeOf("r-brownies-tjihapit", "Brownies Original · Whole"), "20000/box");
    assert.equal(feeOf("r-brownies-tjihapit", "Brownies Original · Slice"), "20000/box");
    assert.equal(feeOf("r-tahu-priangan", "Tahu Goreng Polos"), "10000/pcs");
    assert.equal(feeOf("r-bolu-bakar-tunggal", "Bolu Bakar Keju"), "20000/box");
    assert.equal(feeOf("r-rochi", "Rochi Peanut"), "10000/roti");
    assert.equal(feeOf("r-salt", "Saltbread Plain"), "10000/pcs");
  });

  it("Batagor Kahuripan pakai fee per porsi", () => {
    assert.equal(feeOf("r-batagor-kahuripan", "Batagor Kering"), "20000/porsi");
    assert.equal(feeLabel(product("r-batagor-kahuripan", "Batagor Kering")), "Biaya jasa Rp20.000/porsi");
  });

  it("produk bundling Roti Macan pakai fee bundling resto", () => {
    for (const name of ["All in Cage", "Lab's Fave", "Cranberry Roar", "Choco Quake", "Flaky Trio", "Salt Bread Hunter (4)", "Salt Bread Hunter (6)"]) {
      assert.equal(product("r-roti-macan", name).isBundle, true, name);
      assert.equal(feeOf("r-roti-macan", name), "35000/bundling", name);
    }
  });

  it("produk bundle di resto tanpa fee bundling balik ke fee resto", () => {
    const p = { ...product("r-puln", "Kataifi Rolls · Personal"), isBundle: true };
    assert.deepEqual(resolveFee(p, resto("r-puln")), { amount: 35000, unit: "box", source: "restaurant" });
  });

  it("minuman tanpa grup biaya jasa pakai default Rp5.000/cup dan ikut batch", () => {
    const drinks = PRODUCTS.filter((p) => p.isDrink);
    assert.ok(drinks.length > 30);
    for (const restaurantId of ["r-roti-merak", "r-tji-laki-9", "r-tahu-priangan", "r-brownies-tjihapit"]) {
      assert.ok(drinks.some((d) => d.restaurantId === restaurantId), restaurantId);
    }
    for (const d of drinks) {
      const f = resolveFee(d, resto(d.restaurantId));
      assert.equal(`${f.amount}/${f.unit}`, "5000/cup", d.name);
    }
  });

  it("minuman ikut biaya minuman dari settings, dan grup biaya jasa menang dari aturan minuman", () => {
    const d = product("r-tji-laki-9", "Matcha Susu");
    assert.equal(resolveFee(d, resto("r-tji-laki-9"), { drinkFee: 8000 }).amount, 8000);
    const r: Restaurant = { ...resto("r-tji-laki-9"), feeGroups: [{ id: "cup", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] }] };
    assert.equal(resolveFee({ ...d, feeGroupId: "cup" }, r).amount, 15000);
    assert.equal(resolveFee({ ...d, feeGroupId: "cup" }, r, { groupQty: 4 }).amount, 10000);
  });


  it("override produk menang dari minuman, bundling, dan resto", () => {
    const bundle = { ...product("r-roti-macan", "Choco Quake"), feeOverride: { amount: 12000, unit: "box" as const } };
    assert.deepEqual(resolveFee(bundle, resto("r-roti-macan")), { amount: 12000, unit: "box", source: "product" });
    const drink = { ...product("r-roti-merak", "Susu Merak Original"), feeOverride: { amount: 3000, unit: "cup" as const } };
    assert.deepEqual(resolveFee(drink, resto("r-roti-merak")), { amount: 3000, unit: "cup", source: "product" });
  });

  it("minuman yang ditandai bundle tetap fee minuman", () => {
    const p = { ...product("r-tji-laki-9", "Matcha Susu"), isBundle: true };
    assert.deepEqual(resolveFee(p, resto("r-tji-laki-9")), { amount: 5000, unit: "cup", source: "drink" });
  });

  it("resto tanpa feeRule tetap pakai fee lama produk", () => {
    assert.deepEqual(resolveFee({ isBundle: false, isDrink: false, jastipFee: 7000 }, {}), { amount: 7000, unit: "pcs", source: "legacy" });
  });

  it("applyFees ngikutin perubahan fee resto", () => {
    const r: Restaurant = { ...resto("r-puln"), feeRule: { amount: 40000, unit: "box" } };
    const [p] = applyFees([product("r-puln", "Kataifi Rolls · Personal")], [r]);
    assert.equal(p.jastipFee, 40000);
    assert.equal(feeLabel(p), "Biaya jasa Rp40.000/box");
  });

  it("ringkasan fee resto nyebut bundling dan minuman", () => {
    assert.equal(feeRuleSummary(resto("r-roti-macan")), "Biaya jasa Rp10.000/pcs · bundling Rp35.000/bundling");
    assert.equal(feeRuleSummary(resto("r-roti-merak"), { hasDrinks: true }), "Biaya jasa Rp15.000/pcs · minuman Rp5.000/cup · minimal 3 pcs per order");
  });
});

const line = (p: Product, qty: number) => ({ product: p, qty, restaurant: resto(p.restaurantId) });

describe("aturan minQty Roti Merak", () => {
  const keju = product("r-roti-merak", "Roti Merak Keju");
  const coklat = product("r-roti-merak", "Roti Merak Cokelat Keju");
  const krim = product("r-roti-merak", "Krim Keju");
  const susu = product("r-roti-merak", "Susu Merak Original");

  it("kurang dari 3 pcs diblokir dengan pesan yang jelas", () => {
    const issues = cartRuleIssues([line(keju, 1), line(coklat, 1)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].kind, "min-qty");
    assert.match(issues[0].message, /Roti Merak minimal 3 pcs ya$/);
  });

  it("roti dan krim dihitung bareng", () => {
    assert.deepEqual(cartRuleIssues([line(keju, 2), line(krim, 1)]), []);
  });

  it("minuman gak dihitung ke minimal pcs", () => {
    const issues = cartRuleIssues([line(keju, 2), line(susu, 5)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].qty, 2);
  });

  it("cuma beli minuman Roti Merak tetap kena minimal roti", () => {
    const issues = cartRuleIssues([line(susu, 2)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].qty, 0);
  });

  it("resto lain gak ikut dihitung", () => {
    const donat = product("r-subur-jaya", "Donat Gula");
    const issues = cartRuleIssues([line(keju, 2), line(donat, 5)]);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].qty, 2);
  });
});

describe("aturan boxMultiple Donat Subur Jaya", () => {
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
