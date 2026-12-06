import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartTotals } from "./cart-check";
import { PRODUCTS, RESTAURANTS } from "./menu-data";
import { priceOrder } from "./order-pricing";
import type { Product, Restaurant } from "./types";

const find = (restaurantId: string, name: string) => PRODUCTS.find((p) => p.restaurantId === restaurantId && p.name === name)!;

function catalog(products: Product[], restaurants: Restaurant[] = RESTAURANTS) {
  return { products: new Map(products.map((p) => [p.id, p])), restaurants: new Map(restaurants.map((r) => [r.id, r])) };
}

describe("validasi ulang order di server", () => {
  it("total = harga + fee, tanpa ongkir", () => {
    const keju = find("r-bolu-bakar-tunggal", "Bolu Bakar Keju");
    const batagor = find("r-batagor-kahuripan", "Batagor Kering");
    const { products, restaurants } = catalog([keju, batagor]);
    const res = priceOrder(
      [
        { productId: keju.id, qty: 1 },
        { productId: batagor.id, qty: 2 },
      ],
      products,
      restaurants,
    );
    assert.ok(!("error" in res));
    assert.equal(res.subtotal, keju.price + batagor.price * 2);
    assert.equal(res.jastipTotal, 20000 + 20000 * 2);
    assert.equal(res.deliveryFee, 0);
    assert.equal(res.total, res.subtotal + res.jastipTotal);
  });

  it("total keranjang di client sama dengan server", () => {
    const keju = find("r-bolu-bakar-tunggal", "Bolu Bakar Keju");
    const kopi = find("r-tji-laki-9", "Es Kopi Tji Laki");
    const totals = cartTotals([
      { product: keju, qty: 2 },
      { product: kopi, qty: 1 },
    ]);
    const { products, restaurants } = catalog([keju, kopi]);
    const res = priceOrder(
      [
        { productId: keju.id, qty: 2 },
        { productId: kopi.id, qty: 1 },
      ],
      products,
      restaurants,
    );
    assert.ok(!("error" in res));
    assert.equal(totals.total, res.total);
  });

  it("fee dihitung ulang dari data resto, bukan dari nilai fee di produk/client", () => {
    const tampered = { ...find("r-roti-macan", "Choco Quake"), jastipFee: 1 };
    const { products, restaurants } = catalog([tampered]);
    const res = priceOrder([{ productId: tampered.id, qty: 2 }], products, restaurants);
    assert.ok(!("error" in res));
    assert.equal(res.items[0].jastipFee, 35000);
    assert.equal(res.items[0].feeUnit, "bundling");
    assert.equal(res.jastipTotal, 70000);
  });

  it("snapshot fee per item nyimpen nominal dan satuan, termasuk minuman", () => {
    const bolu = find("r-tji-laki-9", "Bolu Pisang Keju");
    const kopi = find("r-tji-laki-9", "Es Kopi Tji Laki");
    const batagor = find("r-batagor-kahuripan", "Batagor Kuah");
    const { products, restaurants } = catalog([bolu, kopi, batagor]);
    const res = priceOrder(
      [
        { productId: bolu.id, qty: 1 },
        { productId: kopi.id, qty: 3 },
        { productId: batagor.id, qty: 1 },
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
        [20000, "porsi", 1],
      ],
    );
  });

  it("nolak Roti Merak di bawah 3 pcs, minuman gak dihitung", () => {
    const keju = find("r-roti-merak", "Roti Merak Keju");
    const susu = find("r-roti-merak", "Susu Merak Original");
    const { products, restaurants } = catalog([keju, susu]);
    const res = priceOrder(
      [
        { productId: keju.id, qty: 2 },
        { productId: susu.id, qty: 4 },
      ],
      products,
      restaurants,
    );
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

  it("nolak produk yang gak ada", () => {
    const { products, restaurants } = catalog([]);
    const res = priceOrder([{ productId: "x", qty: 1 }], products, restaurants);
    assert.ok("error" in res);
  });
});
