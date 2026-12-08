import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { printableOrders } from "./print";
import { aggregateShopping, planFinish, planStart } from "./shopping";
import {
  antriToday,
  combinedKey,
  combinedMembers,
  combinedOrders,
  DEFAULT_HUB_FILTER,
  filterGroups,
  hubHref,
  hubOrders,
  hubProgress,
  hubSubtitle,
  hubTitle,
  listStores,
  parseHubParams,
  shoppingGroups,
  shoppingKeyMatch,
} from "./shopping-hub";
import type { Batch, Order, OrderItem, ShoppingState } from "./types";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const TODAY = "2026-12-19";

const batch = (id: string, number: number, shoppingDate: string): Batch => ({ id, number, name: "Weekend Hunt", shoppingDate, deadline: "2026-12-18T21:00", status: "open", capacity: 50 });
const batches = [batch("b1", 1, TODAY), batch("b2", 2, "2026-12-26")];

const item = (productId: string, qty = 1, restaurantName = "Toko Roti Merak"): OrderItem => ({ productId, restaurantId: restaurantName, restaurantName, name: productId, price: 10000, jastipFee: 2000, qty });

let seq = 0;
const order = (over: Partial<Order> = {}): Order =>
  ({
    id: `SNB-${++seq}-AAAA`,
    createdAt: `2026-12-18T10:${String(seq).padStart(2, "0")}`,
    customerName: `C${seq}`,
    whatsapp: "6281",
    delivery: "pickup",
    batchId: "b1",
    restaurantIds: [],
    items: [item("keju")],
    subtotal: 10000,
    jastipTotal: 2000,
    deliveryFee: 0,
    total: 12000,
    paymentMethod: { type: "bank" },
    status: "processing",
    paymentStatus: "paid",
    ...over,
  }) as Order;

const flex = (type: "dadakan" | "prioritas", date: string, over: Partial<Order> = {}) => order({ batchId: "", orderType: type, confirmation: { status: "accepted", scheduledDate: date }, ...over });

const orders = [
  order({ items: [item("keju", 2)] }),
  order({ items: [item("keju"), item("coklat")] }),
  order({ status: "awaiting-payment", paymentStatus: "unpaid" }),
  order({ status: "cancelled" }),
  order({ batchId: "b2" }),
  flex("dadakan", TODAY, { items: [item("keju"), item("kopi", 1, "Kopi Kenangan")] }),
  flex("prioritas", TODAY, { deliverBy: `${TODAY}T16:00`, items: [item("coklat")] }),
  flex("prioritas", TODAY, { deliverBy: `${TODAY}T14:00` }),
  flex("dadakan", "2026-12-20"),
  order({ batchId: "", orderType: "antri", queue: { date: TODAY } as Order["queue"], confirmation: { status: "accepted" } }),
];

describe("kartu Mode belanja per grup", () => {
  const groups = shoppingGroups(orders, batches);

  it("satu kartu per batch, dadakan per tanggal, prioritas per tanggal; antri gak ikut", () => {
    assert.deepEqual(groups.map((g) => g.key), ["prioritas-2026-12-19", "dadakan-2026-12-19", "b1", "dadakan-2026-12-20", "b2"]);
    assert.ok(!groups.some((g) => g.key === "" || g.paidIds.some((id) => orders.find((o) => o.id === id)?.orderType === "antri")));
  });

  it("hitungan lunas, belum bayar, dan antar paling cepat", () => {
    const b1 = groups.find((g) => g.key === "b1")!;
    assert.equal(b1.paid, 2);
    assert.equal(b1.unpaid, 1);
    assert.equal(hubTitle(b1), "Batch #1 · Weekend Hunt");
    assert.equal(hubSubtitle(b1), "belanja Sab, 19 Des · 2 order lunas · 1 belum bayar");
    const prio = groups.find((g) => g.type === "prioritas")!;
    assert.equal(prio.earliestDeliverBy, `${TODAY}T14:00`);
    assert.match(hubSubtitle(prio), /antar paling cepat 14:00/);
  });

  it("status Belum mulai → Lagi belanja → Selesai belanja dan progres item", () => {
    const b1 = groups.find((g) => g.key === "b1")!;
    assert.equal(b1.status, "idle");
    assert.deepEqual(hubProgress(b1, orders, [null]), { done: 0, total: 2 });
    const shopping = orders.map((o) => (o.batchId === "b1" && o.paymentStatus === "paid" && o.status === "processing" ? { ...o, status: "shopping" as const } : o));
    const g2 = shoppingGroups(shopping, batches).find((g) => g.key === "b1")!;
    assert.equal(g2.status, "shopping");
    const state: Pick<ShoppingState, "items"> = { items: { keju: { bought: 3, done: false } } };
    assert.deepEqual(hubProgress(g2, shopping, [state]), { done: 1, total: 2 });
    const combinedState: Pick<ShoppingState, "items"> = { items: { coklat: { bought: 0, done: true } } };
    assert.deepEqual(hubProgress(g2, shopping, [state, combinedState]), { done: 2, total: 2 });
    const done = shopping.map((o) => (o.status === "shopping" ? { ...o, status: "ready-to-ship" as const } : o));
    const g3 = shoppingGroups(done, batches).find((g) => g.key === "b1")!;
    assert.equal(g3.status, "done");
    assert.deepEqual(hubProgress(g3, done, [null]), { done: 2, total: 2 });
  });

  it("filter default Hari ini plus grup yang lagi jalan, Besok, Semua, dan jenis", () => {
    assert.deepEqual(DEFAULT_HUB_FILTER, { when: "today", type: "all" });
    assert.deepEqual(filterGroups(groups, DEFAULT_HUB_FILTER, TODAY).map((g) => g.key), ["prioritas-2026-12-19", "dadakan-2026-12-19", "b1"]);
    const running = groups.map((g) => (g.key === "b2" ? { ...g, status: "shopping" as const } : g));
    assert.ok(filterGroups(running, DEFAULT_HUB_FILTER, TODAY).some((g) => g.key === "b2"));
    assert.deepEqual(filterGroups(groups, { when: "tomorrow", type: "all" }, TODAY).map((g) => g.key), ["dadakan-2026-12-20"]);
    assert.deepEqual(filterGroups(groups, { when: "all", type: "prioritas" }, TODAY).map((g) => g.key), ["prioritas-2026-12-19"]);
  });

  it("antrian hari ini dihitung terpisah buat kartu Jasa Antri", () => {
    assert.equal(antriToday(orders, TODAY), 1);
    assert.equal(antriToday(orders, "2026-12-20"), 0);
  });

  it("link Shopping List bawa filter grup dan parameter terbaca balik", () => {
    assert.equal(hubHref({ group: "b1" }), "/admin/shopping-list?group=b1");
    assert.equal(hubHref({ when: "tomorrow", type: "dadakan" }), "/admin/shopping-list?hari=besok&jenis=dadakan");
    assert.deepEqual(parseHubParams(new URLSearchParams("group=b1")), { group: "b1", filter: DEFAULT_HUB_FILTER });
    assert.deepEqual(parseHubParams(new URLSearchParams("hari=semua&jenis=prioritas")).filter, { when: "all", type: "prioritas" });
  });
});

describe("Gabungkan belanja hari ini", () => {
  const key = combinedKey(TODAY);

  it("anggota: batch yang belanja hari ini, dadakan dan prioritas hari ini", () => {
    assert.deepEqual(combinedMembers(TODAY, batches), ["b1", "dadakan-2026-12-19", "prioritas-2026-12-19"]);
  });

  it("semua order lunas hari ini lintas jenis, tanpa duplikat, antri dan hari lain gak ikut", () => {
    const list = combinedOrders(orders, TODAY, batches).filter((o) => o.paymentStatus === "paid");
    const ids = list.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(list.length, 5);
    assert.ok(list.every((o) => o.orderType !== "antri" && o.batchId !== "b2"));
  });

  it("agregasi per resto dengan label jenis per item, alokasi tetap prioritas dulu", () => {
    const shopping = orders.map((o) => ({ ...o, status: o.status === "processing" ? ("shopping" as const) : o.status }));
    const groups = aggregateShopping(shopping, shoppingKeyMatch(key, batches));
    assert.deepEqual(groups.map((g) => g.name), ["Kopi Kenangan", "Toko Roti Merak"]);
    const keju = groups.find((g) => g.name === "Toko Roti Merak")!.items.find((i) => i.productId === "keju")!;
    assert.equal(keju.qty, 5);
    assert.equal(keju.orders.length, 4);
    assert.deepEqual([...new Set(keju.orders.map((o) => o.orderType))].sort(), ["batch", "dadakan", "prioritas"]);
    const totalRefs = groups.flatMap((g) => g.items.flatMap((i) => i.orders.map((o) => `${o.orderId}:${i.productId}`)));
    assert.equal(new Set(totalRefs).size, totalRefs.length);
  });

  it("mulai, selesai, dan cetak label gabungan pakai order yang sama", () => {
    const match = shoppingKeyMatch(key, batches);
    assert.equal(planStart(orders, match).start.length, 5);
    assert.equal(planStart(orders, match).unpaid.length, 1);
    const shopping = orders.map((o) => ({ ...o, status: o.status === "processing" ? ("shopping" as const) : o.status }));
    assert.equal(planFinish(shopping, match).finish.length, 5);
    assert.equal(printableOrders(orders, { batchId: key, filter: "all", batches }).length, 5);
  });

  it("daftar item di bawah kartu ikut filter dan menampilkan jenis order per item", () => {
    const keys = filterGroups(shoppingGroups(orders, batches), DEFAULT_HUB_FILTER, TODAY).map((g) => g.key);
    const stores = listStores(hubOrders(orders, keys));
    const merak = stores.find((s) => s.store === "Toko Roti Merak")!;
    const keju = merak.rows.find((r) => r.productId === "keju")!;
    assert.equal(keju.qty, 5);
    assert.deepEqual(keju.types, ["prioritas", "dadakan", "batch"]);
    assert.equal(stores.find((s) => s.store === "Kopi Kenangan")!.rows[0].qty, 1);
  });

  it("server shopping menerima key gabungan dan menulis status ke tiap grup", () => {
    const route = read("src/app/api/admin/shopping/[batchId]/route.ts");
    assert.match(route, /combinedDateOf\(batchId\)/);
    assert.match(route, /memberRefs/);
    assert.ok(read("src/app/admin/(panel)/shopping/hari-ini/page.tsx").includes("CombinedShopping"));
  });
});
