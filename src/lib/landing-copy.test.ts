import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { SHIPPING_BADGE, SITE_INTRO } from "./config";
import { localIsoFromString, tsToLocal } from "./data/convert";
import { formatDate } from "./format";
import { planReviewDates } from "./migrations/review-dates";
import { FOOTER_NAV, HEADER_NAV, menuNumber, NAV } from "./navigation";
import { orderChoice, orderChoices, orderChoiceSummary } from "./order-choices";
import { parsePaymentSettings } from "./payment-settings";
import { reviewFromDoc } from "./review-doc";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [full] : [];
  });
}

describe("tagline dan badge netral", () => {
  it("teks baru sesuai copy", () => {
    assert.equal(SITE_INTRO, "Jajan favorit Bandung, kamu tinggal pilih, kami yang beliin.");
    assert.equal(SHIPPING_BADGE, "Kirim dalam & luar kota Bandung");
  });

  it("kalimat lama gak tersisa di kode", () => {
    const old = [/buat kamu yang lagi jauh/i, /kami yang cariin/i, /Kirim ke seluruh Indonesia/i, /Jastip jajanan favorit dari Bandung/i];
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const re of old) assert.equal(re.test(text), false, `${path.relative(ROOT, file)} masih punya ${re}`);
    }
  });

  it("hero, footer, meta description, dan marquee memakai sumber yang sama", () => {
    assert.match(read("src/components/shop/home-page.tsx"), /\{SITE_INTRO\}/);
    assert.match(read("src/components/shop/footer.tsx"), /\{SITE_INTRO\}/);
    assert.match(read("src/app/layout.tsx"), /description: SITE_INTRO/);
    assert.match(read("src/components/shop/navbar.tsx"), /\{SHIPPING_BADGE\}/);
  });
});

describe("perbandingan cara order", () => {
  it("tiga pilihan dengan aturan dari settings bawaan", () => {
    const settings = parsePaymentSettings({});
    const [batch, dadakan, prioritas] = orderChoices(settings);
    assert.deepEqual([batch.key, dadakan.key, prioritas.key], ["batch", "dadakan", "prioritas"]);
    assert.equal(batch.payment, "Bayar langsung setelah checkout");
    assert.equal(dadakan.payment, "Admin konfirmasi dulu, baru bayar");
    assert.equal(prioritas.fee, `Biaya jasa + biaya prioritas Rp${settings.prioritas.fee.toLocaleString("id-ID")}/order`);
    assert.equal(settings.prioritas.fee, 15000);
    assert.match(prioritas.when, new RegExp(`minimal ${settings.prioritas.minLeadHours} jam`));
  });

  it("nominal dan jeda prioritas ikut settings, termasuk status tutup", () => {
    const settings = parsePaymentSettings({ prioritasFee: 20000, prioritasMinLeadHours: 3, acceptPrioritas: false, acceptDadakan: false });
    const prioritas = orderChoice(settings, "prioritas");
    assert.equal(prioritas.fee, `Biaya jasa + biaya prioritas Rp${settings.prioritas.fee.toLocaleString("id-ID")}/order`);
    assert.match(prioritas.when, new RegExp(`minimal ${settings.prioritas.minLeadHours} jam`));
    assert.equal(prioritas.open, settings.prioritas.acceptPrioritas);
    assert.equal(orderChoice(settings, "dadakan").open, settings.dadakan.acceptDadakan);
    assert.equal(orderChoice(settings, "batch").open, true);
  });

  it("ringkasan checkout sama isinya dengan kartu beranda", () => {
    const choice = orderChoice(parsePaymentSettings({}), "dadakan");
    assert.equal(orderChoiceSummary(choice), "Pilih tanggal belanja sendiri · admin konfirmasi dulu, baru bayar · biaya jasa biasa");
  });

  it("beranda dan checkout memakai fungsi yang sama", () => {
    assert.match(read("src/components/shop/home-page.tsx"), /orderChoices\(paymentSettings\)/);
    const checkout = read("src/app/(shop)/checkout/page.tsx");
    for (const key of ["batch", "dadakan", "prioritas"]) assert.match(checkout, new RegExp(`orderChoice\\(paymentSettings, "${key}"\\)`));
  });
});

describe("navigasi satu sumber", () => {
  it("penomoran menu berurutan dari index, link Instagram ikut nomor berikutnya", () => {
    assert.deepEqual([...HEADER_NAV.map((_, i) => menuNumber(i)), menuNumber(HEADER_NAV.length)], ["01", "02", "03", "04", "05", "06", "07"]);
    const navbar = read("src/components/shop/navbar.tsx");
    assert.equal(/text-pink-deep">0\d</.test(navbar), false);
    assert.match(navbar, /menuNumber\(links\.length\)/);
  });

  it("label pesanan seragam", () => {
    assert.equal(NAV.orders.label, "Pesanan Saya");
    assert.equal(NAV.orders.short, "Pesanan");
    assert.equal(NAV.track.label, "Lacak Pesanan");
    assert.ok(HEADER_NAV.includes(NAV.orders));
    assert.ok(FOOTER_NAV.includes(NAV.orders) && FOOTER_NAV.includes(NAV.track));
    for (const file of ["src/components/shop/navbar.tsx", "src/components/shop/footer.tsx", "src/components/shop/track-page.tsx"]) assert.equal(/Cek Pesanan/i.test(read(file)), false, file);
  });
});

describe("tanggal tampil dalam Asia/Jakarta", () => {
  it("string UTC diubah ke jam Jakarta, string lokal dibiarkan", () => {
    assert.equal(localIsoFromString("2026-12-06T23:30:00.000Z"), "2026-12-07T06:30");
    assert.equal(localIsoFromString("2026-12-06T19:18"), "2026-12-06T19:18");
    assert.equal(tsToLocal({ toDate: () => new Date("2026-12-06T17:05:00Z") }), "2026-12-07T00:05");
    assert.equal(tsToLocal(new Date("2026-12-06T17:05:00Z")), "2026-12-07T00:05");
  });

  it("ulasan dan balasan dari Firestore memakai tanggal Jakarta yang sama", () => {
    const review = reviewFromDoc("r1", {
      createdAt: { toDate: () => new Date("2026-12-06T17:30:00Z") },
      publishedAt: { toDate: () => new Date("2026-12-06T17:40:00Z") },
      reply: { text: "Makasih!", at: "2026-12-06T18:00:00.000Z" },
      status: "published",
    });
    assert.equal(formatDate(review.createdAt), "7 Des 2026");
    assert.equal(formatDate(review.reply!.at), "7 Des 2026");
  });

  it("script cek tanggal: lapor balasan sebelum ulasan, rapikan string UTC", () => {
    const plan = planReviewDates([
      { id: "ok", data: { createdAt: { toDate: () => new Date("2026-12-06T04:54:00Z") }, reply: { text: "a", at: "2026-12-06T19:16" } } },
      { id: "utc", data: { createdAt: { toDate: () => new Date("2026-12-06T10:00:00Z") }, reply: { text: "b", at: "2026-12-06T23:00:00.000Z" } } },
      { id: "early", data: { createdAt: { toDate: () => new Date("2026-12-07T01:00:00Z") }, reply: { text: "c", at: "2026-12-06T20:00" } } },
      { id: "none", data: { createdAt: { toDate: () => new Date("2026-12-07T01:00:00Z") } } },
    ]);
    assert.equal(plan.checked, 4);
    assert.equal(plan.replies, 3);
    assert.deepEqual(plan.patches, [{ id: "utc", replyAt: "2026-12-07T06:00", from: "2026-12-06T23:00:00.000Z" }]);
    assert.deepEqual(plan.reports, ["[early] balasan 2026-12-06T20:00 lebih awal dari ulasan 2026-12-07T08:00"]);
  });
});
