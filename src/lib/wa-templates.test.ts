import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WA_TEMPLATES,
  adminTemplatesFor,
  appendWaLog,
  followUpForAction,
  followUpForUpdate,
  greeting,
  itemSummary,
  normalizeWhatsapp,
  render,
  renderMessage,
  renderOrderMessage,
  sampleVars,
  templateText,
  validateWaTemplates,
  waDate,
  waUrl,
  type WaLog,
} from "./wa-templates";
import type { Order, OrderItem } from "./types";

const at = (iso: string) => Date.parse(`${iso}:00+07:00`);
const item = (name: string, qty: number, restaurantName = "Toko Roti Merak"): OrderItem => ({ productId: name, restaurantId: restaurantName, restaurantName, name, price: 38000, jastipFee: 5000, qty });

const order = (over: Partial<Order> = {}): Order => ({
  id: "SNB-14-AB12",
  createdAt: "2026-12-10T10:00",
  customerName: "Rina",
  whatsapp: "081234567890",
  delivery: "pickup",
  batchId: "b14",
  restaurantIds: ["r"],
  items: [item("Roti Merak Keju", 2)],
  subtotal: 76000,
  jastipTotal: 10000,
  deliveryFee: 0,
  total: 86000,
  paymentMethod: { type: "bank", provider: "bca" },
  status: "pending-confirmation",
  paymentStatus: "unpaid",
  ...over,
} as Order);

const ctx = {
  nowMs: at("2026-12-19T09:00"),
  origin: "https://shopandbite.id",
  batches: [{ id: "b14", number: 14, name: "Natal", shoppingDate: "2026-12-19", deadline: "2026-12-18T21:00" }],
  settings: { bankAccounts: [{ code: "seabank", name: "SeaBank", accountNumber: "901643878319", accountName: "Putri Julietha" }, { code: "bca", name: "BCA", accountNumber: "2802465841", accountName: "Putri Julietha" }], waTemplates: {}, waPickupInfo: "Jl. Cilaki 9, jam 16.00–18.00" },
};

describe("format WA", () => {
  it("sapaan sesuai jam WIB", () => {
    assert.equal(greeting(at("2026-12-19T06:00")), "Selamat pagi");
    assert.equal(greeting(at("2026-12-19T12:00")), "Selamat siang");
    assert.equal(greeting(at("2026-12-19T16:30")), "Selamat sore");
    assert.equal(greeting(at("2026-12-19T20:00")), "Selamat malam");
    assert.equal(greeting(at("2026-12-19T02:00")), "Selamat malam");
  });

  it("tanggal Sab, 19 Des 2026 dan nomor dinormalisasi ke 62", () => {
    assert.equal(waDate("2026-12-19"), "Sab, 19 Des 2026");
    assert.equal(normalizeWhatsapp("0812-3456-7890"), "6281234567890");
    assert.equal(normalizeWhatsapp("+62 812 3456"), "628123456");
    assert.equal(normalizeWhatsapp("8123456"), "628123456");
    assert.equal(waUrl("Halo & *tes*\nbaris", "0812"), "https://wa.me/62812?text=Halo%20%26%20*tes*%0Abaris");
  });

  it("placeholder kosong dibuang beserta barisnya, gak ada {..} atau undefined", () => {
    const text = render("Halo {nama}\n*Kurir:* {kurir}\n*Resi:* {resi}\nSelesai", { nama: "Rina", resi: "" });
    assert.equal(text, "Halo Rina\nSelesai");
    assert.ok(!/\{|undefined/.test(text));
  });

  it("ringkasan item dikelompokkan per resto, lebih dari 8 item diringkas", () => {
    const many = Array.from({ length: 10 }, (_, i) => item(`Menu ${i + 1}`, 1, i < 5 ? "Roti Merak" : "Tji Laki 9"));
    const s = itemSummary({ items: many, queue: null });
    assert.ok(s.startsWith("*Roti Merak*\n• 1x Menu 1"));
    assert.ok(s.includes("*Tji Laki 9*"));
    assert.ok(s.includes("• 1x Menu 8"));
    assert.ok(!s.includes("Menu 9"));
    assert.ok(s.endsWith("+2 item lainnya, cek di link pesanan"));
  });
});

describe("render template", () => {
  it("konfirmasi customer lengkap dengan item, total, metode, link", () => {
    const msg = renderOrderMessage("c-confirm-payment", order(), ctx);
    assert.ok(msg.includes("*No. pesanan:* SNB-14-AB12"));
    assert.ok(msg.includes("*Jenis:* Batch #14"));
    assert.ok(msg.includes("• 2x Roti Merak Keju"));
    assert.ok(msg.includes("*Total:* Rp86.000"));
    assert.ok(msg.includes("*Pembayaran:* Transfer BCA"));
    assert.ok(msg.includes("https://shopandbite.id/account/orders/SNB-14-AB12"));
    assert.ok(!msg.includes("Terima kasih 🙏"));
  });

  it("pesan admin ditutup tanda tangan, juga kalau template custom gak ada tanda tangannya", () => {
    const msg = renderOrderMessage("a-payment-verified", order({ paymentStatus: "paid", status: "processing" }), ctx);
    assert.ok(msg.startsWith("Selamat pagi Kak Rina ✅"));
    assert.ok(msg.includes("*Jadwal:* Sab, 19 Des 2026"));
    assert.ok(!msg.includes("Diantar sebelum"));
    assert.ok(msg.endsWith("Terima kasih 🙏\nAdmin Shop and Bite"));
    const custom = renderMessage("a-shopping-started", { nama: "Rina", orderId: "X" }, { waTemplates: { "a-shopping-started": "Halo {nama}, {orderId} dibelanjakan." } });
    assert.equal(custom, "Halo Rina, X dibelanjakan.\n\nTerima kasih 🙏\nAdmin Shop and Bite");
  });

  it("pengiriman: kurir, resi, link lacak; siap diambil pakai info pengambilan", () => {
    const shipped = renderOrderMessage("a-shipped", order({ delivery: "courier", status: "shipping", courierName: "GoSend", courierTracking: "GK-1" }), ctx);
    assert.ok(shipped.includes("*Kurir:* GoSend"));
    assert.ok(shipped.includes("*No. resi:* GK-1"));
    assert.ok(!shipped.includes("{linkLacak}"));
    const pickup = renderOrderMessage("a-ready-pickup", order({ status: "ready-to-ship" }), ctx);
    assert.ok(pickup.includes("Lokasi & jam pengambilan: Jl. Cilaki 9, jam 16.00–18.00"));
  });

  it("order diterima: rekening, batas bayar dari deadline batch", () => {
    const msg = renderOrderMessage("a-payment-reminder", order(), ctx);
    assert.ok(msg.includes("Batas pembayaran *Jum, 18 Des 2026 · 21:00*"));
    const accepted = renderOrderMessage("a-order-accepted", order({ orderType: "prioritas", deliverBy: "2026-12-20T14:00", confirmation: { status: "accepted" } }), ctx);
    assert.ok(accepted.includes("Silakan transfer ke:\nSeaBank 901643878319 a.n. Putri Julietha\nBCA 2802465841 a.n. Putri Julietha\natau scan QRIS"));
    assert.ok(accepted.includes("*Diantar sebelum:* 14:00"));
    assert.ok(!accepted.includes("Mohon selesaikan pembayaran sebelum"));
  });

  it("{rekening} selalu dari settings, satu rekening per baris tanpa bullet", () => {
    const charge = renderOrderMessage("a-extra-charge", order({ paymentStatus: "paid", extraCharges: [{ id: "c1", reason: "Varian", amount: 3000, status: "unpaid", createdAt: "2026-12-19T09:00", createdBy: "a" }] }), ctx);
    assert.ok(charge.includes("SeaBank 901643878319 a.n. Putri Julietha\nBCA 2802465841 a.n. Putri Julietha"));
    assert.ok(!charge.includes("Shop and Bite\n"));
    assert.ok(!charge.includes("• SeaBank"));
    const custom = renderOrderMessage("a-order-accepted", order({ orderType: "dadakan", confirmation: { status: "accepted" } }), { ...ctx, settings: { ...ctx.settings, bankAccounts: [{ code: "bni", name: "BNI", accountNumber: "1487363213", accountName: "Putri Julietha" }] } });
    assert.ok(custom.includes("Silakan transfer ke:\nBNI 1487363213 a.n. Putri Julietha\natau scan QRIS"));
    const noSettings = renderOrderMessage("a-order-accepted", order({ orderType: "dadakan", confirmation: { status: "accepted" } }), { ...ctx, settings: null });
    assert.ok(noSettings.includes("SeaBank 901643878319 a.n. Putri Julietha\nBCA 2802465841 a.n. Putri Julietha\nBNI 1487363213 a.n. Putri Julietha"));
  });

  it("contoh {rekening} di halaman template pakai rekening dari settings", () => {
    assert.equal(sampleVars(at("2026-12-19T09:00")).rekening, "SeaBank 901643878319 a.n. Putri Julietha\nBCA 2802465841 a.n. Putri Julietha\nBNI 1487363213 a.n. Putri Julietha");
    assert.equal(sampleVars(at("2026-12-19T09:00"), { bankAccounts: [{ code: "bca", name: "BCA", accountNumber: "2802465841", accountName: "Putri Julietha" }] }).rekening, "BCA 2802465841 a.n. Putri Julietha");
  });

  it("pembatalan disetujui: info refund cuma kalau sudah bayar", () => {
    const unpaid = renderOrderMessage("a-cancel-approved", order({ status: "cancelled" }), ctx);
    assert.ok(!unpaid.includes("Refund"));
    const paid = renderOrderMessage("a-cancel-approved", order({ status: "cancelled", paymentStatus: "paid", refund: { status: "pending", amount: 86000 } }), ctx);
    assert.ok(paid.includes("Refund sebesar Rp86.000 akan kami proses"));
  });

  it("template antri lama di settings tetap dipakai dengan placeholder baru", () => {
    const text = templateText("a-antri-reminder", { antri: { reminderTemplate: "Halo {nama}, {nama antrian} di {tempat} jam {jam}" } });
    assert.equal(text, "Halo {nama}, {namaAntrian} di {tempat} jam {jamDatang}");
  });
});

describe("validasi template", () => {
  it("tolak placeholder gak dikenal, simpan cuma yang beda dari default", () => {
    assert.deepEqual(validateWaTemplates({ "a-shopping-started": "Halo {namaa} pesanan lagi dibelanjakan" }), { error: "Placeholder {namaa} di template Mulai belanja gak dikenal." });
    const def = WA_TEMPLATES.find((t) => t.id === "a-refund-done")!.text;
    assert.deepEqual(validateWaTemplates({ "a-refund-done": def, "a-shopping-started": "Halo {nama} lagi dibelanjakan ya" }), { "a-shopping-started": "Halo {nama} lagi dibelanjakan ya" });
    assert.ok("error" in validateWaTemplates({ "x-unknown": "Halo semua orang" }));
    assert.ok("error" in validateWaTemplates({ "a-shopping-started": "x" }));
  });

  it("preview contoh data gak menyisakan placeholder", () => {
    for (const t of WA_TEMPLATES) {
      const msg = renderMessage(t.id, sampleVars(at("2026-12-19T09:00")));
      assert.ok(!/\{[a-zA-Z]+\}/.test(msg), t.id);
    }
  });
});

describe("template relevan dan tombol cepat", () => {
  it("pickup siap diambil: Siap diambil disarankan paling atas, antri gak muncul", () => {
    const list = adminTemplatesFor(order({ status: "ready-to-ship", paymentStatus: "paid" }));
    assert.equal(list[0].id, "a-ready-pickup");
    assert.ok(list[0].suggested);
    assert.ok(!list.some((t) => t.id.startsWith("a-antri")));
    assert.ok(!list.some((t) => t.id === "a-shipped"));
  });

  it("aksi penting memetakan template kabari customer", () => {
    assert.equal(followUpForUpdate(order(), { paymentStatus: "paid" }), "a-payment-verified");
    assert.equal(followUpForUpdate(order({ delivery: "courier" }), { status: "shipping" }), "a-shipped");
    assert.equal(followUpForUpdate(order(), { status: "ready-to-ship" }), "a-ready-pickup");
    assert.equal(followUpForAction({ action: "accept-dadakan" }), "a-order-accepted");
    assert.equal(followUpForAction({ action: "queue-status", queueStatus: "forfeited" }), "a-antri-forfeited");
    assert.equal(followUpForAction({ action: "mark-refunded" }), "a-refund-done");
  });

  it("log WA disimpan maksimal 50 terakhir", () => {
    const logs: WaLog[] = Array.from({ length: 50 }, (_, i) => ({ templateId: "a-refund-done", label: "Refund selesai", at: `2026-12-19T09:${String(i).padStart(2, "0")}`, by: "a" }));
    const next = appendWaLog(logs, { templateId: "a-payment-verified", label: "Pembayaran terverifikasi", at: "2026-12-19T10:42", by: "a" });
    assert.equal(next.length, 50);
    assert.equal(next[49].label, "Pembayaran terverifikasi");
  });
});
