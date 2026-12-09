import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { productListedInBatch } from "../batch-availability";
import type { Batch, Product, Restaurant } from "../types";
import { MENU_IMPORT_EXAMPLE, MENU_IMPORT_PROMPT } from "./docs";
import { buildImportWrites, buildUndo, defaultDeactivate, latestImport, matchProduct, matchRestaurant, previewImport, similarNames, snapshotOf, summaryText, type ImportContext } from "./plan";
import { issueText, normalizeName, parseMenuImport, parsePrice, stripCodeFence, type MenuImport } from "./schema";

const restaurant = (over: Partial<Restaurant> = {}): Restaurant => ({
  id: "r-tji",
  slug: "tji-laki-9",
  name: "Tji Laki 9",
  description: "Toko bolu",
  coverImage: "https://cdn/cover.jpg",
  logo: "https://cdn/logo.jpg",
  tone: "#fff",
  category: "Dessert",
  location: "Bandung",
  isAvailable: true,
  menuCategories: ["Bolu", "Minuman Khas"],
  createdAt: "2026-10-01",
  feeRule: { amount: 20000, unit: "box" },
  ...over,
});

const product = (over: Partial<Product> & Pick<Product, "id" | "name">): Product => ({
  restaurantId: "r-tji",
  slug: over.id,
  description: "Enak",
  image: "https://cdn/img.jpg",
  imageCrop: { originalUrl: "https://cdn/orig.jpg", area: { x: 0, y: 0, width: 10, height: 10 }, zoom: 1, rotation: 0 },
  price: 140000,
  jastipFee: 20000,
  feeUnit: "box",
  category: "Bolu",
  stock: "in-stock",
  isAvailable: true,
  excludedBatchIds: ["b-old"],
  popular: true,
  position: -3,
  ...over,
});

const batches: ImportContext["batches"] = [
  { id: "b-open", number: 15, name: "Batch 15", status: "open", restaurantIds: ["r-tji"] },
  { id: "b-closed", number: 14, name: "Batch 14", status: "closed", restaurantIds: ["r-tji"] },
  { id: "b-all", number: 16, name: "Batch 16", status: "open" },
];

function ctx(over: Partial<ImportContext> = {}): ImportContext {
  return {
    restaurants: [restaurant()],
    products: [
      product({ id: "p-kacang", name: "Bolu Pisang Kacang" }),
      product({ id: "p-keju", name: "Bolu Pisang Keju" }),
      product({ id: "p-matcha", name: "Matcha Susu", price: 25000, isDrink: true, jastipFee: 5000, feeUnit: "cup", category: "Minuman Khas" }),
    ],
    batches,
    ...over,
  };
}

function data(over: Partial<MenuImport> = {}, products?: MenuImport["products"]): MenuImport {
  return {
    schemaVersion: 1,
    mode: "merge",
    restaurant: { name: "Tji Laki 9", slug: "tji-laki-9" },
    products: products ?? [{ name: "Bolu Pisang Kacang", price: 145000, category: "Dessert" }],
    ...over,
  };
}

let seq = 0;
const deps = { newId: (prefix: string) => `${prefix}new${++seq}`, today: "2026-12-09" };

function build(d: MenuImport, c: ImportContext = ctx(), decisions = { deactivateIds: [] as string[], addToBatches: true }) {
  const res = buildImportWrites(d, c, decisions, deps);
  if ("error" in res) throw new Error(res.error);
  return res.writes;
}

function ok(input: unknown) {
  const res = parseMenuImport(input);
  if (!res.ok) throw new Error(res.errors.map(issueText).join("\n"));
  return res;
}

describe("parsing JSON import yang toleran", () => {
  it("buang pembungkus ```json dan teks pengantar dari AI", () => {
    const body = JSON.stringify(data());
    for (const text of ["```json\n" + body + "\n```", "  ```\n" + body + "\n```  ", "Berikut hasilnya:\n```json\n" + body + "\n```\nSemoga membantu", body]) {
      const res = ok(text);
      assert.equal(res.data.products[0].name, "Bolu Pisang Kacang");
    }
    assert.equal(stripCodeFence("```json\n{\"a\":1}\n```"), "{\"a\":1}");
  });

  it("harga string seperti 25k dan Rp 25.000 dinormalisasi jadi angka dengan peringatan", () => {
    const res = ok(JSON.stringify(data({}, [
      { name: "Bolu Potong", price: "25k" as unknown as number, category: "Dessert" },
      { name: "Matcha Susu", price: "Rp 25.000" as unknown as number, category: "Minuman", modifiers: [{ name: "Topping", options: [{ name: "Boba", price: "5rb" as unknown as number }] }] },
    ])));
    assert.equal(res.data.products[0].price, 25000);
    assert.equal(res.data.products[1].price, 25000);
    assert.equal(res.data.products[1].modifiers?.[0].options[0].price, 5000);
    assert.ok(res.warnings.some((w) => w.path === "products[0].price" && w.message.includes("25000")));
    assert.ok(res.warnings.some((w) => w.path === "products[1].price"));
  });

  it("parsePrice paham berbagai tulisan harga", () => {
    assert.equal(parsePrice("25k"), 25000);
    assert.equal(parsePrice("25K"), 25000);
    assert.equal(parsePrice("Rp 25.000"), 25000);
    assert.equal(parsePrice("Rp25.000,-"), 25000);
    assert.equal(parsePrice("25,000"), 25000);
    assert.equal(parsePrice("1,5jt"), 1500000);
    assert.equal(parsePrice("12.5k"), 12500);
    assert.equal(parsePrice("25000"), 25000);
    assert.equal(parsePrice("dua puluh"), null);
    assert.equal(parsePrice("25.5"), null);
  });

  it("field tak dikenal diabaikan dengan peringatan, kategori huruf kecil dikenali, mode kosong jadi merge", () => {
    const raw = { schemaVersion: 1, restaurant: { name: "Tji Laki 9", rating: 5 }, products: [{ name: "Bolu", price: 1000, category: "dessert", stock: 3 }], extra: true };
    const res = ok(raw);
    assert.equal(res.data.mode, "merge");
    assert.equal(res.data.products[0].category, "Dessert");
    const paths = res.warnings.map((w) => w.path);
    for (const p of ["extra", "restaurant.rating", "products[0].stock", "mode", "products[0].category"]) assert.ok(paths.includes(p), p);
    assert.equal("stock" in res.data.products[0], false);
  });

  it("jam buka 08.00 - 20.00 dan Tutup dinormalisasi", () => {
    const hours = { mon: "08.00 - 20.00", tue: "8:00–20:00", wed: "Tutup", thu: "closed", fri: "08:00-20:00", sat: "08:00-20:00", sun: "08:00-20:00" };
    const res = ok(data({ restaurant: { name: "X", openingHours: hours as never } }));
    assert.equal(res.data.restaurant.openingHours?.mon, "08:00-20:00");
    assert.equal(res.data.restaurant.openingHours?.tue, "08:00-20:00");
    assert.equal(res.data.restaurant.openingHours?.wed, "tutup");
  });

  it("file contoh di docs lolos validasi dan prompt di docs sama dengan yang ditampilkan", () => {
    const res = ok(readFileSync("docs/menu-import-example.json", "utf8"));
    assert.equal(res.data.products.length, 3);
    assert.deepEqual(JSON.parse(readFileSync("docs/menu-import-example.json", "utf8")), MENU_IMPORT_EXAMPLE);
    const md = readFileSync("docs/menu-import-prompt.md", "utf8").replace(/\r\n/g, "\n");
    assert.ok(md.includes(MENU_IMPORT_PROMPT), "docs/menu-import-prompt.md beda dengan MENU_IMPORT_PROMPT");
  });
});

describe("validasi error dengan path", () => {
  const errorsOf = (input: unknown) => {
    const res = parseMenuImport(input);
    assert.equal(res.ok, false);
    return res.ok ? [] : res.errors.map(issueText);
  };

  it("harga bukan angka, nama kosong, kategori ngawur, harga nol", () => {
    const errors = errorsOf(data({}, [
      { name: "A", price: 1000 },
      { name: "", price: 1000 },
      { name: "C", price: 1000, category: "Kue" as never },
      { name: "D", price: "abc" as unknown as number },
      { name: "E", price: 0 },
      { name: "F", price: 1500.5 },
    ]));
    assert.ok(errors.includes("products[3].price harus angka"), errors.join("\n"));
    assert.ok(errors.includes("products[1].name gak boleh kosong"), errors.join("\n"));
    assert.ok(errors.some((e) => e.startsWith("products[2].category harus salah satu dari:")));
    assert.ok(errors.includes("products[4].price harus lebih dari 0"), errors.join("\n"));
    assert.ok(errors.includes("products[5].price harus bilangan bulat"), errors.join("\n"));
  });

  it("field wajib yang hilang dan JSON rusak", () => {
    assert.ok(errorsOf({ schemaVersion: 1, mode: "merge", products: [] }).includes("restaurant wajib diisi"));
    assert.ok(errorsOf({ schemaVersion: 2, mode: "merge", restaurant: { name: "X" }, products: [{ name: "A", price: 1 }] }).includes("schemaVersion harus 1"));
    assert.ok(errorsOf("{ rusak")[0].startsWith("(root) bukan JSON yang valid"));
    assert.ok(errorsOf(data({}, [{ name: "A" } as never])).includes("products[0].price wajib diisi"));
  });

  it("showIf harus merujuk modifier dan opsi yang ada, nama produk gak boleh dobel", () => {
    const errors = errorsOf(data({}, [
      { name: "Kopi", price: 20000, modifiers: [{ name: "Suhu", options: [{ name: "Panas" }] }, { name: "Es", showIf: { Suhu: "Dingin" }, options: [{ name: "Normal" }] }] },
      { name: "kopi!", price: 20000 },
    ]));
    assert.ok(errors.includes('products[0].modifiers[1].showIf opsi "Dingin" gak ada di modifier "Suhu"'), errors.join("\n"));
    assert.ok(errors.some((e) => e.startsWith("products[1].name sama dengan products[0]")));
  });
});

describe("pencocokan resto dan produk", () => {
  it("resto dicocokkan lewat slug, lalu nama ternormalisasi, atau resto tujuan pilihan admin", () => {
    const c = ctx({ restaurants: [restaurant(), restaurant({ id: "r-other", slug: "other", name: "Roti Macan" })] });
    assert.equal(matchRestaurant(data({ restaurant: { name: "Nama Lain", slug: "tji-laki-9" } }), c).by, "slug");
    const byName = matchRestaurant(data({ restaurant: { name: "  TJI-LAKI   9! " } }), c);
    assert.equal(byName.restaurant?.id, "r-tji");
    assert.equal(byName.by, "name");
    const target = matchRestaurant(data({ restaurant: { name: "Tji Laki Cilaki" } }), { ...c, targetRestaurantId: "r-other" });
    assert.equal(target.restaurant?.id, "r-other");
    assert.equal(matchRestaurant(data({ restaurant: { name: "Resto Baru" } }), c).restaurant, null);
    assert.equal(normalizeName("Kopi  Susu, Gula-Aren!"), "kopi susu gula aren");
  });

  it("produk dicocokkan dalam resto yang sama lewat nama ternormalisasi", () => {
    const list = ctx().products;
    assert.equal(matchProduct("bolu pisang  KACANG.", list)?.id, "p-kacang");
    assert.equal(matchProduct("Bolu Pisang Coklat", list), null);
    const other = [product({ id: "x", name: "Bolu Pisang Kacang", restaurantId: "r-lain" })];
    const plan = previewImport(data(), ctx({ products: [...other, ...ctx().products] }));
    assert.equal(plan.rows[0].existingId, "p-kacang");
  });

  it("preview memisahkan baru, harga berubah, berubah lainnya, sama, dan yang gak ada di JSON", () => {
    const plan = previewImport(data({}, [
      { name: "Bolu Pisang Kacang", price: 145000, category: "Dessert" },
      { name: "Bolu Pisang Keju", price: 140000, category: "Dessert", description: "Bolu keju lembut" },
      { name: "Matcha Susu", price: 25000, category: "Minuman" },
      { name: "Bolu Pisang Coklat", price: 140000, category: "Dessert", needsReview: true },
    ]), ctx());
    assert.deepEqual(plan.rows.map((r) => r.status), ["price", "other", "same", "new"]);
    assert.deepEqual(plan.counts, { new: 1, price: 1, other: 1, same: 1, missing: 0, review: 1 });
    assert.equal(plan.restaurant.status, "same");
    const missing = previewImport(data(), ctx()).missing.map((m) => m.id);
    assert.deepEqual(missing, ["p-keju", "p-matcha"]);
  });

  it("peringatan duplikat nama mirip, harga naik lebih dari 50%, dan kategori kosong", () => {
    const plan = previewImport(data({}, [
      { name: "Bolu Pisang Kacang", price: 250000, category: "Dessert" },
      { name: "Bolu Pisang Kacang Spesial", price: 150000, category: "Dessert" },
      { name: "Brownies", price: 50000 },
    ]), ctx());
    assert.ok(plan.rows[0].warnings.some((w) => w.includes("lebih dari 50%")));
    assert.ok(plan.rows[1].warnings.some((w) => w.includes("Mungkin duplikat") && w.includes("Bolu Pisang Kacang")));
    assert.ok(plan.rows[2].warnings.some((w) => w.includes("Kategori kosong")));
    assert.equal(similarNames("Bolu Pisang Kacang", "Bolu Pisang Kacangg"), true);
    assert.equal(similarNames("Matcha Susu", "Hojicha Susu"), false);
  });
});

describe("aturan penerapan", () => {
  it("merge gak menyentuh gambar, crop, statistik, batch exclusions, dan status aktif", () => {
    const c = ctx({ products: [product({ id: "p-kacang", name: "Bolu Pisang Kacang", isAvailable: false, stock: "sold-out" })] });
    const writes = build(data({}, [{ name: "Bolu Pisang Kacang", price: 150000, category: "Dessert", description: "Pakai kacang sangrai" }]), c);
    const w = writes.products.find((p) => p.id === "p-kacang")!;
    assert.equal(w.isNew, false);
    assert.deepEqual(Object.keys(w.data).sort(), ["description", "price"]);
    for (const f of ["image", "imageCrop", "excludedBatchIds", "isAvailable", "popular", "position", "stock", "slug"]) assert.equal(f in w.data, false, f);
    assert.deepEqual(w.before, { description: "Enak", price: 140000 });
    assert.equal(writes.restaurant, null);
  });

  it("field null atau varian kosong di JSON gak menghapus data lama", () => {
    const mods = [{ id: "rasa", name: "Rasa", required: true, multi: false, options: [{ id: "a", name: "A", price: 0 }], showWhen: null }];
    const c = ctx({ products: [product({ id: "p-kacang", name: "Bolu Pisang Kacang", modifiers: mods, feeOverride: { amount: 15000, unit: "pcs" }, jastipFee: 15000, feeUnit: "pcs" })] });
    const writes = build(data({}, [{ name: "Bolu Pisang Kacang", price: 140000, category: "Dessert", description: null, feeOverride: null, modifiers: [], isDrink: null }]), c);
    assert.equal(writes.products.length, 0);
    assert.equal(writes.summary.unchanged, 1);
  });

  it("replace cuma menonaktifkan produk yang dicentang, gak pernah menghapus", () => {
    const d = data({ mode: "replace" });
    const plan = previewImport(d, ctx());
    assert.deepEqual(defaultDeactivate(plan), ["p-keju", "p-matcha"]);
    assert.deepEqual(defaultDeactivate(previewImport(data(), ctx())), []);
    const writes = build(d, ctx(), { deactivateIds: ["p-keju", "p-kacang", "bukan-id"], addToBatches: true });
    const keju = writes.products.find((p) => p.id === "p-keju")!;
    assert.deepEqual(keju.data, { isAvailable: false });
    assert.deepEqual(keju.before, { isAvailable: true });
    assert.equal(writes.products.some((p) => p.id === "p-matcha"), false);
    assert.equal(writes.products.find((p) => p.id === "p-kacang")?.data.isAvailable, undefined);
    assert.equal(writes.summary.deactivated, 1);
    assert.equal(summaryText(writes.summary), "0 baru, 1 diperbarui, 1 dinonaktifkan");
  });

  it("minuman baru otomatis pakai biaya jasa Rp5.000/cup, feeOverride diabaikan", () => {
    const writes = build(data({}, [
      { name: "Chai Susu", price: 25000, category: "Minuman" },
      { name: "Es Kopi Tji Laki", price: 28000, category: "Minuman", isDrink: true, feeOverride: { amount: 20000, unit: "box" } },
      { name: "Bolu Pisang Coklat", price: 140000, category: "Dessert" },
    ]));
    const created = writes.products.filter((p) => p.isNew).map((p) => p.data as unknown as Product);
    const [chai, kopi, bolu] = created;
    assert.deepEqual([chai.isDrink, chai.jastipFee, chai.feeUnit], [true, 5000, "cup"]);
    assert.deepEqual([kopi.jastipFee, kopi.feeUnit, kopi.feeOverride], [5000, "cup", null]);
    assert.deepEqual([bolu.jastipFee, bolu.feeUnit], [20000, "box"]);
    const plan = previewImport(data({}, [{ name: "Es Kopi", price: 1, category: "Minuman", feeOverride: { amount: 1, unit: "pcs" } }]), ctx());
    assert.ok(plan.rows[0].warnings.some((w) => w.includes("feeOverride diabaikan")));
  });

  it("fee resto cuma diperbarui kalau restaurant.fee diisi, dan biaya jasa menu ikut dihitung ulang", () => {
    assert.equal(build(data()).restaurant, null);
    const writes = build(data({ restaurant: { name: "Tji Laki 9", fee: { amount: 25000, unit: "box", minQty: null, boxMultiple: null, bundleAmount: null } } }));
    assert.deepEqual(writes.restaurant?.data.feeRule, { amount: 25000, unit: "box" });
    assert.deepEqual(writes.restaurant?.before.feeRule, { amount: 20000, unit: "box" });
    const keju = writes.products.find((p) => p.id === "p-keju")!;
    assert.deepEqual(keju.data, { jastipFee: 25000, feeUnit: "box" });
    assert.equal(writes.products.some((p) => p.id === "p-matcha"), false);
    assert.equal(writes.summary.feeUpdated, 1);
  });

  it("modifier dengan showIf disimpan ke format varian yang ada", () => {
    const res = ok(readFileSync("docs/menu-import-example.json", "utf8"));
    const writes = build(res.data, ctx({ products: [] }));
    const matcha = writes.products.map((p) => p.data as unknown as Product).find((p) => p.name === "Matcha Susu")!;
    assert.deepEqual(matcha.modifiers, [
      { id: "suhu", name: "Suhu", required: true, multi: false, options: [{ id: "panas", name: "Panas", price: 0 }, { id: "dingin", name: "Dingin", price: 0 }], showWhen: null },
      { id: "es", name: "Es", required: false, multi: false, options: [{ id: "normal", name: "Normal", price: 0 }, { id: "less-ice", name: "Less ice", price: 0 }], showWhen: { groupId: "suhu", optionId: "dingin" } },
    ]);
  });

  it("produk baru aktif dan otomatis ikut batch yang mengikutsertakan restonya", () => {
    const writes = build(data({}, [{ name: "Bolu Pisang Coklat", price: 140000, category: "Dessert" }]));
    const created = writes.products.find((p) => p.isNew)!.data as unknown as Product;
    assert.equal(created.isAvailable, true);
    assert.deepEqual(created.excludedBatchIds, []);
    assert.equal(created.restaurantId, "r-tji");
    assert.equal(productListedInBatch(created, batches[0] as Batch), true);
    assert.equal(writes.batchIds.length, 0);
  });

  it("resto baru masuk batch open yang punya daftar resto kalau admin setuju", () => {
    const d = data({ restaurant: { name: "Resto Baru", category: "Snack", fee: { amount: 10000, unit: "pcs" } } }, [{ name: "Cireng", price: 15000, category: "Snack" }]);
    const yes = build(d);
    assert.equal(yes.restaurantIsNew, true);
    assert.deepEqual(yes.batchIds, ["b-open"]);
    const doc = yes.restaurant!.data as unknown as Restaurant;
    assert.equal(doc.slug, "resto-baru");
    assert.equal(doc.isAvailable, true);
    assert.deepEqual(doc.menuCategories, ["Snack"]);
    const created = yes.products[0].data as unknown as Product;
    assert.equal(created.restaurantId, doc.id);
    assert.equal(productListedInBatch(created, { id: "b-open", restaurantIds: ["r-tji", doc.id] }), true);
    assert.deepEqual(build(d, ctx(), { deactivateIds: [], addToBatches: false }).batchIds, []);
  });

  it("batalkan import terakhir mengembalikan field yang diubah, status aktif, dan menonaktifkan produk baru", () => {
    const mods = [{ id: "rasa", name: "Rasa", required: true, multi: false, options: [{ id: "a", name: "A", price: 0 }], showWhen: null }];
    const c = ctx({ products: [...ctx().products, product({ id: "p-mods", name: "Bolu Potong", price: 25000, modifiers: mods })] });
    const writes = build(data({ mode: "replace", restaurant: { name: "Tji Laki 9", address: "Jl. Cilaki 9" } }, [
      { name: "Bolu Pisang Kacang", price: 150000, category: "Dessert" },
      { name: "Bolu Potong", price: 25000, modifiers: [{ name: "Varian", options: [{ name: "Cinnamon" }] }] },
      { name: "Bolu Pisang Coklat", price: 140000, category: "Dessert" },
    ]), c, { deactivateIds: ["p-keju"], addToBatches: true });
    const undo = buildUndo(snapshotOf(writes));
    const byId = new Map(undo.products.map((p) => [p.id, p]));
    assert.deepEqual(byId.get("p-kacang")?.set, { price: 140000 });
    assert.deepEqual(byId.get("p-keju")?.set, { isAvailable: true });
    assert.deepEqual(byId.get("p-mods")?.set, { modifiers: mods });
    const createdId = writes.products.find((p) => p.isNew)!.id;
    assert.deepEqual(byId.get(createdId)?.set, { isAvailable: false });
    assert.deepEqual(undo.restaurant, { id: "r-tji", set: {}, unset: ["address"] });
    const withSection = build(data({}, [{ name: "Kue Ngeprul", price: 75000, category: "Dessert", section: "Kue Ngeprul" }]));
    assert.deepEqual(withSection.restaurant?.data.menuCategories, ["Bolu", "Minuman Khas", "Kue Ngeprul"]);
    assert.deepEqual(buildUndo(snapshotOf(withSection)).restaurant?.set, { menuCategories: ["Bolu", "Minuman Khas"] });
    assert.deepEqual(undo.batchIds, []);
  });

  it("batalkan import resto baru menonaktifkan resto dan mengeluarkannya dari batch", () => {
    const writes = build(data({ restaurant: { name: "Resto Baru", category: "Snack" } }, [{ name: "Cireng", price: 15000, category: "Snack" }]));
    const undo = buildUndo(snapshotOf(writes));
    assert.deepEqual(undo.restaurant?.set, { isAvailable: false });
    assert.deepEqual(undo.batchIds, ["b-open"]);
    assert.deepEqual(undo.products.map((p) => p.set), [{ isAvailable: false }]);
  });

  it("import terakhir dipilih per resto berdasarkan waktu", () => {
    const logs = [
      { id: "a", action: "menu-import", restaurantId: "r-tji", atMs: 100 },
      { id: "b", action: "menu-import", restaurantId: "r-tji", atMs: 300 },
      { id: "c", action: "menu-import-undo", restaurantId: "r-tji", atMs: 400 },
      { id: "d", action: "menu-import", restaurantId: "r-lain", atMs: 500 },
    ];
    assert.equal(latestImport(logs, "r-tji")?.id, "b");
    assert.equal(latestImport(logs, "r-kosong"), null);
  });
});
