import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReorder, planReorder } from "./reorder";
import type { Batch, Order, OrderItem, Product, Restaurant } from "./types";

function item(patch: Partial<OrderItem> & Pick<OrderItem, "productId">): OrderItem {
  return { restaurantId: "r-a", restaurantName: "Resto A", name: `Menu ${patch.productId}`, price: 20000, jastipFee: 10000, feeUnit: "pcs", qty: 1, ...patch };
}

function product(id: string, patch: Partial<Product> = {}): Product {
  return { id, restaurantId: "r-a", slug: id, name: `Menu ${id}`, description: "", image: "", price: 20000, jastipFee: 10000, feeUnit: "pcs", category: "Menu", stock: "in-stock", isAvailable: true, batchIds: ["b2"], ...patch };
}

function restaurant(id: string, patch: Partial<Restaurant> = {}): Restaurant {
  return {
    id,
    slug: id,
    name: `Resto ${id}`,
    description: "",
    coverImage: "",
    logo: "",
    tone: "",
    category: "Roti & Kue",
    location: "Bandung",
    isAvailable: true,
    menuCategories: [],
    createdAt: "2026-01-01",
    feeRule: { amount: 10000, unit: "pcs" },
    ...patch,
  } as Restaurant;
}

function batch(id: string, patch: Partial<Batch> = {}): Batch {
  return { id, number: 2, name: id, shoppingDate: "2026-12-10", deadline: "2026-12-09T20:00", status: "open", capacity: 50, ...patch };
}

const order = (items: OrderItem[], status: Order["status"] = "completed") => ({ items, status });

describe("pesan lagi", () => {
  it("cuma buat pesanan selesai atau dibatalkan", () => {
    assert.equal(canReorder({ status: "completed" }), true);
    assert.equal(canReorder({ status: "cancelled" }), true);
    assert.equal(canReorder({ status: "processing" }), false);
    assert.equal(canReorder({ status: "pending-confirmation" }), false);
  });

  it("menu yang masih ada masuk dengan harga terbaru dan ditandai kalau berubah", () => {
    const plan = planReorder(order([item({ productId: "p1", qty: 2 }), item({ productId: "p2", price: 15000 })]), {
      products: [product("p1"), product("p2", { price: 18000 })],
      restaurants: [restaurant("r-a")],
      batches: [batch("b1", { status: "closed" }), batch("b2")],
    });
    assert.equal(plan.batchId, "b2");
    assert.equal(plan.unavailable.length, 0);
    const p1 = plan.available.find((l) => l.productId === "p1")!;
    const p2 = plan.available.find((l) => l.productId === "p2")!;
    assert.equal(p1.qty, 2);
    assert.equal(p1.priceChanged, false);
    assert.equal(p2.price, 18000);
    assert.equal(p2.oldPrice, 15000);
    assert.equal(p2.priceChanged, true);
  });

  it("perubahan fee juga ditandai", () => {
    const plan = planReorder(order([item({ productId: "p1", jastipFee: 8000 })]), {
      products: [product("p1")],
      restaurants: [restaurant("r-a", { feeRule: { amount: 12000, unit: "pcs" } })],
      batches: [batch("b2")],
    });
    assert.equal(plan.available[0].jastipFee, 12000);
    assert.equal(plan.available[0].oldFee, 8000);
    assert.equal(plan.available[0].priceChanged, true);
  });

  it("menu yang gak tersedia dikasih alasannya", () => {
    const plan = planReorder(
      order([item({ productId: "gone" }), item({ productId: "soldout" }), item({ productId: "closed-resto", restaurantId: "r-x" }), item({ productId: "nobatch" }), item({ productId: "ok" })]),
      {
        products: [product("soldout", { stock: "sold-out" }), product("closed-resto", { restaurantId: "r-x" }), product("nobatch", { batchIds: ["b1"] }), product("ok")],
        restaurants: [restaurant("r-a"), restaurant("r-x", { isAvailable: false })],
        batches: [batch("b1", { status: "closed" }), batch("b2")],
      },
    );
    const reason = (name: string) => plan.unavailable.find((u) => u.name === name)?.reason;
    assert.equal(reason("Menu gone"), "Menu ini udah gak dijual");
    assert.equal(reason("Menu soldout"), "Lagi habis");
    assert.equal(reason("Menu closed-resto"), "Restonya lagi gak tersedia");
    assert.equal(reason("Menu nobatch"), "Belum ada batch buka buat menu ini");
    assert.deepEqual(plan.available.map((l) => l.productId), ["ok"]);
  });

  it("pilih batch yang nampung menu paling banyak", () => {
    const plan = planReorder(order([item({ productId: "a" }), item({ productId: "b" }), item({ productId: "c" })]), {
      products: [product("a", { batchIds: ["b2", "b3"] }), product("b", { batchIds: ["b3"] }), product("c", { batchIds: ["b2"] })],
      restaurants: [restaurant("r-a")],
      batches: [batch("b2"), batch("b3", { shoppingDate: "2026-12-12" })],
    });
    assert.equal(plan.available.length, 2);
    assert.equal(plan.unavailable.length, 1);
    assert.equal(plan.unavailable[0].reason, "Gak ada di batch yang sama dengan menu lainnya");
  });

  it("item yang dulu diganti varian dipesan pakai menu aslinya, qty digabung", () => {
    const plan = planReorder(
      order([item({ productId: "p1", qty: 1 }), item({ productId: "alt", qty: 2, stockOut: { action: "replace", from: { productId: "p1", name: "Menu p1" }, at: "", by: "" } })]),
      { products: [product("p1"), product("alt")], restaurants: [restaurant("r-a")], batches: [batch("b2")] },
    );
    assert.deepEqual(plan.available.map((l) => [l.productId, l.qty]), [["p1", 3]]);
  });

  it("semua gak tersedia berarti gak ada batch", () => {
    const plan = planReorder(order([item({ productId: "gone" })]), { products: [], restaurants: [], batches: [batch("b2")] });
    assert.equal(plan.batchId, null);
    assert.equal(plan.available.length, 0);
  });
});
