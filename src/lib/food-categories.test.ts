import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { categoryCountLabel, categoryHref, categoryStats, parseCategoryParam, productCategories, restaurantIdsInCategory, visibleCategories } from "./food-categories";
import { planProductCategories } from "./migrations/product-categories";
import type { FoodCategory, Product, Restaurant } from "./types";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

function resto(id: string, category: FoodCategory, extra: Partial<Restaurant> = {}) {
  return { id, category, isAvailable: true, ...extra } as Restaurant;
}
function menu(id: string, restaurantId: string, extra: Partial<Product> = {}) {
  return { id, restaurantId, category: "Signature", isAvailable: true, ...extra } as Product;
}

const restaurants = [
  resto("bakery", "Roti & Bakery"),
  resto("cafe", "Dessert"),
  resto("tutup", "Dessert", { isAvailable: false }),
  resto("hits", "Snack", { viral: true }),
];
const products = [
  menu("b1", "bakery"),
  menu("b2", "bakery", { isDrink: true, category: "Minuman Khas" }),
  menu("c1", "cafe"),
  menu("c2", "cafe", { category: "Minuman" }),
  menu("c3", "cafe", { category: "Minuman Kopi", isAvailable: false }),
  menu("c4", "cafe", { viral: true }),
  menu("c5", "cafe", { isDemo: true }),
  menu("t1", "tutup", { isDrink: true }),
  menu("h1", "hits"),
  menu("x1", "hilang"),
];

describe("hitungan kategori beranda dari menu aktif", () => {
  const stats = categoryStats(restaurants, products);

  it("resto nonaktif, menu nonaktif, menu demo, dan menu tanpa resto gak dihitung", () => {
    assert.deepEqual(stats.Dessert, { restaurants: 1, menus: 2 });
    assert.deepEqual(stats["Roti & Bakery"], { restaurants: 1, menus: 1 });
  });

  it("minuman dihitung dari isDrink atau seksi menu Minuman, walau kategori utama resto bukan Minuman", () => {
    assert.deepEqual(stats.Minuman, { restaurants: 2, menus: 2 });
  });

  it("viral dihitung dari menu yang ditandai viral dan semua menu resto yang ditandai viral", () => {
    assert.deepEqual(stats["Viral Food"], { restaurants: 2, menus: 2 });
    assert.deepEqual(productCategories(menu("c4", "cafe", { viral: true }), restaurants[1]).sort(), ["Dessert", "Viral Food"]);
    assert.deepEqual(productCategories(menu("v", "r"), resto("r", "Viral Food")), ["Viral Food"]);
  });

  it("kategori pilihan admin menang dari tebakan otomatis", () => {
    assert.deepEqual(productCategories(menu("m", "bakery", { isDrink: true, foodCategory: "Snack" }), restaurants[0]), ["Snack"]);
    assert.deepEqual(productCategories(menu("m", "bakery", { foodCategory: "Ngawur" as FoodCategory }), restaurants[0]), ["Roti & Bakery"]);
  });

  it("kategori kosong tetap ada dengan nol, label resto dan menu", () => {
    assert.deepEqual(categoryStats([], [])["Makanan Berat"], { restaurants: 0, menus: 0 });
    assert.equal(categoryCountLabel({ restaurants: 9, menus: 47 }), "9 resto · 47 menu");
  });
});

describe("kartu Viral Food di beranda", () => {
  it("disembunyikan kalau belum ada menu atau resto viral", () => {
    const plain = [resto("bakery", "Roti & Bakery")];
    const names = visibleCategories(categoryStats(plain, [menu("b1", "bakery")])).map((c) => c.name);
    assert.equal(names.includes("Viral Food"), false);
    assert.ok(names.includes("Makanan Berat"));
  });

  it("muncul lagi begitu ada menu viral", () => {
    const names = visibleCategories(categoryStats(restaurants, products)).map((c) => c.name);
    assert.ok(names.includes("Viral Food"));
  });
});

describe("filter halaman resto berdasarkan menu", () => {
  it("Minuman memunculkan resto yang punya menu minuman aktif, bukan yang kategori utamanya Minuman", () => {
    assert.deepEqual([...restaurantIdsInCategory(restaurants, products, "Minuman")].sort(), ["bakery", "cafe"]);
    assert.deepEqual([...restaurantIdsInCategory(restaurants, products, "Snack")], ["hits"]);
    assert.deepEqual([...restaurantIdsInCategory(restaurants, products, "Makanan Berat")], []);
  });

  it("link kartu pakai ?kategori=slug dan parameter lama ?category= tetap kebaca", () => {
    assert.equal(categoryHref("Minuman"), "/restaurants?kategori=minuman");
    assert.equal(categoryHref("Roti & Bakery"), "/restaurants?kategori=roti-bakery");
    assert.equal(parseCategoryParam(new URLSearchParams("kategori=viral-food")), "Viral Food");
    assert.equal(parseCategoryParam(new URLSearchParams("kategori=MINUMAN")), "Minuman");
    assert.equal(parseCategoryParam(new URLSearchParams("category=Dessert")), "Dessert");
    assert.equal(parseCategoryParam(new URLSearchParams("kategori=ngawur")), null);
  });

  it("beranda, chip hero, dan halaman resto pakai fungsi yang sama, bukan mock-data atau restaurant.category", () => {
    const home = read("src/components/shop/home-page.tsx");
    const list = read("src/components/shop/restaurants-page.tsx");
    for (const src of [home, list]) {
      assert.doesNotMatch(src, /mock-data/);
      assert.doesNotMatch(src, /r\.category === c/);
    }
    assert.match(home, /categoryStats\(restaurants, products\)/);
    assert.match(home, /heroCategories\.map/);
    assert.match(list, /restaurantIdsInCategory\(restaurants, products, category\)/);
    assert.doesNotMatch(read("src/lib/mock-data.ts"), /FOOD_CATEGORIES/);
  });
});

describe("data kategori ikut revalidate saat admin simpan", () => {
  it("beranda baca getCatalog yang di-tag catalog", () => {
    assert.match(read("src/app/(shop)/page.tsx"), /getCatalog\(\)/);
    const data = read("src/lib/server/public-data.ts");
    assert.match(data, /export async function getCatalog[\s\S]{0,80}"use cache";\s*cacheTag\(CATALOG_TAG\)/);
    assert.match(data, /CATALOG_TAG = "catalog"/);
  });

  it("simpan resto dan menu menulis viral/foodCategory lalu memanggil revalidate catalog", () => {
    const provider = read("src/lib/admin-provider.tsx");
    assert.match(provider, /"\/api\/admin\/revalidate", "POST", \{ changes \}/);
    for (const fn of ["saveRestaurant", "saveProduct", "deleteProduct", "deleteRestaurant"]) {
      const body = provider.slice(provider.indexOf(`const ${fn} = useCallback`), provider.indexOf(`const ${fn} = useCallback`) + 2400);
      assert.match(body, /refreshCatalog\(\{ (restaurants|products): /, `${fn} gak revalidate catalog`);
    }
    assert.match(provider, /viral: !!restaurant\.viral/);
    assert.match(provider, /foodCategory: isFoodCategory\(product\.foodCategory\) \? product\.foodCategory : null/);
    assert.match(provider, /viral: !!product\.viral/);
  });
});

describe("script perbaikan kategori menu", () => {
  const r = (id: string, data: Record<string, unknown>) => ({ id, data });
  it("lapor kategori kosong, gak terdaftar, foodCategory ngawur, dan minuman yang belum dihitung", () => {
    const plan = planProductCategories(
      [r("cafe", { name: "Cafe", category: "Dessert", isAvailable: true, menuCategories: ["Signature", "Minuman"] }), r("aneh", { name: "Aneh", category: "Kuliner", menuCategories: [] })],
      [
        r("p1", { name: "Brownies", restaurantId: "cafe", category: "", isAvailable: true }),
        r("p2", { name: "Es Kopi Susu", restaurantId: "cafe", category: "Signature", isAvailable: true }),
        r("p3", { name: "Saltbread Coffee Butter", restaurantId: "cafe", category: "Signature", isAvailable: true }),
        r("p4", { name: "Teh Tarik", restaurantId: "cafe", category: "Minuman", isAvailable: true }),
        r("p5", { name: "Cookies", restaurantId: "cafe", category: "Seasonal", isAvailable: true, foodCategory: "Kue" }),
        r("p6", { name: "Hilang", restaurantId: "ghost", category: "X" }),
      ],
    );
    const byId = Object.fromEntries(plan.productPatches.map((p) => [p.id, p.patch]));
    assert.deepEqual(byId.p1, { category: "Signature" });
    assert.deepEqual(byId.p2, { foodCategory: "Minuman" });
    assert.equal(byId.p3, undefined);
    assert.equal(byId.p4, undefined);
    assert.deepEqual(byId.p5, { foodCategory: null });
    assert.deepEqual(plan.restaurantPatches, [{ id: "cafe", name: "Cafe", addMenuCategories: ["Seasonal"] }]);
    assert.equal(plan.reports.length, 2);
  });

  it("script wajib pilih --dry-run atau --apply", () => {
    const src = read("scripts/fix-product-categories.ts");
    assert.match(src, /DRY_RUN === APPLY/);
    assert.match(src, /if \(APPLY\)/);
  });
});
