import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { SNAPSHOT_PATCH_LIMIT } from "../../src/lib/catalog-snapshot";
import { loadSnapshot, patchCatalogSnapshot, patchListSnapshot, readSnapshot, rebuildSnapshot } from "../../src/lib/catalog-snapshot-store";

const PROJECT = "demo-snapshot";
let app: App;
let db: Firestore;

async function clear() {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
  await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}

async function seed() {
  const batch = db.batch();
  batch.set(db.doc("restaurants/r1"), { name: "Roti Macan", slug: "roti-macan", position: 1, isAvailable: true, updatedAt: "internal" });
  batch.set(db.doc("restaurants/r2"), { name: "Bakmi", slug: "bakmi", position: 2, isAvailable: true });
  batch.set(db.doc("products/p1"), { name: "Roti", restaurantId: "r1", price: 10000, position: 1, isAvailable: true });
  batch.set(db.doc("products/p2"), { name: "Bakmi Ayam", restaurantId: "r2", price: 20000, position: 2, isAvailable: true });
  batch.set(db.doc("batches/b1"), { name: "Batch 1", status: "open", position: 1, restaurantIds: ["r1", "r2"], orderCount: 0 });
  batch.set(db.doc("settings/public"), { acceptDadakan: true });
  batch.set(db.doc("queuePlaces/q1"), { active: true, name: "Tji Laki", restaurantId: "r1" });
  batch.set(db.doc("reviews/rv1"), { status: "published", rating: 5, publishedAt: "2026-12-01T10:00:00", text: "Mantap" });
  batch.set(db.doc("reviews/rv2"), { status: "pending", rating: 3 });
  batch.set(db.doc("stats/reviews"), { count: 1, sum: 5 });
  batch.set(db.doc("restaurantRequests/ig_a"), { status: "published", name: "A", voteCount: 1 });
  batch.set(db.doc("restaurantRequests/ig_b"), { status: "review", name: "B", voteCount: 0 });
  await batch.commit();
}

const version = async (key: "public" | "reviews" | "requests" = "public") => (await readSnapshot(db, key))?.meta.version ?? 0;

before(() => {
  app = initializeApp({ projectId: PROJECT }, "snapshot-test");
  db = getFirestore(app);
});

after(async () => {
  await deleteApp(app);
});

beforeEach(async () => {
  await clear();
  await seed();
});

describe("snapshot belum ada", () => {
  it("pembaca publik membangun snapshot dari koleksi sekali lalu memakainya", async () => {
    assert.equal(await readSnapshot(db, "public"), null);
    const catalog = await loadSnapshot(db, "public");
    assert.deepEqual(catalog.restaurants.map((r) => r.id), ["r1", "r2"]);
    assert.equal("updatedAt" in catalog.restaurants[0], false);
    assert.equal(await version(), 1);
    await db.doc("products/p1").update({ price: 99999 });
    const again = await loadSnapshot(db, "public");
    assert.equal(again.products.find((p) => p.id === "p1")?.price, 10000);
    assert.equal(await version(), 1);
  });

  it("patch saat snapshot belum ada jadi rebuild penuh", async () => {
    const res = await patchCatalogSnapshot(db, { products: ["p1"] });
    assert.equal(res.mode, "rebuild");
    assert.equal(res.version, 1);
  });

  it("snapshot yang sudah lebih dari 24 jam dibangun ulang penuh", async () => {
    await rebuildSnapshot(db, "public");
    await db.doc("catalog/public").update({ fullAt: Date.now() - 25 * 60 * 60 * 1000 });
    await db.doc("products/p1").update({ price: 15000 });
    const catalog = await loadSnapshot(db, "public");
    assert.equal(catalog.products.find((p) => p.id === "p1")?.price, 15000);
    assert.equal(await version(), 2);
  });
});

describe("setiap jenis perubahan menaikkan versi tepat satu", () => {
  beforeEach(async () => {
    await rebuildSnapshot(db, "public");
  });

  it("produk: ubah, tambah, hapus", async () => {
    await db.doc("products/p1").update({ price: 12000 });
    await db.doc("products/p3").set({ name: "Baru", restaurantId: "r1", price: 5000, position: 3 });
    await db.doc("products/p2").delete();
    const res = await patchCatalogSnapshot(db, { products: ["p1", "p2", "p3"] });
    assert.equal(res.mode, "patch");
    assert.equal(res.version, 2);
    const { payload } = (await readSnapshot(db, "public"))!;
    assert.deepEqual(payload.products.map((p) => [p.id, p.price]), [["p1", 12000], ["p3", 5000]]);
  });

  it("resto, batch, PPN/grup biaya (dokumen resto), pengaturan pembayaran, tempat antri", async () => {
    const cases: [() => Promise<unknown>, Parameters<typeof patchCatalogSnapshot>[1], (p: Awaited<ReturnType<typeof loadSnapshot<"public">>>) => boolean][] = [
      [() => db.doc("restaurants/r1").update({ name: "Roti Macan Baru" }), { restaurants: ["r1"] }, (p) => p.restaurants[0].name === "Roti Macan Baru"],
      [() => db.doc("restaurants/r2").update({ tax: { enabled: true, rate: 11 }, feeGroups: [{ id: "g1", name: "Besar" }] }), { restaurants: ["r2"] }, (p) => !!p.restaurants[1].tax],
      [() => db.doc("batches/b1").update({ status: "closed" }), { batches: ["b1"] }, (p) => p.batches[0].status === "closed"],
      [() => db.doc("settings/public").set({ waPickupInfo: "Ambil di lobi" }), { settings: true }, (p) => p.paymentSettings.waPickupInfo === "Ambil di lobi"],
      [() => db.doc("queuePlaces/q1").update({ active: false }), { queuePlaces: true }, (p) => p.queuePlaces.length === 0],
    ];
    let expected = 1;
    for (const [write, changes, check] of cases) {
      await write();
      const res = await patchCatalogSnapshot(db, changes);
      expected++;
      assert.equal(res.version, expected, JSON.stringify(changes));
      assert.equal(await version(), expected);
      assert.ok(check((await readSnapshot(db, "public"))!.payload), JSON.stringify(changes));
    }
  });

  it("perubahan massal di atas batas jadi satu rebuild, tetap satu versi", async () => {
    const ids = Array.from({ length: SNAPSHOT_PATCH_LIMIT + 1 }, (_, i) => `x${i}`);
    const res = await patchCatalogSnapshot(db, { products: ids });
    assert.equal(res.mode, "rebuild");
    assert.equal(res.version, 2);
  });
});

describe("snapshot ulasan dan request", () => {
  it("ulasan: publish dan sembunyikan ikut ter-patch, stats ikut", async () => {
    const first = await loadSnapshot(db, "reviews");
    assert.deepEqual(first.reviews.map((r) => r.id), ["rv1"]);
    await db.doc("reviews/rv2").update({ status: "published", publishedAt: "2026-12-05T10:00:00" });
    await db.doc("stats/reviews").set({ count: 2, sum: 8 });
    const res = await patchListSnapshot(db, "reviews", ["rv2"]);
    assert.equal(res.mode, "patch");
    const { payload } = (await readSnapshot(db, "reviews"))!;
    assert.deepEqual(payload.reviews.map((r) => r.id), ["rv2", "rv1"]);
    assert.equal(payload.stats.count, 2);
  });

  it("request: vote dan hapus ter-patch per id", async () => {
    await loadSnapshot(db, "requests");
    await db.doc("restaurantRequests/ig_a").update({ voteCount: 5 });
    await patchListSnapshot(db, "requests", ["ig_a"]);
    let { payload } = (await readSnapshot(db, "requests"))!;
    assert.equal(payload.requests[0].voteCount, 5);
    await db.doc("restaurantRequests/ig_a").delete();
    await patchListSnapshot(db, "requests", ["ig_a"]);
    ({ payload } = (await readSnapshot(db, "requests"))!);
    assert.deepEqual(payload.requests, []);
    assert.equal(await version("requests"), 3);
  });
});
