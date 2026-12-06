import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { labelGroups, notaLines, printableOrders } from "./print";
import { aggregateShopping, groupProgress, nextStatus, PACKING_STATUS, parseActualTotal, planFinish, planStart, planStockOut, shoppingExpense, suggestShortage } from "./shopping";
import type { Order, OrderItem, Product } from "./types";

const NOW = "2026-12-06T10:00";

function item(patch: Partial<OrderItem> & Pick<OrderItem, "productId">): OrderItem {
  return { restaurantId: "r-a", restaurantName: "Resto A", name: patch.productId, price: 20000, jastipFee: 10000, feeUnit: "pcs", qty: 1, ...patch };
}

function order(id: string, patch: Partial<Order> = {}): Order {
  const items = patch.items ?? [item({ productId: "p1" })];
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const jastipTotal = items.reduce((s, i) => s + i.jastipFee * i.qty, 0);
  return {
    id,
    createdAt: "2026-12-05T09:00",
    customerId: "u1",
    customerName: `Customer ${id}`,
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "b1",
    restaurantIds: ["r-a"],
    items,
    subtotal,
    jastipTotal,
    deliveryFee: 0,
    total: subtotal + jastipTotal,
    paymentMethod: { type: "bank", provider: "bca" },
    status: "processing",
    paymentStatus: "paid",
    ...patch,
  };
}

function product(id: string, patch: Partial<Product> = {}): Product {
  return {
    id,
    restaurantId: "r-a",
    slug: id,
    name: `Produk ${id}`,
    description: "",
    image: "",
    price: 20000,
    jastipFee: 10000,
    feeUnit: "pcs",
    category: "Menu",
    stock: "in-stock",
    isAvailable: true,
    batchIds: ["b1"],
    ...patch,
  };
}

describe("mulai belanja", () => {
  it("cuma order lunas yang diproses, yang belum lunas gak ikut", () => {
    const orders = [
      order("SNB-1", { paymentStatus: "paid", status: "processing" }),
      order("SNB-2", { paymentStatus: "paid", status: "awaiting-payment" }),
      order("SNB-3", { paymentStatus: "unpaid", status: "awaiting-payment" }),
      order("SNB-4", { paymentStatus: "proof-submitted", status: "awaiting-payment" }),
      order("SNB-5", { paymentStatus: "paid", status: "cancelled" }),
      order("SNB-6", { paymentStatus: "paid", status: "shopping" }),
      order("SNB-7", { paymentStatus: "paid", batchId: "b2" }),
      order("SNB-8", { paymentStatus: "paid", cancelRequest: { reason: "salah", requestedAt: NOW, status: "pending" } }),
    ];
    const plan = planStart(orders, "b1");
    assert.deepEqual(plan.start.map((o) => o.id), ["SNB-1", "SNB-2"]);
    assert.deepEqual(plan.unpaid.map((o) => o.id), ["SNB-3", "SNB-4"]);
    assert.deepEqual(plan.pendingCancel.map((o) => o.id), ["SNB-8"]);
    assert.equal(plan.shopping, 1);
  });

  it("selesai belanja mindahin order shopping ke status berikutnya di ORDER_FLOW", () => {
    assert.equal(nextStatus("shopping"), "ready-to-ship");
    assert.equal(PACKING_STATUS, "ready-to-ship");
    const plan = planFinish([order("SNB-1", { status: "shopping" }), order("SNB-2", { status: "processing" })], "b1");
    assert.deepEqual(plan.finish.map((o) => o.id), ["SNB-1"]);
  });
});

describe("agregasi item per resto", () => {
  const orders = [
    order("SNB-1", { status: "shopping", createdAt: "2026-12-05T08:00", items: [item({ productId: "p1", qty: 2 }), item({ productId: "p2", restaurantId: "r-b", restaurantName: "Resto B", qty: 1 })] }),
    order("SNB-2", { status: "shopping", createdAt: "2026-12-05T11:00", items: [item({ productId: "p1", qty: 3 }), item({ productId: "p3", qty: 1, stockOut: { action: "refund", amount: 30000, status: "pending", at: NOW, by: "a" } })] }),
    order("SNB-3", { status: "processing", items: [item({ productId: "p1", qty: 10 })] }),
    order("SNB-4", { status: "shopping", batchId: "b2", items: [item({ productId: "p1", qty: 10 })] }),
  ];

  it("jumlahin qty per produk per resto dari order shopping di batch itu aja", () => {
    const groups = aggregateShopping(orders, "b1", {
      restaurants: [
        { id: "r-a", name: "Resto A", address: "Jl. Merdeka 1", hours: "08.00-20.00", location: "Bandung" },
        { id: "r-b", name: "Resto B", location: "Bandung" },
      ],
      products: [{ id: "p1", unit: "box isi 6" }],
    });
    assert.deepEqual(
      groups.map((g) => [g.name, g.items.map((i) => [i.productId, i.qty, i.unit])]),
      [
        ["Resto A", [["p1", 5, "box isi 6"]]],
        ["Resto B", [["p2", 1, "pcs"]]],
      ],
    );
    assert.equal(groups[0].address, "Jl. Merdeka 1");
  });

  it("order yang berisi item diurutkan dari paling baru", () => {
    const [a] = aggregateShopping(orders, "b1");
    assert.deepEqual(a.items[0].orders.map((o) => o.orderId), ["SNB-2", "SNB-1"]);
  });

  it("progress resto ngitung item yang udah dicentang atau kebeli penuh", () => {
    const groups = aggregateShopping(
      [order("SNB-1", { status: "shopping", items: [item({ productId: "p1", qty: 2 }), item({ productId: "p2", qty: 3 }), item({ productId: "p3", qty: 1 })] })],
      "b1",
    );
    const state = { items: { p1: { bought: 2, done: false }, p2: { bought: 1, done: false }, p3: { bought: 0, done: true } } };
    assert.deepEqual(groupProgress(groups[0], state), { done: 2, total: 3 });
  });
});

describe("stok habis", () => {
  const orders = [
    order("SNB-1", { status: "shopping", createdAt: "2026-12-05T08:00", items: [item({ productId: "p1", qty: 2 })] }),
    order("SNB-2", { status: "shopping", createdAt: "2026-12-05T10:00", items: [item({ productId: "p1", qty: 1 })] }),
    order("SNB-3", { status: "shopping", createdAt: "2026-12-05T12:00", items: [item({ productId: "p1", qty: 1 })] }),
  ];

  it("saran kekurangan ambil dari order paling baru sampai jumlahnya ketutup", () => {
    const [group] = aggregateShopping(orders, "b1");
    assert.deepEqual(suggestShortage(group.items[0].orders, 2), ["SNB-3", "SNB-2"]);
    assert.deepEqual(suggestShortage(group.items[0].orders, 3), ["SNB-3", "SNB-2", "SNB-1"]);
  });

  it("refund cuma kena ke order yang dipilih dan dicatat pending", () => {
    const plan = planStockOut(orders, { productId: "p1", orderIds: ["SNB-3", "SNB-1"], action: "refund" }, "admin", NOW);
    assert.ok(!("error" in plan));
    assert.deepEqual(plan.updates.map((u) => u.orderId), ["SNB-3", "SNB-1"]);
    const items = plan.updates[1].patch.items as OrderItem[];
    assert.deepEqual(items[0].stockOut, { action: "refund", amount: 60000, status: "pending", at: NOW, by: "admin" });
  });

  it("ganti varian harga sama dari resto yang sama diterima", () => {
    const plan = planStockOut(orders, { productId: "p1", orderIds: ["SNB-2"], action: "replace", replacement: product("p9") }, "admin", NOW);
    assert.ok(!("error" in plan));
    const [next] = plan.updates[0].patch.items as OrderItem[];
    assert.equal(next.productId, "p9");
    assert.deepEqual(next.stockOut, { action: "replace", from: { productId: "p1", name: "p1", price: 20000 }, at: NOW, by: "admin" });
  });

  it("ganti varian lebih mahal bikin tagihan tambahan per order", () => {
    let n = 0;
    const plan = planStockOut(orders, { productId: "p1", orderIds: ["SNB-2", "SNB-3"], action: "replace", replacement: product("p9", { price: 21000 }), newChargeId: () => `xcabcdef${n++}` }, "admin", NOW);
    assert.ok(!("error" in plan));
    assert.equal(plan.updates.length, 2);
    const charges = plan.updates[0].patch.extraCharges as { id: string; amount: number; status: string }[];
    assert.equal(charges.length, 1);
    assert.equal(charges[0].amount, 1000);
    assert.equal(charges[0].status, "unpaid");
  });

  it("ganti varian lebih murah tanpa pilihan penyelesaian ditolak dan gak ada order yang berubah", () => {
    const plan = planStockOut(orders, { productId: "p1", orderIds: ["SNB-2", "SNB-3"], action: "replace", replacement: product("p9", { price: 15000 }) }, "admin", NOW);
    assert.ok("error" in plan);
    assert.match(plan.error, /refund|kesepakatan/i);
  });

  it("ganti varian dari resto lain ditolak", () => {
    const plan = planStockOut(orders, { productId: "p1", orderIds: ["SNB-2"], action: "replace", replacement: product("p9", { restaurantId: "r-b" }) }, "admin", NOW);
    assert.ok("error" in plan);
  });

  it("nolak kalau gak ada order dipilih, order gak dikenal, atau aksi gak valid", () => {
    assert.ok("error" in planStockOut(orders, { productId: "p1", orderIds: [], action: "refund" }, "a", NOW));
    assert.ok("error" in planStockOut(orders, { productId: "p1", orderIds: ["SNB-404"], action: "refund" }, "a", NOW));
    assert.ok("error" in planStockOut(orders, { productId: "p1", orderIds: ["SNB-1"], action: "hapus" }, "a", NOW));
  });
});

describe("total belanja aktual ke Finance", () => {
  it("id pengeluaran tetap per batch dan resto, jadi edit gak bikin dobel", () => {
    const batch = { id: "b14", number: 14 };
    const resto = { id: "r-roti-macan", name: "Roti Macan" };
    const first = shoppingExpense(batch, resto, 350000);
    const edited = shoppingExpense(batch, resto, 365000);
    assert.equal(first.id, edited.id);
    assert.equal(first.id, "shopping-b14-r-roti-macan");
    assert.deepEqual(edited.data, { label: "Belanja Roti Macan · Batch #14", amount: 365000, batchId: "b14", restaurantId: "r-roti-macan", source: "shopping" });
  });

  it("dikosongin atau 0 berarti pengeluarannya dihapus", () => {
    assert.equal(shoppingExpense({ id: "b14" }, { id: "r1", name: "X" }, null).data, null);
    assert.equal(shoppingExpense({ id: "b14" }, { id: "r1", name: "X" }, 0).data, null);
  });

  it("validasi nominal", () => {
    assert.deepEqual(parseActualTotal(""), { amount: null });
    assert.deepEqual(parseActualTotal(125000), { amount: 125000 });
    assert.ok("error" in parseActualTotal(-1));
    assert.ok("error" in parseActualTotal(1.5));
    assert.ok("error" in parseActualTotal("125000"));
  });
});

describe("filter print", () => {
  const orders = [
    order("SNB-1", { status: "ready-to-ship", createdAt: "2026-12-05T08:00" }),
    order("SNB-2", { status: "ready-to-ship", createdAt: "2026-12-05T09:00", printedAt: "2026-12-06T08:00" }),
    order("SNB-3", { status: "shopping", createdAt: "2026-12-05T07:00" }),
    order("SNB-4", { status: "cancelled" }),
    order("SNB-5", { status: "ready-to-ship", batchId: "b2" }),
  ];

  it("semua order batch, tanpa yang dibatalkan, urut dari yang paling lama", () => {
    assert.deepEqual(printableOrders(orders, { batchId: "b1", filter: "all" }).map((o) => o.id), ["SNB-3", "SNB-1", "SNB-2"]);
  });

  it("hanya status packing", () => {
    assert.deepEqual(printableOrders(orders, { batchId: "b1", filter: "packing" }).map((o) => o.id), ["SNB-1", "SNB-2"]);
  });

  it("yang belum pernah dicetak", () => {
    assert.deepEqual(printableOrders(orders, { batchId: "b1", filter: "unprinted" }).map((o) => o.id), ["SNB-3", "SNB-1"]);
  });

  it("mode satu order abaikan filter", () => {
    assert.deepEqual(printableOrders(orders, { orderId: "SNB-2", filter: "unprinted" }).map((o) => o.id), ["SNB-2"]);
    assert.deepEqual(printableOrders(orders, { filter: "all" }), []);
  });

  it("label nyembunyiin item refund dan nampilin info ganti varian, nota ngitung refund", () => {
    const o = order("SNB-9", {
      items: [
        item({ productId: "p1", name: "Roti Keju", qty: 2 }),
        item({ productId: "p2", name: "Roti Coklat", qty: 1, stockOut: { action: "replace", from: { productId: "p0", name: "Roti Pandan" }, at: NOW, by: "a" } }),
        item({ productId: "p3", name: "Roti Sosis", qty: 1, stockOut: { action: "refund", amount: 30000, status: "pending", at: NOW, by: "a" } }),
      ],
    });
    assert.deepEqual(labelGroups(o, [product("p1", { unit: "pcs" })]), [
      {
        restaurant: "Resto A",
        items: [
          { name: "Roti Keju", qty: 2, unit: "pcs", replacedFrom: undefined },
          { name: "Roti Coklat", qty: 1, unit: "pcs", replacedFrom: "Roti Pandan" },
        ],
      },
    ]);
    const nota = notaLines(o);
    assert.equal(nota.total, 120000);
    assert.equal(nota.refundTotal, 30000);
    assert.equal(nota.net, 90000);
  });
});
