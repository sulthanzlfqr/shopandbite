import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PRODUCTS, RESTAURANTS } from "./menu-data";
import { priceOrder } from "./order-pricing";
import type { Product, Restaurant } from "./types";

const find = (restaurantId: string, name: string) => PRODUCTS.find((p) => p.restaurantId === restaurantId && p.name === name)!;

function catalog(products: Product[], restaurants: Restaurant[] = RESTAURANTS) {
  return { products: new Map(products.map((p) => [p.id, p])), restaurants: new Map(restaurants.map((r) => [r.id, r])) };
}

describe("validasi ulang order di server", () => {
  it("fee dihitung ulang dari data resto, bukan dari nilai fee di produk/client", () => {
    const tampered = { ...find("r-roti-macan", "Choco Quake"), jastipFee: 1 };
    const { products, restaurants } = catalog([tampered]);
    const res = priceOrder([{ productId: tampered.id, qty: 2 }], products, restaurants);
    assert.ok(!("error" in res));
    assert.equal(res.items[0].jastipFee, 35000);
    assert.equal(res.items[0].feeUnit, "bundling");
    assert.equal(res.jastipTotal, 70000);
    assert.equal(res.subtotal, tampered.price * 2);
  });

  it("snapshot fee per item nyimpen nominal dan satuan", () => {
    const bolu = find("r-tji-laki-9", "Bolu Pisang Keju");
    const kopi = find("r-tji-laki-9", "Es Kopi Tji Laki");
    const { products, restaurants } = catalog([bolu, kopi]);
    const res = priceOrder(
      [
        { productId: bolu.id, qty: 1 },
        { productId: kopi.id, qty: 3 },
      ],
      products,
      restaurants,
    );
    assert.ok(!("error" in res));
    assert.deepEqual(
      res.items.map((i) => [i.jastipFee, i.feeUnit, i.qty]),
      [
        [20000, "box", 1],
        [5000, "cup", 3],
      ],
    );
    assert.equal(res.jastipTotal, 35000);
  });

  it("nolak Roti Merak di bawah 3 pcs", () => {
    const keju = find("r-roti-merak", "Roti Merak Keju");
    const { products, restaurants } = catalog([keju]);
    const res = priceOrder([{ productId: keju.id, qty: 2 }], products, restaurants);
    assert.ok("error" in res);
    assert.match(res.error, /Roti Merak minimal 3 pcs/);
  });

  it("nolak Subur Jaya pakai box kalau bukan kelipatan 6", () => {
    const gula = find("r-subur-jaya", "Donat Gula");
    const { products, restaurants } = catalog([gula]);
    const res = priceOrder([{ productId: gula.id, qty: 8 }], products, restaurants, ["r-subur-jaya"]);
    assert.ok("error" in res);
    assert.match(res.error, /kelipatan 6/);
  });

  it("nerima Subur Jaya pakai box kelipatan 6 dan nyimpen pilihan box", () => {
    const gula = find("r-subur-jaya", "Donat Gula");
    const { products, restaurants } = catalog([gula]);
    const res = priceOrder([{ productId: gula.id, qty: 12 }], products, restaurants, ["r-subur-jaya", "r-roti-merak", "r-tidak-ada"]);
    assert.ok(!("error" in res));
    assert.deepEqual(res.boxRestaurantIds, ["r-subur-jaya"]);
    assert.equal(res.jastipTotal, 120000);
  });

  it("aturan dicek dari data resto terbaru di server", () => {
    const keju = find("r-roti-merak", "Roti Merak Keju");
    const relaxed = RESTAURANTS.map((r) => (r.id === "r-roti-merak" ? { ...r, feeRule: { amount: 15000, unit: "pcs" as const } } : r));
    const { products, restaurants } = catalog([keju], relaxed);
    const res = priceOrder([{ productId: keju.id, qty: 1 }], products, restaurants);
    assert.ok(!("error" in res));
  });

  it("nolak produk yang gak ada", () => {
    const { products, restaurants } = catalog([]);
    const res = priceOrder([{ productId: "x", qty: 1 }], products, restaurants);
    assert.ok("error" in res);
  });
});
