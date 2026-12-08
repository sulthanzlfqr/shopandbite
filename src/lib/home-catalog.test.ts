import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { getAvailability } from "./availability";
import { productAvailableInBatch } from "./batch-availability";
import { applyFees } from "./fees";
import { categoryStats } from "./food-categories";
import { homeCatalog, homeProduct } from "./home-catalog";
import { BATCHES, PRODUCTS, RESTAURANTS } from "./mock-data";
import { parsePaymentSettings } from "./payment-settings";
import type { CatalogData } from "./catalog-data";
import type { Product } from "./types";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const heavy: Product = {
  ...PRODUCTS[0],
  description: "Roti lembut dengan isian melimpah ".repeat(10),
  image: "https://cdn.example.com/menu/very-long-image-path-for-product.jpg",
  imageCrop: { originalUrl: "https://cdn.example.com/menu/original.jpg", area: { x: 10, y: 20, width: 300, height: 300 }, zoom: 1.4, rotation: 0 },
  modifiers: [{ id: "level", name: "Level", required: true, multi: false, options: [{ id: "1", name: "Level 1", price: 0 }, { id: "2", name: "Level 2", price: 2000 }] }],
  unit: "per box",
  position: 3,
};

const catalog: CatalogData = {
  restaurants: RESTAURANTS,
  products: PRODUCTS.map((p, i) => (i === 0 ? heavy : p)),
  batches: BATCHES,
  paymentSettings: parsePaymentSettings({}),
};

describe("homeProduct", () => {
  it("buang deskripsi, gambar, crop, varian, unit, posisi", () => {
    const p = homeProduct(heavy);
    assert.equal(p.description, "");
    assert.equal(p.image, "");
    for (const key of ["imageCrop", "modifiers", "unit", "position"] as const) assert.equal(key in p, false);
    assert.equal(p.name, heavy.name);
    assert.equal(p.price, heavy.price);
  });

  it("data produk beranda lebih kecil", () => {
    const full = JSON.stringify(catalog.products).length;
    const slim = JSON.stringify(homeCatalog(catalog).products).length;
    assert.ok(slim < full * 0.8, `${slim} vs ${full}`);
  });

  it("hasil kategori, ketersediaan, ongkir, jumlah menu batch tetap sama", () => {
    const slim = homeCatalog(catalog);
    assert.deepEqual(categoryStats(slim.restaurants, slim.products), categoryStats(catalog.restaurants, catalog.products));
    const feesFull = applyFees(catalog.products, catalog.restaurants);
    const feesSlim = applyFees(slim.products, slim.restaurants);
    assert.deepEqual(feesSlim.map((p) => [p.id, p.jastipFee, p.feeUnit]), feesFull.map((p) => [p.id, p.jastipFee, p.feeUnit]));
    for (const r of catalog.restaurants) {
      for (const b of catalog.batches) {
        const count = (list: Product[]) => list.filter((p) => p.restaurantId === r.id && productAvailableInBatch(p, r, b)).length;
        assert.equal(count(slim.products), count(catalog.products));
      }
    }
    for (const [i, p] of catalog.products.entries()) {
      const r = catalog.restaurants.find((x) => x.id === p.restaurantId);
      assert.equal(getAvailability(slim.products[i], catalog.batches, undefined, r, true), getAvailability(p, catalog.batches, undefined, r, true));
      assert.equal(slim.products[i].popular ?? false, p.popular ?? false);
    }
  });

  it("beranda kirim katalog yang sudah dirampingkan dan tanpa Menu andalan", () => {
    assert.match(read("src/app/(shop)/page.tsx"), /data=\{homeCatalog\(catalog\)\}/);
    const home = read("src/components/shop/home-page.tsx");
    assert.doesNotMatch(home, /Menu andalan|MenuItemCard|layout="tile"/);
  });
});
