import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leaveTarget } from "../use-leave-guard";
import type { Order } from "../types";
import {
  needsProofReminder,
  PROOF_COPY,
  proofFileError,
  proofReminderHref,
  proofReminderOrder,
  proofReminderText,
  reminderBannerVisible,
  sentAtText,
  shouldGuardLeave,
  uploadFlow,
  uploadPercent,
} from "./upload-flow";

type O = Pick<Order, "id" | "status" | "paymentStatus"> & Partial<Order>;
const order = (over: Partial<O> = {}): O => ({ id: "SNB-1", status: "awaiting-payment", paymentStatus: "unpaid", orderType: "batch", proof: null, createdAt: "2026-12-08T09:00", ...over });

describe("alur kirim bukti bayar", () => {
  it("pilih foto → kirim → mengirim", () => {
    assert.equal(uploadFlow({ hasFile: false, busy: false }), "choose");
    assert.equal(uploadFlow({ hasFile: true, busy: false }), "ready");
    assert.equal(uploadFlow({ hasFile: true, busy: true }), "sending");
  });

  it("teks tombol dan kartu sesuai alur", () => {
    assert.equal(PROOF_COPY.title, "Langkah terakhir: kirim bukti bayar");
    assert.equal(PROOF_COPY.body, "Pesananmu baru diproses setelah bukti bayar dikirim dan diverifikasi admin.");
    assert.equal(PROOF_COPY.choose, "Pilih foto bukti bayar");
    assert.equal(PROOF_COPY.send, "Kirim bukti bayar");
    assert.equal(PROOF_COPY.change, "Ganti foto");
    assert.equal(PROOF_COPY.sending, "Mengirim...");
    assert.equal(PROOF_COPY.sent, "Bukti bayar terkirim · menunggu verifikasi admin");
    assert.equal(sentAtText("2026-12-08T10:15"), "Dikirim 8 Des 2026 · 10:15");
  });

  it("progres upload naik dari 10 sampai 85 persen", () => {
    assert.equal(uploadPercent(0), 10);
    assert.equal(uploadPercent(0.5), 48);
    assert.equal(uploadPercent(1), 85);
    assert.equal(uploadPercent(2), 85);
    assert.equal(uploadPercent(Number.NaN), 10);
  });

  it("validasi file foto", () => {
    assert.equal(proofFileError({ type: "image/jpeg", size: 1000 }), null);
    assert.equal(proofFileError({ type: "application/pdf", size: 1000 }), "Format file harus JPG, PNG, atau WEBP.");
    assert.equal(proofFileError({ type: "image/png", size: 6 * 1024 * 1024 }), "Ukuran file maksimal 5 MB.");
  });
});

describe("konfirmasi keluar halaman", () => {
  it("cuma aktif kalau foto sudah dipilih tapi belum terkirim", () => {
    assert.equal(PROOF_COPY.leave, "Bukti bayar belum terkirim. Yakin mau keluar?");
    assert.equal(shouldGuardLeave({ hasFile: false, busy: false, sent: false }), false);
    assert.equal(shouldGuardLeave({ hasFile: true, busy: false, sent: false }), true);
    assert.equal(shouldGuardLeave({ hasFile: true, busy: true, sent: false }), true);
    assert.equal(shouldGuardLeave({ hasFile: false, busy: false, sent: true }), false);
  });

  it("link internal ke halaman lain ditanya, anchor di halaman sama dan link luar tidak", () => {
    const here = "https://shopandbite.id/payment?order=SNB-1";
    assert.equal(leaveTarget("/account/orders", here), "internal");
    assert.equal(leaveTarget("#kirim-bukti", here), "same");
    assert.equal(leaveTarget("https://wa.me/62812", here), "external");
  });
});

describe("pengingat kirim bukti bayar", () => {
  it("muncul untuk order menunggu pembayaran tanpa bukti", () => {
    assert.equal(needsProofReminder(order()), true);
    assert.equal(needsProofReminder(order({ paymentStatus: "rejected" })), true);
    assert.equal(needsProofReminder(order({ paymentStatus: "proof-submitted", proof: { key: "k", uploadedAt: "2026-12-08T09:30", contentType: "image/jpeg" } })), false);
    assert.equal(needsProofReminder(order({ proofUploaded: true })), false);
    assert.equal(needsProofReminder(order({ paymentStatus: "paid", status: "processing" })), false);
    assert.equal(needsProofReminder(order({ status: "cancelled" })), false);
    assert.equal(needsProofReminder(order({ isTest: true })), false);
  });

  it("jasa antri dan dadakan baru diingatkan setelah dikonfirmasi admin", () => {
    assert.equal(needsProofReminder(order({ orderType: "dadakan", status: "pending-confirmation", confirmation: { status: "pending" } as Order["confirmation"] })), false);
    assert.equal(needsProofReminder(order({ orderType: "dadakan", status: "pending-confirmation", confirmation: { status: "accepted" } as Order["confirmation"] })), true);
    assert.equal(needsProofReminder(order({ orderType: "antri", status: "pending-confirmation", confirmation: { status: "accepted" } as Order["confirmation"] })), true);
  });

  it("tagihan tambahan yang belum dibayar ikut diingatkan", () => {
    const charge = { id: "c1", amount: 5000, reason: "Varian", status: "unpaid", createdAt: "2026-12-08T09:00" } as NonNullable<Order["extraCharges"]>[number];
    assert.equal(needsProofReminder(order({ paymentStatus: "paid", status: "processing", extraCharges: [charge] })), true);
  });

  it("teks, link, dan halaman yang menampilkan banner", () => {
    assert.equal(proofReminderText("SNB-1"), "Jangan lupa kirim bukti bayar untuk pesanan #SNB-1");
    assert.equal(proofReminderHref("SNB-1"), "/account/orders/SNB-1#kirim-bukti");
    assert.equal(reminderBannerVisible("/", null, "SNB-1"), true);
    assert.equal(reminderBannerVisible("/account/orders/SNB-1", "SNB-1", "SNB-1"), false);
    assert.equal(reminderBannerVisible("/payment", "SNB-1", "SNB-1"), false);
    assert.equal(reminderBannerVisible("/account/orders", null, "SNB-1"), false);
    assert.equal(proofReminderOrder([order({ id: "A", createdAt: "2026-12-07T09:00" }), order({ id: "B", createdAt: "2026-12-08T09:00" }), order({ id: "C", paymentStatus: "paid" })])?.id, "B");
  });
});
