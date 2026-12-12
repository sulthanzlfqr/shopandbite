import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatNotifyMessage } from "./notify/messages";
import { parseCreateOrder } from "./order-input";
import { orderFromDoc } from "./data/order-doc";
import { labelGroups, notaLines } from "./print";
import { planReorder } from "./reorder";
import {
  MAX_RESTAURANT_NOTE,
  notesForOrder,
  orderRestaurantNotes,
  parseRestaurantNotes,
  readStoredNotes,
  restaurantNoteLabel,
  withNote,
} from "./restaurant-notes";
import { aggregateShopping } from "./shopping";
import { listStores } from "./shopping-hub";
import { TERMS_VERSION } from "./terms";
import type { Order, OrderItem } from "./types";
import { itemSummary } from "./wa-templates";

function item(patch: Partial<OrderItem> & Pick<OrderItem, "productId">): OrderItem {
  return { restaurantId: "r-a", restaurantName: "Resto A", name: patch.productId, price: 20000, jastipFee: 10000, feeUnit: "pcs", qty: 1, ...patch };
}

function order(id: string, patch: Partial<Order> = {}): Order {
  const items = patch.items ?? [item({ productId: "p1" }), item({ productId: "p2", restaurantId: "r-b", restaurantName: "Resto B" })];
  return {
    id,
    createdAt: "2026-12-05T09:00",
    customerId: "u1",
    customerName: `Customer ${id}`,
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "b1",
    restaurantIds: ["r-a", "r-b"],
    items,
    subtotal: 40000,
    jastipTotal: 20000,
    deliveryFee: 0,
    total: 60000,
    paymentMethod: { type: "bank", provider: "bca" },
    status: "shopping",
    paymentStatus: "paid",
    ...patch,
  };
}

const body = {
  customerName: "Nadia",
  whatsapp: "081311223344",
  delivery: "pickup",
  paymentMethod: { type: "bank", provider: "bca" },
  items: [{ productId: "p1", qty: 1 }],
  batchId: "b1",
  termsAccepted: true,
  termsVersion: TERMS_VERSION,
};

describe("catatan per resto: validasi server", () => {
  it("tanpa catatan tetap valid dan catatan umum gak berubah", () => {
    const ok = parseCreateOrder({ ...body, notes: "Taruh di pos satpam" });
    assert.ok(!("error" in ok));
    assert.deepEqual(ok.restaurantNotes, {});
    assert.equal(ok.notes, "Taruh di pos satpam");
  });

  it("catatan dirapikan, yang kosong dibuang", () => {
    const ok = parseCreateOrder({ ...body, restaurantNotes: { "r-a": "  Gula sedikit\r\nyang anget  ", "r-b": "   " } });
    assert.ok(!("error" in ok));
    assert.deepEqual(ok.restaurantNotes, { "r-a": "Gula sedikit\nyang anget" });
  });

  it("batas 200 karakter tepat: 200 lolos, 201 ditolak", () => {
    assert.ok(!("error" in parseRestaurantNotes({ "r-a": "a".repeat(MAX_RESTAURANT_NOTE) })));
    assert.deepEqual(parseRestaurantNotes({ "r-a": "a".repeat(MAX_RESTAURANT_NOTE + 1) }), { error: "Catatan per resto maksimal 200 karakter." });
    assert.ok(!("error" in parseRestaurantNotes({ "r-a": "🍞".repeat(MAX_RESTAURANT_NOTE) })));
  });

  it("tipe salah ditolak", () => {
    assert.deepEqual(parseRestaurantNotes({ "r-a": 12 }), { error: "Catatan per resto harus berupa teks." });
    assert.ok("error" in parseRestaurantNotes("catatan"));
    assert.ok("error" in parseRestaurantNotes(["a"]));
    assert.ok("error" in parseRestaurantNotes({ "../x": "a" }));
    assert.ok("error" in parseCreateOrder({ ...body, restaurantNotes: { "r-a": { x: 1 } } }));
  });

  it("restoran yang gak ada di order gak ikut tersimpan", () => {
    assert.deepEqual(notesForOrder({ "r-a": "x", "r-z": "y" }, ["r-a", "r-b"]), { "r-a": "x" });
  });

  it("order dari Firestore membaca restaurantNotes dan membuang nilai aneh", () => {
    const o = orderFromDoc("SNB-1", { ...order("SNB-1"), restaurantNotes: { "r-a": "Pedas", "r-b": 5 } } as never);
    assert.deepEqual(o.restaurantNotes, { "r-a": "Pedas" });
    const none = orderFromDoc("SNB-2", { ...order("SNB-2") } as never);
    assert.equal(none.restaurantNotes, undefined);
  });
});

describe("catatan per resto: keranjang", () => {
  it("localStorage rusak atau berisi data aneh gak bikin error", () => {
    assert.deepEqual(readStoredNotes("{bukan json"), {});
    assert.deepEqual(readStoredNotes(null), {});
    assert.deepEqual(readStoredNotes(JSON.stringify(["x"])), {});
    assert.deepEqual(readStoredNotes(JSON.stringify({ "r-a": "ok", "r-b": 3, "bad/id": "x" })), { "r-a": "ok" });
  });

  it("withNote memotong di 200 karakter dan menghapus catatan kosong", () => {
    const n = withNote({}, "r-a", "x".repeat(250));
    assert.equal(n["r-a"].length, MAX_RESTAURANT_NOTE);
    assert.deepEqual(withNote(n, "r-a", "  "), {});
    assert.equal(restaurantNoteLabel("Roti Macan"), "Catatan untuk Roti Macan");
  });

  it("pesan lagi gak membawa catatan lama", () => {
    const plan = planReorder(order("SNB-1", { restaurantNotes: { "r-a": "Gula sedikit" } }), { products: [], restaurants: [], batches: [] });
    assert.equal(JSON.stringify(plan).includes("Gula sedikit"), false);
  });
});

describe("catatan per resto: tampilan", () => {
  const o = order("SNB-9", { restaurantNotes: { "r-b": "Pilih yang *anget* <b>ya</b>" } });

  it("urutan catatan mengikuti item order", () => {
    assert.deepEqual(orderRestaurantNotes(o), [{ restaurantId: "r-b", restaurant: "Resto B", note: "Pilih yang *anget* <b>ya</b>" }]);
  });

  it("ringkasan item WA menyertakan catatan di grup resto yang benar dan format WA dinetralkan", () => {
    const text = itemSummary(o);
    const [a, b] = text.split("\n\n");
    assert.ok(a.startsWith("*Resto A*"));
    assert.equal(a.includes("Catatan"), false);
    assert.ok(b.startsWith("*Resto B*"));
    assert.ok(b.includes("📝 Catatan: Pilih yang *​anget*​ <b>ya</b>"));
  });

  it("notif Telegram order baru meng-escape catatan", () => {
    const msg = formatNotifyMessage({
      type: "order",
      orderId: "SNB-9",
      customerName: "Nadia",
      total: 60000,
      restaurants: [{ name: "Resto B", qty: 1, note: "<script>alert(1)</script> & anget" }],
      delivery: "pickup",
      batch: "Batch #1",
    });
    assert.ok(msg.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; anget"));
    assert.equal(msg.includes("<script>"), false);
  });

  it("notif dadakan dan prioritas juga membawa catatan", () => {
    const restaurants = [{ name: "Resto B", items: [{ name: "Roti", qty: 1 }], note: "Yang anget" }];
    const d = formatNotifyMessage({ type: "dadakan", orderId: "SNB-D", customerName: "N", total: 1, requestedDate: "2026-12-12", confirmBy: "2026-12-11T10:00", restaurants, delivery: "pickup" });
    const p = formatNotifyMessage({ type: "prioritas", orderId: "SNB-P", customerName: "N", total: 1, deliverBy: "2026-12-12T10:00", confirmBy: "2026-12-11T10:00", priorityFee: 0, hoursUnknown: [], restaurants, delivery: "pickup" });
    assert.ok(d.includes("Yang anget"));
    assert.ok(p.includes("Yang anget"));
  });

  it("label dan nota print membawa catatan per resto", () => {
    const groups = labelGroups(o);
    assert.equal(groups.find((g) => g.restaurant === "Resto B")?.note, "Pilih yang *anget* <b>ya</b>");
    assert.equal(groups.find((g) => g.restaurant === "Resto A")?.note, undefined);
    assert.deepEqual(notaLines(o).restaurantNotes.map((n) => n.restaurant), ["Resto B"]);
  });

  it("mode belanja dan Shopping List menaruh catatan di grup resto terkait", () => {
    const orders = [o, order("SNB-1", { restaurantNotes: { "r-b": "Tanpa gula" } }), order("SNB-2")];
    const groups = aggregateShopping(orders, "b1");
    assert.deepEqual(groups.find((g) => g.restaurantId === "r-a")?.notes, []);
    assert.deepEqual(groups.find((g) => g.restaurantId === "r-b")?.notes.map((n) => n.orderId), ["SNB-1", "SNB-9"]);
    const stores = listStores(orders);
    assert.deepEqual(stores.find((s) => s.store === "Resto B")?.notes.map((n) => n.note), ["Tanpa gula", "Pilih yang *anget* <b>ya</b>"]);
    assert.deepEqual(stores.find((s) => s.store === "Resto A")?.notes, []);
  });
});
