import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Batch, Product, Restaurant } from "../types";
import { applyMenuImport, chunkProducts, CHUNK_OPS, IMPORT_LOG_FIELDS, ImportError, isFieldOp, lastMenuImport, splitSnapshot, undoLastMenuImport, type ApplyDeps, type ImportStore, type StoredLog, type WriteOp } from "./apply";
import { buildImportWrites, type ImportSnapshot } from "./plan";
import type { MenuImport } from "./schema";

type Doc = Record<string, unknown>;

class FakeStore implements ImportStore {
  docs = new Map<string, { data: Doc; version: number }>();
  commits: WriteOp[][] = [];
  calls: string[] = [];
  failAt: number | null = null;
  hideExisting = false;
  private clock = 0;

  put(path: string, data: Doc) {
    this.docs.set(path, { data: structuredClone(data), version: ++this.clock });
  }
  get(path: string) {
    return this.docs.get(path)?.data;
  }
  list(collection: string): (Doc & { id: string })[] {
    return [...this.docs.entries()].filter(([p]) => p.split("/").length === 2 && p.startsWith(`${collection}/`)).map(([p, d]) => ({ ...d.data, id: p.split("/")[1] }));
  }
  async restaurants() {
    this.calls.push("restaurants");
    return this.list("restaurants") as unknown as Restaurant[];
  }
  async products(restaurantId: string) {
    this.calls.push(`products:${restaurantId}`);
    return this.list("products").filter((p) => p.restaurantId === restaurantId) as unknown as Product[];
  }
  async minProductPosition() {
    this.calls.push("minPosition");
    const positions = this.list("products").map((p) => p.position).filter((x): x is number => typeof x === "number");
    return positions.length ? Math.min(...positions) : 0;
  }
  async openBatches() {
    this.calls.push("openBatches");
    return this.list("batches").filter((b) => b.status === "open") as unknown as Batch[];
  }
  async exists(path: string) {
    return !this.hideExisting && this.docs.has(path);
  }
  async existing(paths: string[]) {
    return new Set(paths.filter((p) => this.docs.has(p)));
  }
  async importLogs(restaurantId: string) {
    return this.list("adminAudit")
      .filter((l) => l.restaurantId === restaurantId)
      .map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k === "id" || (IMPORT_LOG_FIELDS as readonly string[]).includes(k))) as Doc & { id: string });
  }
  async readLog(id: string): Promise<StoredLog | null> {
    const entry = this.docs.get(`adminAudit/${id}`);
    if (!entry) return null;
    const data = structuredClone(entry.data);
    let snapshot = data.snapshot as ImportSnapshot;
    const parts = typeof data.snapshotParts === "number" ? data.snapshotParts : 0;
    if (parts) snapshot = { ...snapshot, products: Array.from({ length: parts }, (_, i) => (this.get(`adminAudit/${id}/parts/${i}`)?.products as ImportSnapshot["products"]) ?? []).flat() };
    return { ...data, snapshot, id, version: String(entry.version) };
  }
  async commit(ops: WriteOp[]) {
    if (this.failAt !== null && this.commits.length === this.failAt) throw new Error("network");
    const next = new Map(this.docs);
    for (const op of ops) {
      const current = next.get(op.path);
      if (op.type === "create" && current) throw Object.assign(new Error("exists"), { code: 6 });
      if (op.type === "update" && !current) throw Object.assign(new Error("missing"), { code: 5 });
      if (op.ifVersion && String(current?.version) !== op.ifVersion) throw Object.assign(new Error("precondition"), { code: 9 });
      const base = op.type === "update" ? structuredClone(current!.data) : {};
      for (const [k, v] of Object.entries(op.data)) {
        if (!isFieldOp(v)) base[k] = structuredClone(v);
        else if (v.__fieldOp === "delete") delete base[k];
        else if (v.__fieldOp === "serverTime") base[k] = "SERVER_TIME";
        else if (v.__fieldOp === "arrayUnion") base[k] = [...new Set([...((base[k] as string[]) ?? []), v.value])];
        else base[k] = ((base[k] as string[]) ?? []).filter((x) => x !== v.value);
      }
      next.set(op.path, { data: base, version: ++this.clock });
    }
    this.docs = next;
    this.commits.push(ops);
  }
  isConflict(err: unknown) {
    const code = (err as { code?: unknown }).code;
    return code === 6 || code === 9;
  }
}

const restaurant = (id: string, name: string, over: Partial<Restaurant> = {}): Restaurant => ({
  id,
  slug: id.slice(2),
  name,
  description: "",
  coverImage: "",
  logo: "",
  tone: "#fff",
  category: "Dessert",
  location: "Bandung",
  isAvailable: true,
  menuCategories: ["Bolu"],
  createdAt: "2026-10-01",
  feeRule: { amount: 20000, unit: "pcs" },
  ...over,
});

const product = (id: string, restaurantId: string, name: string, over: Partial<Product> = {}): Product => ({
  id,
  restaurantId,
  slug: id,
  name,
  description: "Enak",
  image: "",
  price: 30000,
  jastipFee: 20000,
  feeUnit: "pcs",
  category: "Bolu",
  stock: "in-stock",
  isAvailable: true,
  excludedBatchIds: [],
  popular: false,
  position: -5,
  ...over,
});

function seeded(owned = 20) {
  const store = new FakeStore();
  store.put("restaurants/r-tji", restaurant("r-tji", "Tji Laki 9"));
  store.put("restaurants/r-lain", restaurant("r-lain", "Resto Lain"));
  for (let i = 1; i <= owned; i++) store.put(`products/tji-${i}`, product(`tji-${i}`, "r-tji", `Bolu ${i}`, { position: -i }));
  for (let i = 1; i <= 30; i++) store.put(`products/lain-${i}`, product(`lain-${i}`, "r-lain", `Roti ${i}`, { position: -100 - i }));
  store.put("batches/b-open", { number: 1, name: "Batch 1", status: "open", restaurantIds: ["r-tji", "r-lain"] });
  store.put("batches/b-all", { number: 2, name: "Batch 2", status: "open" });
  return store;
}

function json(products: MenuImport["products"], over: Partial<MenuImport> = {}): MenuImport {
  return { schemaVersion: 1, mode: "merge", restaurant: { name: "Tji Laki 9", slug: "tji" }, products, ...over };
}

function deps(over: Partial<ApplyDeps> = {}) {
  let seq = 0;
  const calls = { revalidate: 0 };
  const d: ApplyDeps = { now: new Date("2026-12-09T03:00:00Z"), at: () => "2026-12-09T10:00", newId: (prefix) => `${prefix}id${++seq}`, revalidate: () => calls.revalidate++, ...over };
  return { d, calls };
}

const decisions = { deactivateIds: [] as string[], addToBatches: true };

const mixed = () =>
  json([
    { name: "Bolu 1", price: 30000 },
    { name: "Bolu 2", price: 35000 },
    { name: "Bolu 3", price: 30000, description: "Baru dan lebih lembut" },
    { name: "Bolu Pandan Baru", price: 40000 },
  ]);

function productOps(store: FakeStore) {
  return store.commits.flat().filter((o) => o.path.startsWith("products/"));
}

describe("import menu: hasil sama dengan sebelum optimasi", () => {
  it("baru, diubah, sama, dan nonaktif identik dengan buildImportWrites yang membaca semua produk", async () => {
    const store = seeded();
    const everything = { restaurants: store.list("restaurants") as unknown as Restaurant[], products: store.list("products") as unknown as Product[], batches: store.list("batches") as unknown as Batch[] };
    const choice = { deactivateIds: ["tji-20", "tji-19"], addToBatches: true };
    const old = buildImportWrites(mixed(), everything, choice, { newId: deps().d.newId, today: "2026-12-09" });
    if ("error" in old) throw new Error(old.error);
    const { d } = deps();
    const res = await applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions: choice, importId: "import-abc-123" }, "owner", d);
    assert.deepEqual(res.summary, old.writes.summary);
    assert.deepEqual(res.summary, { created: 1, updated: 2, deactivated: 2, feeUpdated: 0, unchanged: 1 });
    assert.deepEqual(
      productOps(store).map((o) => [o.type, o.path, o.data]),
      old.writes.products.map((p) => [p.isNew ? "create" : "update", `products/${p.id}`, p.data]),
    );
    assert.equal(store.get("products/tji-2")?.price, 35000);
    assert.equal(store.get("products/tji-20")?.isAvailable, false);
    assert.equal(store.get("products/lain-1")?.price, 30000);
  });

  it("produk baru diberi posisi dari posisi terkecil semua produk tanpa membaca semua produk", async () => {
    const store = seeded();
    await applyMenuImport(store, { data: json([{ name: "Bolu Pandan Baru", price: 40000 }]), targetRestaurantId: null, decisions, importId: "import-pos-1" }, "owner", deps().d);
    const created = productOps(store).find((o) => o.type === "create")!;
    assert.equal(created.data.position, -132);
    assert.deepEqual(store.calls.sort(), ["minPosition", "products:r-tji", "restaurants"]);
  });

  it("resto baru membaca batch open saja dan ikut batch yang punya daftar resto", async () => {
    const store = seeded();
    const res = await applyMenuImport(store, { data: json([{ name: "Kue Baru", price: 10000 }], { restaurant: { name: "Toko Baru" } }), targetRestaurantId: null, decisions, importId: "import-new-resto" }, "owner", deps().d);
    assert.ok(store.calls.includes("openBatches"));
    assert.ok(!store.calls.some((c) => c.startsWith("products:")));
    assert.deepEqual(store.get("batches/b-open")?.restaurantIds, ["r-tji", "r-lain", res.restaurantId]);
    assert.equal(store.get("batches/b-all")?.restaurantIds, undefined);
  });
});

describe("import menu: penulisan", () => {
  it("produk berstatus Sama gak ditulis ulang", async () => {
    const store = seeded();
    const { d, calls } = deps();
    const res = await applyMenuImport(store, { data: json([{ name: "Bolu 1", price: 30000 }, { name: "Bolu 2", price: 30000 }]), targetRestaurantId: null, decisions, importId: "import-same-1" }, "owner", d);
    assert.equal(res.summary.unchanged, 2);
    assert.equal(productOps(store).length, 0);
    assert.equal(store.commits.length, 1);
    assert.deepEqual(store.commits[0].map((o) => o.path), ["adminAudit/menu-import-import-same-1"]);
    assert.equal(calls.revalidate, 1);
  });

  it("batch dipecah maksimal 450 operasi, log dibuat di batch pertama dan progres dicatat tiap batch", async () => {
    const store = seeded(0);
    for (let i = 1; i <= 400; i++) store.put(`products/old-${i}`, product(`old-${i}`, "r-tji", `Lama ${i}`, { position: -i }));
    const many = Array.from({ length: 300 }, (_, i) => ({ name: `Kue ${i + 1}`, price: 10000 + i }));
    const { d, calls } = deps();
    const deactivateIds = Array.from({ length: 400 }, (_, i) => `old-${i + 1}`);
    const res = await applyMenuImport(store, { data: json(many, { mode: "replace" }), targetRestaurantId: null, decisions: { deactivateIds, addToBatches: true }, importId: "import-many-1" }, "owner", d);
    assert.equal(res.summary.created, 300);
    assert.equal(res.summary.deactivated, 400);
    assert.equal(store.commits.length, 2);
    for (const c of store.commits) assert.ok(c.length <= CHUNK_OPS, `batch ${c.length} operasi`);
    const logPath = "adminAudit/menu-import-import-many-1";
    assert.equal(store.commits[0][0].type, "create");
    assert.equal(store.commits[0][0].path, logPath);
    assert.deepEqual(store.commits.map((c) => c.find((o) => o.path === logPath)?.data.appliedProducts), [449, 700]);
    assert.equal(new Set(productOps(store).map((o) => o.path)).size, 700);
    assert.equal(store.get("products/old-400")?.isAvailable, false);
    assert.equal(store.get(logPath)?.status, "done");
    assert.equal(calls.revalidate, 1);
  });

  it("chunkProducts membagi sisa kapasitas batch pertama lalu per kapasitas penuh", () => {
    assert.deepEqual(chunkProducts(0, 447, 449), [0]);
    assert.deepEqual(chunkProducts(10, 447, 449), [10]);
    assert.deepEqual(chunkProducts(1000, 447, 449), [447, 896, 1000]);
  });

  it("snapshot undo dipecah jadi beberapa dokumen kalau mendekati 1 MiB dan undo tetap utuh", async () => {
    const store = seeded(0);
    const long = "x".repeat(4000);
    for (let i = 1; i <= 300; i++) store.put(`products/big-${i}`, product(`big-${i}`, "r-tji", `Kue ${i}`, { description: long, position: -i }));
    const res = await applyMenuImport(store, { data: json(Array.from({ length: 300 }, (_, i) => ({ name: `Kue ${i + 1}`, price: 50000, description: "Pendek" }))), targetRestaurantId: null, decisions, importId: "import-big-snap" }, "owner", deps().d);
    const log = store.get(`adminAudit/${res.logId}`)!;
    assert.ok(typeof log.snapshotParts === "number" && log.snapshotParts >= 2);
    for (let i = 0; i < (log.snapshotParts as number); i++) assert.ok(JSON.stringify(store.get(`adminAudit/${res.logId}/parts/${i}`)).length < 1_000_000);
    assert.equal(store.get("products/big-7")?.description, "Pendek");
    await undoLastMenuImport(store, "r-tji", "owner", deps({ now: new Date("2026-12-09T04:00:00Z") }).d);
    assert.equal(store.get("products/big-7")?.description, long);
    assert.equal(store.get("products/big-300")?.price, 30000);
  });

  it("splitSnapshot menjaga urutan dan batas ukuran", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ i, pad: "y".repeat(100) }));
    const parts = splitSnapshot(items, 350);
    assert.deepEqual(parts.flat(), items);
    for (const p of parts) assert.ok(JSON.stringify(p).length <= 360);
  });
});

describe("import menu: idempotent dan gagal di tengah", () => {
  it("importId yang sama ditolak dan gak menulis apa pun", async () => {
    const store = seeded();
    const input = { data: mixed(), targetRestaurantId: null, decisions, importId: "import-dup-1" };
    await applyMenuImport(store, input, "owner", deps().d);
    const before = store.commits.length;
    const { d, calls } = deps();
    await assert.rejects(applyMenuImport(store, input, "owner", d), (err: unknown) => err instanceof ImportError && err.status === 409);
    assert.equal(store.commits.length, before);
    assert.equal(calls.revalidate, 0);
  });

  it("dua request bersamaan dengan importId sama: batch kedua gagal di create log dan gak ada data tertulis", async () => {
    const store = seeded();
    const input = { data: mixed(), targetRestaurantId: null, decisions, importId: "import-race-1" };
    await applyMenuImport(store, input, "owner", deps().d);
    store.hideExisting = true;
    const snapshot = JSON.stringify([...store.docs.entries()].map(([p, e]) => [p, e.data]));
    await assert.rejects(applyMenuImport(store, input, "owner", deps().d), (err: unknown) => err instanceof ImportError && err.status === 409);
    assert.equal(JSON.stringify([...store.docs.entries()].map(([p, e]) => [p, e.data])), snapshot);
  });

  it("gagal di batch pertama: gak ada yang berubah dan revalidate gak dipanggil", async () => {
    const store = seeded();
    store.failAt = 0;
    const { d, calls } = deps();
    await assert.rejects(applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions, importId: "import-fail-0" }, "owner", d), /Gak ada yang berubah/);
    assert.equal(store.get("products/tji-2")?.price, 30000);
    assert.equal(calls.revalidate, 0);
  });

  it("gagal di tengah: batch yang sudah tertulis tercatat di log, import terakhir ditandai sebagian, dan undo cuma mengembalikan yang tertulis", async () => {
    const store = seeded(0);
    for (let i = 1; i <= 600; i++) store.put(`products/k-${i}`, product(`k-${i}`, "r-tji", `Kue ${i}`, { position: -i }));
    store.failAt = 1;
    const { d, calls } = deps();
    const deactivateIds = Array.from({ length: 300 }, (_, i) => `k-${i + 301}`);
    await assert.rejects(applyMenuImport(store, { data: json(Array.from({ length: 300 }, (_, i) => ({ name: `Kue ${i + 1}`, price: 45000 }))), targetRestaurantId: null, decisions: { deactivateIds, addToBatches: true }, importId: "import-half-1" }, "owner", d), (err: unknown) => err instanceof ImportError && /449 dari 600/.test(err.message));
    assert.equal(calls.revalidate, 1);
    assert.equal(store.get("products/k-1")?.price, 45000);
    assert.equal(store.get("products/k-600")?.isAvailable, true);
    const last = await lastMenuImport(store, "r-tji");
    assert.equal(last?.partial, true);
    store.failAt = null;
    const undone = await undoLastMenuImport(store, "r-tji", "owner", deps({ now: new Date("2026-12-09T05:00:00Z") }).d);
    assert.equal(undone.restored, 449);
    assert.equal(store.get("products/k-1")?.price, 30000);
    assert.equal((await lastMenuImport(store, "r-tji"))?.undone, true);
  });
});

describe("import menu: undo dan riwayat", () => {
  it("undo mengembalikan field, menonaktifkan produk baru, dan gak bisa diulang", async () => {
    const store = seeded();
    await applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions: { deactivateIds: ["tji-20"], addToBatches: true }, importId: "import-undo-1" }, "owner", deps().d);
    const created = productOps(store).find((o) => o.type === "create")!.path;
    const { d, calls } = deps({ now: new Date("2026-12-09T04:00:00Z") });
    const res = await undoLastMenuImport(store, "r-tji", "owner", d);
    assert.equal(res.restored, 4);
    assert.equal(store.get("products/tji-2")?.price, 30000);
    assert.equal(store.get("products/tji-3")?.description, "Enak");
    assert.equal(store.get("products/tji-20")?.isAvailable, true);
    assert.equal(store.get(created)?.isAvailable, false);
    assert.equal(calls.revalidate, 1);
    await assert.rejects(undoLastMenuImport(store, "r-tji", "owner", d), (err: unknown) => err instanceof ImportError && err.status === 409);
  });

  it("undo bersamaan: yang kedua ditolak lewat versi log", async () => {
    const store = seeded();
    await applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions, importId: "import-undo-race" }, "owner", deps().d);
    const original = store.readLog.bind(store);
    let stale: StoredLog | null = null;
    store.readLog = async (id) => stale ?? (stale = await original(id));
    await undoLastMenuImport(store, "r-tji", "owner", deps().d);
    await assert.rejects(undoLastMenuImport(store, "r-tji", "owner", deps().d), (err: unknown) => err instanceof ImportError && err.status === 409);
  });

  it("respons apply membawa import terakhir, dan riwayat dibaca tanpa field snapshot", async () => {
    const store = seeded();
    const res = await applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions, importId: "import-last-1" }, "owner", deps().d);
    assert.deepEqual(res.last, await lastMenuImport(store, "r-tji"));
    assert.equal(res.last.partial, false);
    assert.ok(!(IMPORT_LOG_FIELDS as readonly string[]).includes("snapshot"));
  });

  it("log import lama tanpa appliedProducts tetap bisa dibatalkan seluruhnya", async () => {
    const store = seeded();
    const res = await applyMenuImport(store, { data: mixed(), targetRestaurantId: null, decisions, importId: "import-legacy" }, "owner", deps().d);
    const log = store.get(`adminAudit/${res.logId}`)!;
    delete log.appliedProducts;
    delete log.status;
    const undone = await undoLastMenuImport(store, "r-tji", "owner", deps().d);
    assert.equal(undone.restored, 3);
  });
});
