import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { SNAPSHOT_PATCH_LIMIT } from "../../src/lib/catalog-snapshot";
import {
  catalogHealth,
  claimScheduledRebuild,
  FALLBACK_WINDOW_MS,
  FULL_REBUILD_MS,
  loadSnapshot,
  patchCatalogSnapshot,
  patchListSnapshot,
  readSnapshot,
  rebuildSnapshot,
  REBUILD_LOCK_MS,
  resetSnapshotState,
  resolveSnapshot,
} from "../../src/lib/catalog-snapshot-store";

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
  resetSnapshotState();
  await clear();
  await seed();
});

const fullReads = () => catalogHealth().fullReads;

function failingWrites(real: Firestore): Firestore {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "runTransaction") return async () => Promise.reject(new Error("simulasi: 3 INVALID_ARGUMENT: Document exceeds maximum size"));
      const v = Reflect.get(target, prop, target);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

async function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const { error, info } = console;
  console.error = () => {};
  console.info = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
    console.info = info;
  }
}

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

  it("grup biaya jasa bertingkat: feeGroups resto dan feeGroupId produk ikut snapshot dan patch", async () => {
    const cup = { id: "cup", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] };
    await db.doc("restaurants/r1").update({ feeGroups: [cup] });
    await db.doc("products/p1").update({ feeGroupId: "cup", feeOverride: null });
    await patchCatalogSnapshot(db, { restaurants: ["r1"], products: ["p1"] });
    let payload = (await readSnapshot(db, "public"))!.payload;
    assert.deepEqual(payload.restaurants.find((r) => r.id === "r1")!.feeGroups, [cup]);
    assert.equal(payload.products.find((p) => p.id === "p1")!.feeGroupId, "cup");
    const tiers = [{ minQty: 1, amount: 15000 }, { minQty: 3, amount: 9000 }];
    await db.doc("restaurants/r1").update({ feeGroups: [{ ...cup, tiers }] });
    await db.doc("products/p2").update({ restaurantId: "r1", feeGroupId: "cup" });
    await patchCatalogSnapshot(db, { restaurants: ["r1"], products: ["p2"] });
    payload = (await readSnapshot(db, "public"))!.payload;
    assert.deepEqual(payload.restaurants.find((r) => r.id === "r1")!.feeGroups?.[0].tiers, tiers);
    assert.deepEqual(payload.products.map((p) => p.feeGroupId), ["cup", "cup"]);
    const rebuilt = await rebuildSnapshot(db, "public");
    assert.deepEqual(rebuilt.payload.restaurants.find((r) => r.id === "r1")!.feeGroups?.[0].tiers, tiers);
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

describe("regresi baca penuh katalog", () => {
  it("snapshot ada dan segar: 0 baca penuh walau dimuat berkali-kali", async () => {
    await quiet(() => rebuildSnapshot(db, "public"));
    resetSnapshotState();
    for (let i = 0; i < 5; i++) await loadSnapshot(db, "public");
    await Promise.all(Array.from({ length: 5 }, () => resolveSnapshot(db, "public")));
    assert.equal(fullReads(), 0);
  });

  it("snapshot belum ada: tepat 1 baca penuh lalu snapshot tersimpan dan dipakai", async () => {
    const results = await quiet(() => Promise.all(Array.from({ length: 5 }, () => resolveSnapshot(db, "public"))));
    assert.equal(fullReads(), 1);
    assert.deepEqual(catalogHealth().byReason, { fallback: 1 });
    assert.ok(results.every((r) => r.payload.products.length === 2));
    assert.equal(await version(), 1);
    resetSnapshotState();
    const later = await resolveSnapshot(db, "public");
    assert.equal(later.source, "snapshot");
    assert.equal(fullReads(), 0);
  });

  it("gagal tulis snapshot: data tetap disajikan dari memori, gak baca penuh berulang dalam 10 menit", async () => {
    const broken = failingWrites(db);
    const now = Date.now();
    const first = await quiet(() => resolveSnapshot(broken, "public", { now }));
    assert.equal(first.payload.products.length, 2);
    assert.equal(fullReads(), 1);
    assert.equal(catalogHealth().writeFailures, 1);
    assert.match(catalogHealth().lastWriteFailure?.error ?? "", /exceeds maximum size/);
    for (let i = 1; i <= 5; i++) {
      const again = await quiet(() => resolveSnapshot(broken, "public", { now: now + i * 60_000 }));
      assert.equal(again.source, "memory");
      assert.equal(again.payload.products.length, 2);
    }
    await quiet(() => patchCatalogSnapshot(broken, { products: ["p1"] }).catch(() => null));
    assert.equal(fullReads(), 1);
    assert.equal(await readSnapshot(db, "public"), null);
    await quiet(() => resolveSnapshot(broken, "public", { now: now + FALLBACK_WINDOW_MS + 1 }));
    assert.equal(fullReads(), 2);
  });

  it("gagal baca penuh saat snapshot belum ada: gak dicoba lagi sebelum 10 menit", async () => {
    const now = Date.now();
    const offline = new Proxy(db, {
      get(target, prop) {
        if (prop === "collection") return (name: string) => (name === "catalog" ? target.collection(name) : { ...target.collection(name), get: () => Promise.reject(new Error("simulasi gagal baca")), where: () => ({ get: () => Promise.reject(new Error("simulasi gagal baca")) }), doc: (id: string) => target.collection(name).doc(id) });
        const v = Reflect.get(target, prop, target);
        return typeof v === "function" ? v.bind(target) : v;
      },
    }) as Firestore;
    await quiet(() => assert.rejects(resolveSnapshot(offline, "public", { now })));
    await quiet(() => assert.rejects(resolveSnapshot(offline, "public", { now: now + 60_000 }), /belum ada/));
    assert.equal(fullReads(), 1);
  });

  it("umur snapshot dihitung benar: 23 jam segar, 25 jam basi, detik dan builtAt dipahami", async () => {
    await quiet(() => rebuildSnapshot(db, "public"));
    const now = Date.now();
    const cases: [Record<string, unknown>, boolean][] = [
      [{ fullAt: now - 23 * 60 * 60 * 1000 }, false],
      [{ fullAt: Math.floor((now - 60_000) / 1000) }, false],
      [{ fullAt: new Date(now - 60_000).toISOString() }, false],
      [{ fullAt: FieldValue.delete(), builtAt: new Date(now - 60_000).toISOString() }, false],
      [{ fullAt: now - FULL_REBUILD_MS - 60_000 }, true],
    ];
    for (const [patch, stale] of cases) {
      resetSnapshotState();
      await db.doc("catalog/public").update({ ...patch, rebuildingAt: FieldValue.delete() });
      const res = await quiet(() => resolveSnapshot(db, "public", { now }));
      assert.equal(fullReads(), stale ? 1 : 0, JSON.stringify(patch));
      assert.equal(res.source, stale ? "rebuild" : "snapshot", JSON.stringify(patch));
    }
  });

  it("rebuild 24 jam bersamaan dari banyak instance cuma diklaim dan dibangun sekali", async () => {
    await quiet(() => rebuildSnapshot(db, "public"));
    const before = await version();
    const now = Date.now();
    await db.doc("catalog/public").update({ fullAt: now - FULL_REBUILD_MS - 60_000 });
    const claims = await Promise.all(Array.from({ length: 6 }, () => claimScheduledRebuild(db, "public", now)));
    assert.equal(claims.filter(Boolean).length, 1);
    resetSnapshotState();
    const other = await quiet(() => resolveSnapshot(db, "public", { now: now + 1000 }));
    assert.equal(other.source, "snapshot");
    assert.equal(fullReads(), 0);
    assert.equal(await version(), before);
    assert.equal(await claimScheduledRebuild(db, "public", now + REBUILD_LOCK_MS + 1000), true);
  });

  it("instance yang mengklaim membangun ulang sekali, yang lain tetap pakai snapshot lama", async () => {
    await quiet(() => rebuildSnapshot(db, "public"));
    const now = Date.now();
    await db.doc("catalog/public").update({ fullAt: now - FULL_REBUILD_MS - 60_000 });
    await db.doc("products/p1").update({ price: 17000 });
    const results = [];
    for (let i = 0; i < 4; i++) {
      resetSnapshotState();
      results.push(await quiet(() => resolveSnapshot(db, "public", { now: now + i * 1000 })));
    }
    assert.deepEqual(results.map((r) => r.source), ["rebuild", "snapshot", "snapshot", "snapshot"]);
    assert.ok(results.every((r) => r.payload.products.find((p) => p.id === "p1")?.price === 17000));
    const stored = (await readSnapshot(db, "public"))!;
    assert.equal(stored.meta.rebuildingAt, 0);
    assert.ok(Date.now() - stored.meta.fullAt < 60_000);
  });

  it("patch saat rebuild berjalan mempertahankan kunci rebuildingAt", async () => {
    await quiet(() => rebuildSnapshot(db, "public"));
    const now = Date.now();
    await db.doc("catalog/public").update({ fullAt: now - FULL_REBUILD_MS - 60_000 });
    assert.equal(await claimScheduledRebuild(db, "public", now), true);
    await db.doc("products/p1").update({ price: 13000 });
    await patchCatalogSnapshot(db, { products: ["p1"] });
    assert.equal((await readSnapshot(db, "public"))!.meta.rebuildingAt, now);
    assert.equal(await claimScheduledRebuild(db, "public", now + 1000), false);
  });

  it("snapshot multi-dokumen yang terbaca di tengah patch dibaca ulang, bukan baca penuh", async () => {
    await db.doc("products/p1").update({ description: "x".repeat(300_000) });
    await quiet(() => rebuildSnapshot(db, "public"));
    assert.ok((await readSnapshot(db, "public"))!.meta.parts >= 2);
    resetSnapshotState();
    let raced = false;
    const racing = new Proxy(db, {
      get(target, prop) {
        if (prop === "getAll")
          return async (...args: Parameters<Firestore["getAll"]>) => {
            if (!raced) {
              raced = true;
              await db.doc("products/p2").update({ price: 21000 });
              await patchCatalogSnapshot(db, { products: ["p2"] });
            }
            return target.getAll(...args);
          };
        const v = Reflect.get(target, prop, target);
        return typeof v === "function" ? v.bind(target) : v;
      },
    }) as Firestore;
    const res = await quiet(() => resolveSnapshot(racing, "public"));
    assert.equal(raced, true);
    assert.equal(fullReads(), 0);
    assert.equal(res.source, "snapshot");
    assert.equal(res.payload.products.find((p) => p.id === "p2")?.price, 21000);
  });

  it("emoji di batas potongan dokumen tetap utuh setelah ditulis dan dibaca", async () => {
    for (const pad of [0, 1]) {
      resetSnapshotState();
      const description = "x".repeat(pad) + "\u{1F35C}".repeat(130_000);
      await db.doc("products/p1").update({ description });
      const res = await quiet(() => rebuildSnapshot(db, "public"));
      assert.ok(res.version > 0, `pad ${pad}`);
      const stored = (await readSnapshot(db, "public"))!;
      assert.ok(stored.meta.parts >= 2, `pad ${pad}`);
      assert.equal(stored.payload.products.find((p) => p.id === "p1")?.description, description, `pad ${pad}`);
      assert.equal(catalogHealth().writeFailures, 0, `pad ${pad}`);
    }
  });

  it("snapshot ditulis dan dibaca dari path yang sama", async () => {
    await quiet(() => resolveSnapshot(db, "public"));
    const ids = (await db.collection("catalog").listDocuments()).map((d) => d.id);
    assert.deepEqual(ids, ["public"]);
    assert.ok(await readSnapshot(db, "public"));
  });
});
