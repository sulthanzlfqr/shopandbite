import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { needsActionCount, unnotified } from "./admin-alerts";
import {
  bulkQueueOrder,
  defaultAskDeadline,
  loadWaQueue,
  needsNotify,
  newWaQueue,
  nextStep,
  notifiedPatch,
  notifiedText,
  notifyStage,
  queueCurrent,
  queueDone,
  queueMarkSent,
  queueNext,
  queuePause,
  queueProgress,
  queueResume,
  resolveBulkTemplate,
  saveWaQueue,
  stockAskLabel,
  stockAskStatus,
  stockAskVars,
  STOCK_ASK_FALLBACK,
  WA_QUEUE_KEY,
} from "./owner-actions";
import type { ExtraCharge, Order, OrderItem, OrderQueue } from "./types";
import { followUpForAction, followUpForUpdate, renderOrderMessage, templateDef, templateText, validateWaTemplates } from "./wa-templates";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const at = (iso: string) => Date.parse(`${iso}:00+07:00`);
const NOW = "2026-12-19T13:00";

const item = (over: Partial<OrderItem> = {}): OrderItem => ({ productId: "keju", restaurantId: "merak", restaurantName: "Toko Roti Merak", name: "Roti Merak Keju", price: 38000, jastipFee: 5000, qty: 2, ...over });

const order = (over: Partial<Order> = {}): Order =>
  ({
    id: "SNB-14-AB12",
    createdAt: "2026-12-18T10:00",
    customerName: "Rina",
    whatsapp: "6281234567890",
    delivery: "pickup",
    batchId: "b14",
    restaurantIds: ["merak"],
    items: [item()],
    subtotal: 76000,
    jastipTotal: 10000,
    deliveryFee: 0,
    total: 86000,
    paymentMethod: { type: "bank", provider: "bca" },
    status: "processing",
    paymentStatus: "paid",
    ...over,
  }) as Order;

const queue = (over: Partial<OrderQueue> = {}): OrderQueue => ({ placeId: "p", placeName: "Tji Laki 9", queueName: "Rina", whatsapp: "6281234567890", date: "2026-12-19", arrivalTime: "10:30", people: 2, status: "scheduled", weekend: true, preOrder: [], preOrderTotal: 0, termsVersion: "v", ...over });

const charge = (over: Partial<ExtraCharge> = {}) => ({ id: "c1", amount: 5000, status: "unpaid", reason: "Ganti varian", createdAt: NOW, ...over }) as ExtraCharge;

const ctx = { nowMs: at(NOW), origin: "https://shopandbite.id", batches: [{ id: "b14", number: 14, name: "Natal", shoppingDate: "2026-12-19", deadline: "2026-12-18T21:00" }], settings: { waTemplates: {} } };

describe("template kabari customer per status dan jenis order", () => {
  it("setiap perubahan status atau pembayaran punya template yang pas", () => {
    assert.equal(followUpForUpdate(order({ delivery: "courier" }), { status: "ready-to-ship" }), "a-ready-to-ship");
    assert.equal(followUpForUpdate(order({ delivery: "pickup" }), { status: "ready-to-ship" }), "a-ready-pickup");
    assert.equal(followUpForUpdate(order({ delivery: "courier" }), { status: "shipping" }), "a-shipped");
    assert.equal(followUpForUpdate(order(), { status: "shopping" }), "a-shopping-started");
    assert.equal(followUpForUpdate(order(), { status: "completed" }), "a-completed-review");
    assert.equal(followUpForUpdate(order(), { status: "cancelled" }), "a-cancel-approved");
    assert.equal(followUpForUpdate(order({ orderType: "antri" }), { paymentStatus: "paid" }), "a-antri-scheduled");
    assert.equal(followUpForUpdate(order({ orderType: "antri" }), { status: "shopping" }), null);
    assert.equal(followUpForAction({ action: "reject-dadakan" }), "a-order-rejected");
    assert.equal(followUpForAction({ action: "approve-cancel" }), "a-cancel-approved");
    assert.equal(followUpForAction({ action: "reject-cancel" }), "a-cancel-rejected");
    assert.equal(followUpForAction({ action: "replace-item" }), "a-shortage");
    assert.equal(followUpForAction({ action: "queue-status", queueStatus: "called" }), "a-antri-called");
  });

  it("tahap kabari dihitung dari status, jenis order, dan pembayaran", () => {
    const stage = (o: Partial<Order>) => notifyStage(order(o))?.templateId ?? null;
    assert.equal(stage({ status: "awaiting-payment", paymentStatus: "unpaid" }), null);
    assert.equal(stage({ status: "awaiting-payment", paymentStatus: "unpaid", orderType: "dadakan", confirmation: { status: "accepted", scheduledDate: "2026-12-19" } }), "a-order-accepted");
    assert.equal(stage({ status: "cancelled", paymentStatus: "unpaid", orderType: "prioritas", confirmation: { status: "rejected" } }), "a-order-rejected");
    assert.equal(stage({ status: "awaiting-payment", paymentStatus: "rejected", proofState: "rejected" }), "a-proof-rejected");
    assert.equal(stage({}), "a-payment-verified");
    assert.equal(stage({ status: "shopping" }), "a-shopping-started");
    assert.equal(stage({ status: "shopping", items: [item({ fulfilledQty: 1, shortage: { qty: 1, resolution: "refund", refundQty: 1, refundAmount: 43000, substitute: null, status: "pending", at: NOW, by: "a" } })] }), "a-shortage");
    assert.equal(stage({ status: "ready-to-ship", delivery: "courier" }), "a-ready-to-ship");
    assert.equal(stage({ status: "ready-to-ship", delivery: "pickup" }), "a-ready-pickup");
    assert.equal(stage({ status: "shipping", delivery: "courier" }), "a-shipped");
    assert.equal(stage({ status: "completed" }), "a-completed-review");
    assert.equal(stage({ status: "cancelled", refund: { status: "refunded", amount: 86000 } as Order["refund"] }), "a-refund-done");
    assert.equal(stage({ status: "shopping", extraCharges: [charge()] }), "a-extra-charge");
    assert.equal(stage({ status: "processing", cancelRequest: { reason: "x", requestedAt: NOW, status: "rejected" } }), "a-cancel-rejected");
    assert.equal(stage({ orderType: "antri", queue: queue() }), "a-antri-scheduled");
    assert.equal(stage({ orderType: "antri", queue: queue({ status: "queueing" }) }), "a-antri-reminder");
    assert.equal(stage({ orderType: "antri", queue: queue({ status: "called" }) }), "a-antri-called");
    assert.equal(stage({ orderType: "antri", queue: queue({ status: "forfeited" }) }), "a-antri-forfeited");
  });

  it("template baru valid dan teks stok habis persis sesuai permintaan", () => {
    assert.equal(templateDef("a-stock-ask").label, "Stok habis, minta pilihan");
    assert.equal(
      templateText("a-stock-ask"),
      "{sapaan} Kak {nama}, mohon maaf untuk pesanan *{orderId}*, menu berikut stoknya habis/kurang hari ini:\n{kekurangan}\nKakak mau pilih yang mana?\n1. Ganti varian lain{opsiPengganti}\n2. Refund untuk item tersebut ({nominalRefund})\nMohon balas chat ini ya, kami tunggu sampai {batasJawab}. Kalau belum ada balasan, kami proses refund.\nTerima kasih 🙏\nAdmin Shop and Bite",
    );
    const all = Object.fromEntries(["a-stock-ask", "a-ready-to-ship", "a-batch-new"].map((id) => [id, `${templateText(id as "a-stock-ask")} `]));
    assert.ok(!("error" in validateWaTemplates(all)));
  });
});

describe("stok habis: placeholder dan status menunggu jawaban", () => {
  it("opsi pengganti dengan harga dan selisih, nominal refund, batas jawab", () => {
    const o = order({ status: "shopping" });
    const vars = stockAskVars({ item: o.items[0], shortQty: 2, refund: 86000, substitutes: [{ name: "Roti Merak Coklat", price: 38000 }, { name: "Roti Merak Pandan", price: 42000 }, { name: "Roti Mini", price: 30000 }], deadline: "2026-12-19T13:15", nowIso: NOW });
    const text = renderOrderMessage("a-stock-ask", o, { ...ctx, extra: vars });
    assert.equal(
      text,
      "Selamat siang Kak Rina, mohon maaf untuk pesanan *SNB-14-AB12*, menu berikut stoknya habis/kurang hari ini:\n• Roti Merak Keju: habis (pesan 2)\nKakak mau pilih yang mana?\n1. Ganti varian lain\n   • Roti Merak Coklat Rp38.000 (harga sama)\n   • Roti Merak Pandan Rp42.000 (+Rp4.000)\n   • Roti Mini Rp30.000 (−Rp8.000)\n2. Refund untuk item tersebut (Rp86.000)\nMohon balas chat ini ya, kami tunggu sampai 13:15 WIB. Kalau belum ada balasan, kami proses refund.\nTerima kasih 🙏\nAdmin Shop and Bite",
    );
  });

  it("maksimal 3 pengganti, tanpa pengganti baris opsi 1 tetap ada", () => {
    const o = order();
    const four = stockAskVars({ item: o.items[0], shortQty: 1, refund: 43000, substitutes: [1, 2, 3, 4].map((n) => ({ name: `M${n}`, price: 38000 })), deadline: "2026-12-19T13:15" });
    assert.equal(four.opsiPengganti!.split("\n").filter(Boolean).length, 3);
    assert.equal(four.kekurangan, "• Roti Merak Keju: cuma dapat 1 dari 2");
    const none = stockAskVars({ item: o.items[0], shortQty: 1, refund: 43000, substitutes: [], deadline: "2026-12-20T09:00", nowIso: NOW });
    assert.equal(none.opsiPengganti, STOCK_ASK_FALLBACK);
    assert.equal(none.batasJawab, "Min, 20 Des 2026 09:00 WIB");
    assert.match(renderOrderMessage("a-stock-ask", o, { ...ctx, extra: none }), /1\. Ganti varian lain yang tersedia di resto yang sama\n/);
  });

  it("batas jawab default 15 menit dari sekarang", () => {
    assert.equal(defaultAskDeadline("2026-12-19T13:50"), "2026-12-19T14:05");
    assert.equal(defaultAskDeadline("2026-12-19T23:50"), "2026-12-20T00:05");
  });

  it("Belum dikabari → Menunggu jawaban (sisa X menit) → Sudah diputuskan", () => {
    const i = item();
    assert.equal(stockAskLabel(stockAskStatus(order(), i, at(NOW))), "Belum dikabari");
    const asked = order({ stockAsks: [{ productId: "keju", deadline: "2026-12-19T13:15", at: NOW }] });
    assert.equal(stockAskLabel(stockAskStatus(asked, i, at(NOW))), "Menunggu jawaban (sisa 15 menit)");
    assert.equal(stockAskLabel(stockAskStatus(asked, i, at("2026-12-19T13:14"))), "Menunggu jawaban (sisa 1 menit)");
    assert.equal(stockAskStatus(asked, i, at("2026-12-19T13:16")).state, "overdue");
    assert.equal(stockAskStatus(asked, { ...i, productId: "lain" }, at(NOW)).state, "not-notified");
    const decided = { ...i, stockOut: { action: "refund", amount: 86000, status: "pending", at: NOW, by: "a" } } as OrderItem;
    assert.equal(stockAskLabel(stockAskStatus(asked, decided, at(NOW))), "Sudah diputuskan");
  });
});

describe("antrean kirim WA massal", () => {
  const o = (id: string, over: Partial<Order> = {}) => order({ id, customerName: id, ...over });

  it("urut prioritas dulu lalu yang bayar paling awal, tanpa duplikat dan tanpa nomor kosong", () => {
    const list = bulkQueueOrder([
      o("B", { verifiedAt: "2026-12-18T09:00" }),
      o("A", { verifiedAt: "2026-12-18T08:00" }),
      o("P", { orderType: "prioritas", verifiedAt: "2026-12-18T12:00" }),
      o("A", { verifiedAt: "2026-12-18T08:00" }),
      o("X", { whatsapp: "" }),
    ]);
    assert.deepEqual(list.map((x) => x.id), ["P", "A", "B"]);
  });

  it("progres 1/3 → 3/3, lewati dicatat, selesai di akhir", () => {
    let q = newWaQueue(["P", "A", "B"], "a-shopping-started", NOW);
    assert.equal(queueProgress(q), "1/3");
    assert.equal(queueCurrent(q), "P");
    q = queueNext(queueMarkSent(q));
    assert.equal(queueProgress(q), "2/3");
    q = queueNext(q);
    assert.deepEqual(q.skipped, ["A"]);
    assert.equal(queueProgress(q), "3/3");
    q = queueNext(queueMarkSent(q));
    assert.ok(queueDone(q));
    assert.deepEqual(q.sent, ["P", "B"]);
  });

  it("jeda dan lanjut tersimpan di localStorage, storage rusak gak bikin error", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    let q = queueNext(queueMarkSent(newWaQueue(["P", "A", "B"], "auto-ready", NOW)));
    saveWaQueue(storage, queuePause(q));
    const loaded = loadWaQueue(storage);
    assert.ok(loaded?.paused);
    assert.equal(queueProgress(loaded!), "2/3");
    q = queueResume(loaded!);
    assert.equal(q.paused, false);
    assert.equal(queueCurrent(q), "A");
    saveWaQueue(storage, queueNext(queueNext(q)));
    assert.equal(mem.has(WA_QUEUE_KEY), false);
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("x"); } };
    assert.equal(loadWaQueue(broken), null);
    assert.doesNotThrow(() => saveWaQueue(broken, q));
    mem.set(WA_QUEUE_KEY, "{rusak");
    assert.equal(loadWaQueue(storage), null);
  });

  it("template siap kirim otomatis sesuai cara pengiriman", () => {
    assert.equal(resolveBulkTemplate("auto-ready", { delivery: "pickup" }), "a-ready-pickup");
    assert.equal(resolveBulkTemplate("auto-ready", { delivery: "courier" }), "a-ready-to-ship");
    assert.equal(resolveBulkTemplate("a-payment-reminder", { delivery: "courier" }), "a-payment-reminder");
  });
});

describe("badge Belum dikabari", () => {
  it("muncul setelah status berubah dan hilang setelah WA dicatat untuk tahap itu", () => {
    const o = order({ status: "shopping" });
    assert.equal(needsNotify(o, NOW)?.templateId, "a-shopping-started");
    const notified = { ...o, ...notifiedPatch(o, NOW, "a-shopping-started") };
    assert.equal(needsNotify(notified, NOW), null);
    assert.equal(notifiedText(notified.waNotified, NOW), "Dikabari: Mulai belanja · 13:00");
    const moved = { ...notified, status: "ready-to-ship" as const };
    assert.equal(needsNotify(moved, NOW)?.templateId, "a-ready-pickup");
  });

  it("tandai sudah dikabari manual ikut menghapus badge", () => {
    const o = order({ status: "ready-to-ship", delivery: "courier" });
    const manual = { ...o, ...notifiedPatch(o, NOW, undefined, true) };
    assert.equal(needsNotify(manual, NOW), null);
    assert.equal(notifiedText(manual.waNotified, NOW), "Sudah dikabari manual · 13:00");
  });

  it("order lama sebelum fitur ini dan order selesai lebih dari 3 hari gak ditandai", () => {
    assert.equal(needsNotify(order({ createdAt: "2026-12-01T10:00" }), NOW), null);
    assert.equal(needsNotify(order({ status: "completed", completedAt: "2026-12-10T10:00" }), NOW), null);
    assert.equal(needsNotify(order({ status: "completed", completedAt: "2026-12-19T10:00" }), NOW)?.templateId, "a-completed-review");
    assert.equal(needsNotify(order({ status: "awaiting-payment", paymentStatus: "unpaid" }), NOW), null);
  });

  it("ikut dihitung di badge perlu tindakan, order tes dilewati", () => {
    const list = [order({ id: "A" }), order({ id: "B", isTest: true }), order({ id: "C", waNotified: { stage: "paid", at: NOW } })];
    assert.deepEqual(list.map((x) => unnotified(x, NOW)), [true, false, false]);
    assert.equal(needsActionCount(list, NOW), 0);
    assert.equal(needsActionCount(list, NOW, { notify: true }), 1);
  });
});

describe("kartu Langkah berikutnya", () => {
  const step = (o: Partial<Order>) => nextStep(order({ waNotified: { stage: "x", at: NOW }, ...o }), NOW);

  it("tiap status punya satu aksi utama", () => {
    assert.equal(step({ status: "pending-confirmation", paymentStatus: "unpaid", orderType: "dadakan", requestedDate: "2026-12-20", confirmation: { status: "pending", expiresAt: "2026-12-19T15:00" } })?.title, "Konfirmasi order dadakan");
    assert.equal(step({ status: "awaiting-payment", paymentStatus: "proof-submitted" })?.title, "Verifikasi pembayaran");
    assert.equal(step({ status: "awaiting-payment", paymentStatus: "unpaid" })?.label, "Kirim pengingat bayar");
    assert.equal(step({ cancelRequest: { reason: "x", requestedAt: NOW, status: "pending" } })?.title, "Putuskan pengajuan batal");
    assert.deepEqual(step({ waNotified: { stage: "paid", at: NOW } }), { kind: "status", status: "shopping", title: "Mulai belanja", hint: "Pembayaran lunas, pesanan siap dibelanjakan.", label: "Mulai belanja" });
    assert.equal(step({ status: "shopping", waNotified: { stage: "shopping", at: NOW } })?.title, "Tandai siap diambil");
    assert.equal(step({ status: "ready-to-ship", delivery: "courier", waNotified: { stage: "ready-to-ship", at: NOW } })?.title, "Tandai dikirim + isi resi");
    assert.equal(step({ status: "ready-to-ship", delivery: "courier", waNotified: { stage: "ready-to-ship", at: NOW } })?.kind, "ship");
    assert.equal(step({ status: "shipping", delivery: "courier", waNotified: { stage: "shipping", at: NOW } })?.title, "Tandai selesai");
    assert.equal(step({ status: "completed", waNotified: { stage: "completed", at: NOW } }), null);
  });

  it("status berubah tanpa WA: aksi utama kirim WA dengan template yang pas", () => {
    const s = nextStep(order({ status: "shopping" }), NOW);
    assert.equal(s?.kind, "wa");
    assert.equal(s?.kind === "wa" ? s.templateId : null, "a-shopping-started");
  });

  it("jasa antri: mulai antri, kirim pengingat 30 menit, tandai dipanggil", () => {
    const antri = (q: Partial<OrderQueue>, stage: string) => step({ orderType: "antri", confirmation: { status: "accepted" }, queue: queue(q), waNotified: { stage, at: NOW } });
    assert.equal(step({ orderType: "antri", status: "pending-confirmation", paymentStatus: "unpaid", queue: queue(), confirmation: { status: "pending", expiresAt: "2026-12-19T15:00" } })?.title, "Konfirmasi jasa antri");
    assert.equal(antri({}, "antri-scheduled")?.title, "Mulai antri");
    assert.equal(antri({ status: "queueing" }, "antri-queueing")?.title, "Kirim pengingat 30 menit");
    assert.equal(antri({ status: "queueing", reminderSentAt: NOW }, "antri-queueing")?.title, "Giliran dipanggil");
  });
});

describe("sambungan UI dan server", () => {
  it("sheet Kabari customer langsung terbuka setelah aksi, bukan cuma toast", () => {
    const provider = read("src/lib/admin-provider.tsx");
    assert.match(provider, /openWaSheet\(\{ orderIds: \[id\], templateId, followUp: true \}\)/);
    assert.doesNotMatch(provider, /offerToastAction\(\{ label: "Kabari customer"/);
    const sheet = read("src/components/admin/wa-sheet.tsx");
    for (const id of ["wa-skip", "wa-copy", "wa-open", "wa-queue-next", "wa-queue-pause"]) assert.match(sheet, new RegExp(`data-testid="${id}"`));
    assert.match(sheet, /Dikabari: \$\{log\.label\}/);
  });

  it("server mencatat waNotified dan stockAsks dari log WA, plus aksi tandai manual", () => {
    const route = read("src/app/api/admin/orders/[id]/route.ts");
    assert.match(route, /notifiedPatch\(/);
    assert.match(route, /stockAsks:/);
    assert.match(route, /action === "wa-manual"/);
    const doc = read("src/lib/data/order-doc.ts");
    assert.match(doc, /waNotified/);
    assert.match(doc, /stockAsks/);
  });
});
