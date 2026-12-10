import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildPublicCatalog,
  buildPublicRequests,
  buildPublicReviews,
  changedDocCount,
  decodeSnapshot,
  EMPTY_CATALOG,
  encodeSnapshot,
  isEmptyChange,
  mergeChanges,
  normalizeChanges,
  partId,
  patchPublicCatalog,
  patchPublicRequests,
  patchPublicReviews,
  SNAPSHOT_CHUNK_CHARS,
  snapshotMeta,
} from "./catalog-snapshot";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const source = () =>
  buildPublicCatalog({
    restaurants: [
      { id: "r2", data: { name: "B", position: 2, updatedAt: "x", importId: "imp1" } },
      { id: "r1", data: { name: "A", position: 1, createdBy: "owner@x" } },
    ],
    products: [{ id: "p1", data: { name: "Roti", restaurantId: "r1", price: 10000, position: 1, updatedBy: "owner" } }],
    batches: [{ id: "b1", data: { name: "Batch 1", status: "open", position: 1, orderCount: 3 } }],
    settings: { waPickupInfo: "x", notifiedAt: { x: 1 } },
    queuePlaces: [
      { id: "q1", data: { active: true, name: "Tji Laki", restaurantId: "r1" } },
      { id: "q2", data: { active: false, name: "Tutup" } },
    ],
  });

describe("snapshot katalog: encode dan decode", () => {
  it("payload kecil jadi satu dokumen dan bisa dibaca balik", () => {
    const docs = encodeSnapshot(source(), 7, "2026-12-10T00:00:00.000Z");
    assert.equal(docs.length, 1);
    assert.equal(docs[0].parts, 1);
    const decoded = decodeSnapshot<ReturnType<typeof source>>(docs[0]);
    assert.ok(decoded);
    assert.equal(decoded.meta.version, 7);
    assert.deepEqual(decoded.payload.restaurants.map((r) => r.id), ["r1", "r2"]);
  });

  it("payload besar dipecah jadi beberapa dokumen dengan id ~n dan disatukan lagi", () => {
    const big = { ...source(), products: Array.from({ length: 4000 }, (_, i) => ({ id: `p${i}`, name: "x".repeat(150), restaurantId: "r1", price: i, position: i })) };
    const docs = encodeSnapshot(big, 3, "t");
    assert.ok(docs.length >= 3);
    assert.ok(docs.every((d) => d.data.length <= SNAPSHOT_CHUNK_CHARS));
    assert.equal(partId("public", 0), "public");
    assert.equal(partId("public", 2), "public~2");
    const decoded = decodeSnapshot<typeof big>(docs[0], docs.slice(1));
    assert.equal(decoded?.payload.products.length, 4000);
  });

  it("bagian dari versi lain ditolak supaya gak kebaca setengah jadi", () => {
    const big = { ...source(), products: Array.from({ length: 4000 }, (_, i) => ({ id: `p${i}`, name: "x".repeat(150), price: i })) };
    const v1 = encodeSnapshot(big, 1, "t");
    const v2 = encodeSnapshot(big, 2, "t");
    assert.equal(decodeSnapshot(v2[0], [v1[1], ...v2.slice(2)]), null);
    assert.equal(decodeSnapshot(v2[0], []), null);
    assert.equal(snapshotMeta({ schema: 99, version: 1, index: 0, data: "{}", parts: 1 }), null);
  });
});

describe("snapshot katalog: isi publik", () => {
  it("field internal admin gak ikut ke snapshot", () => {
    const json = JSON.stringify(source());
    for (const field of ["updatedAt", "updatedBy", "createdBy", "importId", "notifiedAt"]) assert.equal(json.includes(field), false, field);
  });

  it("cuma tempat antri aktif yang masuk, menu ikut lengkap termasuk yang nonaktif", () => {
    const c = source();
    assert.deepEqual(c.queuePlaces.map((q) => q.id), ["q1"]);
    const withOff = patchPublicCatalog(c, { products: [{ id: "p2", data: { name: "Off", restaurantId: "r1", isAvailable: false, position: 2 } }] });
    assert.deepEqual(withOff.products.map((p) => p.id), ["p1", "p2"]);
  });

  it("patch per id: tambah, ubah, hapus, urutan ikut position", () => {
    const c = source();
    const next = patchPublicCatalog(c, {
      restaurants: [{ id: "r1", data: undefined }, { id: "r3", data: { name: "C", position: 0 } }],
      products: [{ id: "p1", data: { name: "Roti Baru", restaurantId: "r1", price: 12000, position: 1 } }],
      batches: [],
    });
    assert.deepEqual(next.restaurants.map((r) => r.id), ["r3", "r2"]);
    assert.equal(next.products[0].price, 12000);
    assert.equal(next.batches.length, 1);
    assert.equal(next.paymentSettings, c.paymentSettings);
    assert.equal(next.queuePlaces, c.queuePlaces);
  });

  it("patch settings dan tempat antri cuma kalau ditandai", () => {
    const c = source();
    const next = patchPublicCatalog(c, { settings: { acceptDadakan: false }, queuePlaces: [] });
    assert.notEqual(next.paymentSettings, c.paymentSettings);
    assert.deepEqual(next.queuePlaces, []);
  });

  it("ulasan publik cuma yang published dan request cuma status publik", () => {
    const reviews = buildPublicReviews(
      [
        { id: "a", data: { status: "published", rating: 5, publishedAt: "2026-12-01T00:00:00" } },
        { id: "b", data: { status: "pending", rating: 4 } },
      ],
      { count: 1, sum: 5 },
    );
    assert.deepEqual(reviews.reviews.map((r) => r.id), ["a"]);
    const hidden = patchPublicReviews(reviews, [{ id: "a", data: { status: "hidden" } }], { count: 0, sum: 0 });
    assert.equal(hidden.reviews.length, 0);
    const requests = buildPublicRequests([
      { id: "ig_a", data: { status: "published", name: "A" } },
      { id: "ig_b", data: { status: "review", name: "B" } },
    ]);
    assert.deepEqual(requests.requests.map((r) => r.id), ["ig_a"]);
    assert.deepEqual(patchPublicRequests(requests, [{ id: "ig_a", data: undefined }]).requests, []);
  });
});

describe("daftar perubahan katalog", () => {
  it("normalisasi menolak id aneh dan menghapus duplikat", () => {
    assert.deepEqual(normalizeChanges({ products: ["p1", "p1", "p2"], settings: true }), { products: ["p1", "p2"], settings: true });
    assert.equal(normalizeChanges({ products: ["../x"] }), null);
    assert.equal(normalizeChanges({ products: "p1" }), null);
    assert.equal(normalizeChanges([]), null);
    assert.deepEqual(normalizeChanges(undefined), {});
  });

  it("gabung perubahan dan hitung dokumen", () => {
    const merged = mergeChanges({ products: ["p1"] }, { products: ["p1", "p2"], restaurants: ["r1"], queuePlaces: true });
    assert.equal(changedDocCount(merged), 3);
    assert.equal(merged.queuePlaces, true);
    assert.equal(isEmptyChange({}), true);
    assert.equal(isEmptyChange({ settings: true }), false);
  });

  it("EMPTY_CATALOG aman dipakai saat build gagal", () => {
    assert.deepEqual(EMPTY_CATALOG.restaurants, []);
    assert.deepEqual(EMPTY_CATALOG.queuePlaces, []);
  });
});

describe("pembaca katalog memakai snapshot", () => {
  it("public-data membaca snapshot, bukan koleksi", () => {
    const data = read("src/lib/server/public-data.ts");
    assert.match(data, /loadSnapshot\(adminDb\(\), key\)/);
    assert.doesNotMatch(data, /collection\("(restaurants|products|batches|reviews|restaurantRequests|queuePlaces)"\)/);
  });

  it("setiap route admin yang mengubah katalog memanggil satu helper snapshot", () => {
    const routes = [
      "src/app/api/admin/batches/route.ts",
      "src/app/api/admin/batches/include-all/route.ts",
      "src/app/api/admin/menu-import/route.ts",
      "src/app/api/admin/menu-import/undo/route.ts",
      "src/app/api/admin/payment-settings/route.ts",
      "src/app/api/admin/queue-places/route.ts",
    ];
    for (const r of routes) {
      const src = read(r);
      assert.doesNotMatch(src, /expireTags\(/, r);
      assert.equal((src.match(/catalogChanged\(/g) ?? []).length, 1, r);
    }
  });
});
