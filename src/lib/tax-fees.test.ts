import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { preOrderTax, queueTotal } from "./antri";
import { cartTotals } from "./cart-check";
import { feeRuleSummary, groupTierText, nextTier, productFeeLabel, resolveFee, tierFor, validateFeeGroups } from "./fees";
import { buildImportWrites, previewImport } from "./menu-import/plan";
import { parseMenuImport } from "./menu-import/schema";
import { cancelRefundPlan, effectiveTotals, refundItem, replaceItem } from "./order-rules";
import { priceOrder } from "./order-pricing";
import { parsePaymentSettings, validatePricingSettings } from "./payment-settings";
import { groupHint, groupRateText, orderTotal, priceLines } from "./pricing";
import { matchReasons } from "./proof/match";
import { deliveredLines, shortageForOrder, shortageRefundFor } from "./shortage";
import { orderTaxes, refundTaxFor, roundTax, taxBadge } from "./tax";
import { evaluateVoucher } from "./vouchers";
import { itemSummary } from "./wa-templates";
import type { ExtractedProof, FeeGroup, Order, OrderItem, Product, Restaurant, Voucher } from "./types";

const NOW = "2026-12-09T10:00";

const CUP: FeeGroup = { id: "cup", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] };
const LITER: FeeGroup = { id: "botol-liter", name: "Botol liter", unit: "botol", tiers: [{ minQty: 1, amount: 20000 }] };

function resto(over: Partial<Restaurant> = {}): Restaurant {
  return {
    id: "r-kopi",
    slug: "kopi",
    name: "Kopi Senja",
    description: "Kopi",
    coverImage: "",
    logo: "",
    tone: "#fff",
    category: "Minuman",
    location: "Bandung",
    isAvailable: true,
    menuCategories: ["Kopi"],
    createdAt: "2026-12-01",
    feeRule: { amount: 10000, unit: "pcs" },
    bundleFee: 30000,
    feeGroups: [CUP, LITER],
    ...over,
  };
}

function prod(id: string, price: number, over: Partial<Product> = {}): Product {
  return {
    id,
    restaurantId: "r-kopi",
    slug: id,
    name: id,
    description: "",
    image: "",
    price,
    jastipFee: 0,
    feeUnit: "pcs",
    category: "Kopi",
    stock: "in-stock",
    isAvailable: true,
    ...over,
  };
}

const maps = (products: Product[], restaurants: Restaurant[]) => ({ p: new Map(products.map((x) => [x.id, x])), r: new Map(restaurants.map((x) => [x.id, x])) });

const NOTAX = resto({ id: "r-roti", name: "Roti Inklusif", feeGroups: [], tax: { pricesIncludeTax: true, rate: 0.11 } });
const TAXED = resto({ tax: { pricesIncludeTax: false, rate: 0.11 } });

function order(patch: Partial<Order> = {}): Order {
  return {
    id: "SNB-1-ABCD",
    createdAt: NOW,
    customerId: "u1",
    customerName: "Rina",
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "b1",
    restaurantIds: ["r-kopi"],
    items: [],
    subtotal: 0,
    jastipTotal: 0,
    deliveryFee: 0,
    total: 0,
    paymentMethod: { type: "bank", provider: "bca" },
    paymentStatus: "paid",
    status: "shopping",
    ...patch,
  } as Order;
}

function pricedOrder(products: Product[], lines: { productId: string; qty: number }[], restaurants: Restaurant[], extra: Partial<Order> = {}) {
  const { p, r } = maps(products, restaurants);
  const res = priceOrder(lines, p, r);
  if ("error" in res) throw new Error(res.error);
  const total = orderTotal({ subtotal: res.subtotal, jastip: res.jastipTotal, tax: res.taxTotal, priorityFee: extra.priorityFee, voucherDiscount: extra.voucherDiscount });
  return order({ items: res.items, subtotal: res.subtotal, jastipTotal: res.jastipTotal, taxTotal: res.taxTotal, taxes: res.taxes, total, restaurantIds: res.restaurantIds, ...extra });
}

describe("PPN per resto", () => {
  it("resto yang harganya sudah termasuk PPN gak kena PPN", () => {
    const roti = prod("roti", 25000, { restaurantId: "r-roti" });
    const { p, r } = maps([roti], [NOTAX]);
    const res = priceOrder([{ productId: "roti", qty: 2 }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.taxTotal, 0);
    assert.deepEqual(res.taxes, [{ restaurantId: "r-roti", taxRate: 0.11, taxAmount: 0, pricesIncludeTax: true }]);
    assert.equal(res.total, res.subtotal + res.jastipTotal);
  });

  it("resto tanpa field tax dianggap sudah termasuk PPN", () => {
    const { p, r } = maps([prod("a", 50000)], [resto({ tax: undefined })]);
    const res = priceOrder([{ productId: "a", qty: 1 }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.taxTotal, 0);
  });

  it("PPN 11% dari harga produk, dibulatkan ke atas ke Rp100", () => {
    const kopi = prod("kopi", 31000);
    const { p, r } = maps([kopi], [TAXED]);
    const res = priceOrder([{ productId: "kopi", qty: 3 }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.subtotal, 93000);
    assert.equal(res.taxTotal, 10300);
    assert.deepEqual(res.taxes, [{ restaurantId: "r-kopi", taxRate: 0.11, taxAmount: 10300, pricesIncludeTax: false }]);
  });

  it("tarif PPN bisa beda per resto", () => {
    const { p, r } = maps([prod("a", 100000)], [resto({ tax: { pricesIncludeTax: false, rate: 0.1 } })]);
    const res = priceOrder([{ productId: "a", qty: 1 }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.taxTotal, 10000);
  });

  it("pembulatan bisa Rp1 atau Rp100, dan gak kebablasan gara-gara floating point", () => {
    assert.equal(roundTax(10230, 100), 10300);
    assert.equal(roundTax(10230, 1), 10230);
    assert.equal(roundTax(10000 * 0.11, 100), 1100);
    assert.equal(roundTax(1000 * 0.11, 100), 200);
    assert.equal(roundTax(0, 100), 0);
    const kopi = prod("kopi", 31000);
    const { p, r } = maps([kopi], [TAXED]);
    const res = priceOrder([{ productId: "kopi", qty: 3 }], p, r, [], { taxRounding: 1 });
    assert.ok(!("error" in res));
    assert.equal(res.taxTotal, 10230);
  });

  it("PPN ikut tambahan harga modifier", () => {
    const kopi = prod("kopi", 30000, { modifiers: [{ id: "size", name: "Ukuran", required: true, multi: false, options: [{ id: "l", name: "Large", price: 5000 }] }] });
    const { p, r } = maps([kopi], [TAXED]);
    const res = priceOrder([{ productId: "kopi", qty: 2, modifiers: { size: ["l"] } }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.subtotal, 70000);
    assert.equal(res.taxTotal, 7700);
  });

  it("PPN per resto dihitung terpisah di order campur", () => {
    const kopi = prod("kopi", 50000);
    const roti = prod("roti", 20000, { restaurantId: "r-roti" });
    const res = priceLines([
      { product: kopi, restaurant: TAXED, qty: 1 },
      { product: roti, restaurant: NOTAX, qty: 2 },
    ]);
    assert.equal(res.tax, 5500);
    assert.deepEqual(res.taxes.map((t) => [t.restaurantId, t.taxAmount]), [["r-kopi", 5500], ["r-roti", 0]]);
  });

  it("PPN gak kena biaya jasa, biaya prioritas, atau voucher", () => {
    const kopi = prod("kopi", 40000, { feeGroupId: "cup" });
    const voucher: Voucher = { code: "HEMAT", type: "amount", value: 5000, maxDiscount: null, minSubtotal: 0, startsAt: "2026-12-01T00:00", endsAt: "2026-12-31T23:59", quota: null, perUserLimit: 1, firstOrderOnly: false, restaurantIds: [], batchIds: [], active: true, usedCount: 0, totalDiscount: 0 };
    const { p, r } = maps([kopi], [TAXED]);
    const res = priceOrder([{ productId: "kopi", qty: 1 }], p, r);
    assert.ok(!("error" in res));
    assert.equal(res.jastipTotal, 15000);
    assert.equal(res.taxTotal, 4400);
    const v = evaluateVoucher(voucher, { subtotal: res.subtotal, batchId: "b1", items: res.items }, { now: NOW, userUses: 0, hasPriorOrder: false });
    assert.ok(!("error" in v));
    assert.equal(v.eligibleFee, 15000);
    const total = orderTotal({ subtotal: res.subtotal, jastip: res.jastipTotal, tax: res.taxTotal, priorityFee: 15000, voucherDiscount: v.discount });
    assert.equal(total, 40000 + 4400 + 15000 + 15000 - 5000);
  });

  it("total keranjang di client sama dengan server, termasuk PPN dan tingkatan", () => {
    const matcha = prod("matcha", 32000, { feeGroupId: "cup" });
    const latte = prod("latte", 28000, { feeGroupId: "cup" });
    const lines = [
      { product: matcha, qty: 2, restaurant: TAXED },
      { product: latte, qty: 2, restaurant: TAXED },
    ];
    const cart = cartTotals(lines);
    const { p, r } = maps([matcha, latte], [TAXED]);
    const server = priceOrder([{ productId: "matcha", qty: 2 }, { productId: "latte", qty: 2 }], p, r);
    assert.ok(!("error" in server));
    assert.equal(cart.total, server.total);
    assert.equal(cart.tax, server.taxTotal);
    assert.equal(cart.fees.matcha.amount, 10000);
  });

  it("pra-cek Gemini mencocokkan nominal total termasuk PPN", () => {
    const o = pricedOrder([prod("kopi", 31000)], [{ productId: "kopi", qty: 3 }], [TAXED]);
    assert.equal(o.total, 93000 + 10300 + 3 * 10000);
    const base: ExtractedProof = { isPaymentProof: true, amount: o.total, paidAt: "2026-12-09T10:05", recipientName: "Shop and Bite", reference: "REF12345", app: "BCA", confidence: 0.9 };
    const created = Date.parse("2026-12-09T10:00:00+07:00");
    const ok = matchReasons(base, { total: o.total, createdAtMs: created }, ["Shop and Bite"], created + 10 * 60 * 1000);
    assert.deepEqual(ok.filter((x) => x.startsWith("Nominal")), []);
    const withoutTax = matchReasons({ ...base, amount: o.total - 10300 }, { total: o.total, createdAtMs: created }, ["Shop and Bite"], created + 10 * 60 * 1000);
    assert.ok(withoutTax.some((x) => x.startsWith("Nominal beda")));
  });

  it("badge +PPN cuma muncul di resto yang belum termasuk PPN", () => {
    assert.equal(taxBadge(TAXED), "+PPN 11%");
    assert.equal(taxBadge(NOTAX), null);
    assert.equal(taxBadge(resto({ tax: undefined })), null);
  });

  it("WA ringkasan item nyebut PPN per resto", () => {
    const o = pricedOrder([prod("kopi", 31000)], [{ productId: "kopi", qty: 3 }], [TAXED]);
    assert.match(itemSummary(o), /PPN 11%: Rp10\.300/);
  });

  it("pre-order jasa antri kena PPN resto terkait", () => {
    const tax = preOrderTax(93000, "r-kopi", TAXED, 100);
    assert.equal(tax?.taxAmount, 10300);
    assert.equal(queueTotal(25000, 93000, tax), 25000 + 93000 + 10300);
    assert.equal(preOrderTax(93000, "r-roti", NOTAX)?.taxAmount, 0);
    assert.equal(preOrderTax(93000, null, TAXED), null);
  });

  it("pembulatan dan biaya minuman diambil dari settings", () => {
    const s = parsePaymentSettings({ drinkFee: 7000, taxRounding: 1 });
    assert.deepEqual(s.pricing, { drinkFee: 7000, taxRounding: 1 });
    assert.deepEqual(parsePaymentSettings({}).pricing, { drinkFee: 5000, taxRounding: 100 });
    assert.deepEqual(parsePaymentSettings({ taxRounding: 50, drinkFee: -1 }).pricing, { drinkFee: 5000, taxRounding: 100 });
    assert.ok("error" in validatePricingSettings({ taxRounding: 10 }));
    assert.deepEqual(validatePricingSettings({ drinkFee: 6000, taxRounding: 1 }), { drinkFee: 6000, taxRounding: 1 });
  });
});

describe("refund dan ganti varian dengan PPN", () => {
  const kopi = prod("kopi", 30000);
  const roti = prod("roti", 20000);

  it("refund item ngembaliin harga + fee + PPN proporsional pakai taxRate snapshot", () => {
    const o = pricedOrder([kopi, roti], [{ productId: "kopi", qty: 2 }, { productId: "roti", qty: 1 }], [TAXED]);
    assert.equal(o.taxTotal, 8800);
    const res = refundItem(o, { productId: "kopi", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const item = (res.patch.items as OrderItem[]).find((i) => i.productId === "kopi")!;
    assert.equal(item.stockOut?.action, "refund");
    if (item.stockOut?.action !== "refund") return;
    assert.equal(item.stockOut.tax, 6600);
    assert.equal(item.stockOut.amount, 60000 + 20000 + 6600);
    const after = { ...o, items: res.patch.items as OrderItem[] };
    assert.equal(effectiveTotals(after).tax, 8800 - 6600);
  });

  it("refund total gak pernah melebihi yang dibayar", () => {
    const o = pricedOrder([kopi], [{ productId: "kopi", qty: 1 }], [TAXED], { refund: { status: "pending", amount: 40000 } });
    const res = refundItem(o, { productId: "kopi", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const item = (res.patch.items as OrderItem[])[0];
    assert.ok(item.stockOut?.action === "refund");
    if (item.stockOut?.action !== "refund") return;
    assert.equal(item.stockOut.amount, o.total - 40000);
  });

  it("pembatalan ngembaliin total termasuk PPN", () => {
    const o = pricedOrder([kopi], [{ productId: "kopi", qty: 1 }], [TAXED]);
    assert.equal(cancelRefundPlan(o)?.amount, 30000 + 3300 + 10000);
  });

  it("stok kurang: refund unit yang gak terkirim ikut PPN-nya", () => {
    const o = pricedOrder([kopi], [{ productId: "kopi", qty: 3 }], [TAXED]);
    assert.equal(shortageRefundFor(o, o.items[0], 1), 30000 + 10000 + 3300);
    const res = shortageForOrder(o, { productId: "kopi", fulfilled: 2, by: "a", now: NOW });
    assert.ok(!("error" in res));
    assert.equal(res.shortage?.refundTax, 3300);
  });

  it("ganti varian lebih mahal: selisih harga dikali (1 + rate)", () => {
    const o = pricedOrder([kopi], [{ productId: "kopi", qty: 2 }], [TAXED]);
    const res = replaceItem(o, { productId: "kopi", replacement: prod("kopi-l", 35000), chargeId: "xcabcdefgh", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const charges = res.patch.extraCharges as { amount: number }[];
    assert.equal(charges[0].amount, 10000 + 1100);
    const item = (res.patch.items as OrderItem[])[0];
    assert.equal(item.stockOut?.action === "replace" ? item.stockOut.priceAdjustment?.tax : null, 1100);
    const after = { ...o, items: res.patch.items as OrderItem[] };
    assert.equal(effectiveTotals(after).tax, o.taxTotal! + 1100);
    assert.equal(effectiveTotals(after).subtotal, o.subtotal + 10000);
  });

  it("ganti varian lebih murah: refund selisih termasuk PPN", () => {
    const o = pricedOrder([kopi], [{ productId: "kopi", qty: 2 }], [TAXED]);
    const res = replaceItem(o, { productId: "kopi", replacement: prod("kopi-s", 25000), resolution: "refund", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const item = (res.patch.items as OrderItem[])[0];
    const adj = item.stockOut?.action === "replace" ? item.stockOut.priceAdjustment : null;
    assert.equal(adj?.type, "cheaper");
    assert.equal(adj?.amount, 10000 + 1100);
  });

  it("order lama tanpa snapshot pajak dianggap sudah termasuk PPN", () => {
    const legacy = order({ items: [{ productId: "kopi", restaurantId: "r-kopi", restaurantName: "Kopi", name: "Kopi", price: 30000, jastipFee: 10000, qty: 2 }], subtotal: 60000, jastipTotal: 20000, total: 80000 });
    assert.equal(refundTaxFor(legacy, "r-kopi", 30000), 0);
    assert.equal(effectiveTotals(legacy).tax, 0);
    const res = refundItem(legacy, { productId: "kopi", by: "a", now: NOW });
    assert.ok(!("error" in res));
    const item = (res.patch.items as OrderItem[])[0];
    assert.ok(item.stockOut?.action === "refund");
    if (item.stockOut?.action !== "refund") return;
    assert.equal(item.stockOut.amount, 80000);
    assert.equal(item.stockOut.tax, undefined);
    const replaced = replaceItem(legacy, { productId: "kopi", replacement: prod("kopi-l", 35000), chargeId: "xcabcdefgh", by: "a", now: NOW });
    assert.ok(!("error" in replaced));
    assert.equal((replaced.patch.extraCharges as { amount: number }[])[0].amount, 10000);
  });
});

describe("urutan biaya jasa per produk", () => {
  const r = resto();

  it("override > grup > minuman > bundling > default resto", () => {
    assert.deepEqual(resolveFee(prod("a", 1, { feeGroupId: "cup", isDrink: true, isBundle: true, feeOverride: { amount: 3000, unit: "pcs" } }), r), { amount: 3000, unit: "pcs", source: "product" });
    assert.deepEqual(resolveFee(prod("b", 1, { feeGroupId: "cup", isDrink: true, isBundle: true }), r), { amount: 15000, unit: "cup", source: "group", group: { id: "cup", name: "Cup", minQty: 1 } });
    assert.deepEqual(resolveFee(prod("c", 1, { isDrink: true, isBundle: true }), r), { amount: 5000, unit: "cup", source: "drink" });
    assert.deepEqual(resolveFee(prod("d", 1, { isBundle: true }), r), { amount: 30000, unit: "bundling", source: "bundle" });
    assert.deepEqual(resolveFee(prod("e", 1), r), { amount: 10000, unit: "pcs", source: "restaurant" });
  });

  it("minuman tanpa grup pakai biaya minuman dari settings", () => {
    assert.equal(resolveFee(prod("c", 1, { isDrink: true }), r, { drinkFee: 7000 }).amount, 7000);
  });

  it("grup yang udah dihapus dari resto balik ke aturan biasa", () => {
    assert.equal(resolveFee(prod("x", 1, { feeGroupId: "hilang", isDrink: true }), r).source, "drink");
  });

  it("label kartu menu dan ringkasan resto nyebut tingkatan", () => {
    assert.equal(groupTierText(CUP), "Rp15.000/cup (Rp10.000/cup mulai 4 cup)");
    assert.equal(productFeeLabel({ ...prod("m", 1, { feeGroupId: "cup" }), jastipFee: 15000, feeUnit: "cup" }, r), "Biaya jasa Rp15.000/cup (Rp10.000/cup mulai 4 cup)");
    assert.match(feeRuleSummary(r), /Cup Rp15\.000\/cup \(Rp10\.000\/cup mulai 4 cup\)/);
  });
});

describe("tingkatan grup biaya jasa", () => {
  const r = resto();
  const matcha = prod("matcha", 30000, { feeGroupId: "cup" });
  const kopi = prod("kopi", 25000, { feeGroupId: "cup" });
  const roti = prod("roti", 15000);

  it("tier dihitung dari total qty grup lintas produk, semua item kena tarif yang sama", () => {
    const res = priceLines([
      { product: matcha, restaurant: r, qty: 2 },
      { product: kopi, restaurant: r, qty: 2 },
      { product: roti, restaurant: r, qty: 1 },
    ]);
    assert.deepEqual(res.items.map((i) => [i.productId, i.jastipFee]), [["matcha", 10000], ["kopi", 10000], ["roti", 10000]]);
    assert.equal(res.jastip, 4 * 10000 + 10000);
  });

  it("di bawah batas pakai tarif tingkat pertama", () => {
    const res = priceLines([
      { product: matcha, restaurant: r, qty: 2 },
      { product: kopi, restaurant: r, qty: 1 },
    ]);
    assert.deepEqual(res.items.map((i) => i.jastipFee), [15000, 15000]);
  });

  it("grup sama di resto lain gak digabung", () => {
    const other = resto({ id: "r-lain", name: "Lain" });
    const res = priceLines([
      { product: matcha, restaurant: r, qty: 2 },
      { product: { ...kopi, restaurantId: "r-lain" }, restaurant: other, qty: 2 },
    ]);
    assert.deepEqual(res.items.map((i) => i.jastipFee), [15000, 15000]);
  });

  it("petunjuk hemat: tambah X lagi", () => {
    const res = priceLines([
      { product: matcha, restaurant: r, qty: 2 },
      { product: kopi, restaurant: r, qty: 1 },
    ]);
    assert.equal(res.groups.length, 1);
    assert.equal(groupHint(res.groups[0]), "Tambah 1 cup lagi, biaya jasa jadi Rp10.000/cup");
    assert.equal(groupRateText(res.groups[0]), "Cup: 3 cup · biaya jasa Rp15.000/cup");
    const full = priceLines([{ product: matcha, restaurant: r, qty: 4 }]);
    assert.equal(groupHint(full.groups[0]), null);
    assert.deepEqual(nextTier(CUP, 1), { minQty: 4, amount: 10000, need: 3 });
    assert.deepEqual(tierFor(CUP, 9), { minQty: 4, amount: 10000 });
  });

  it("snapshot di order: grup, nama, tier, fee per unit, dan PPN per resto", () => {
    const { p, r: rs } = maps([matcha, kopi], [TAXED]);
    const res = priceOrder([{ productId: "matcha", qty: 2 }, { productId: "kopi", qty: 2 }], p, rs);
    assert.ok(!("error" in res));
    assert.deepEqual(
      res.items.map((i) => ({ id: i.feeGroupId, name: i.feeGroupName, tier: i.feeTierMinQty, fee: i.jastipFee, unit: i.feeUnit })),
      [
        { id: "cup", name: "Cup", tier: 4, fee: 10000, unit: "cup" },
        { id: "cup", name: "Cup", tier: 4, fee: 10000, unit: "cup" },
      ],
    );
    assert.deepEqual(res.taxes, [{ restaurantId: "r-kopi", taxRate: 0.11, taxAmount: 12100, pricesIncludeTax: false }]);
  });

  it("minimal pembelian dan kelipatan box tetap berlaku", () => {
    const strict = resto({ feeRule: { amount: 10000, unit: "pcs", minQty: 3 } });
    const { p, r: rs } = maps([roti], [strict]);
    const res = priceOrder([{ productId: "roti", qty: 1 }], p, rs);
    assert.ok("error" in res);
  });

  it("stok kurang gak menaikkan biaya jasa item yang tetap dikirim", () => {
    const o = pricedOrder([matcha, kopi], [{ productId: "matcha", qty: 2 }, { productId: "kopi", qty: 2 }], [r]);
    assert.equal(o.items[0].jastipFee, 10000);
    const res = shortageForOrder(o, { productId: "matcha", fulfilled: 1, by: "a", now: NOW });
    assert.ok(!("error" in res));
    const next = (res.patch.items as OrderItem[])[0];
    assert.equal(next.jastipFee, 10000);
    assert.deepEqual(deliveredLines(next).map((l) => l.fee), [10000]);
    assert.equal(res.shortage?.refundAmount, 30000 + 10000);
    const other = (res.patch.items as OrderItem[])[1];
    assert.equal(other.jastipFee, 10000);
  });

  it("ganti varian ke grup lain: tarif grup tujuan dihitung ulang tanpa naikin item lain", () => {
    const literDrink = prod("teh-liter", 30000, { feeGroupId: "botol-liter" });
    const o = pricedOrder([matcha, kopi], [{ productId: "matcha", qty: 2 }, { productId: "kopi", qty: 2 }], [r]);
    const res = replaceItem(o, { productId: "matcha", replacement: literDrink, chargeId: "xcabcdefgh", pricing: { restaurant: r }, by: "a", now: NOW });
    assert.ok(!("error" in res));
    const items = res.patch.items as OrderItem[];
    assert.equal(items[0].jastipFee, 20000);
    assert.equal(items[0].feeGroupId, "botol-liter");
    assert.equal(items[0].feeUnit, "botol");
    assert.equal(items[1].jastipFee, 10000);
    const charge = (res.patch.extraCharges as { amount: number }[])[0];
    assert.equal(charge.amount, (20000 - 10000) * 2);
    const after = { ...o, items };
    assert.equal(effectiveTotals(after).jastip, o.jastipTotal + 20000);
  });

  it("ganti varian dalam grup yang sama gak ngubah fee yang dibayar", () => {
    const o = pricedOrder([matcha, kopi], [{ productId: "matcha", qty: 2 }, { productId: "kopi", qty: 2 }], [r]);
    const res = replaceItem(o, { productId: "matcha", replacement: prod("matcha-oat", 30000, { feeGroupId: "cup" }), pricing: { restaurant: r }, by: "a", now: NOW });
    assert.ok(!("error" in res));
    assert.equal((res.patch.items as OrderItem[])[0].jastipFee, 10000);
    assert.equal(res.patch.extraCharges, undefined);
  });

  it("validasi grup: minQty unik, naik, dan mulai dari 1", () => {
    assert.ok("error" in validateFeeGroups([{ name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 1, amount: 10000 }] }]));
    assert.ok("error" in validateFeeGroups([{ name: "Cup", unit: "cup", tiers: [{ minQty: 2, amount: 15000 }] }]));
    assert.ok("error" in validateFeeGroups([{ name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 5, amount: 10000 }, { minQty: 4, amount: 9000 }] }]));
    assert.ok("error" in validateFeeGroups([{ name: "Cup", unit: "gelas", tiers: [{ minQty: 1, amount: 15000 }] }]));
    const ok = validateFeeGroups([{ name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] }, { name: "Botol liter", unit: "botol", tiers: [{ minQty: 1, amount: 20000 }] }]);
    assert.ok(!("error" in ok));
    assert.deepEqual(ok.map((g) => g.id), ["cup", "botol-liter"]);
  });
});

describe("JSON import dengan tax dan feeGroups", () => {
  const base = {
    schemaVersion: 1,
    mode: "merge",
    restaurant: {
      name: "Kopi Senja",
      category: "Minuman",
      tax: { pricesIncludeTax: false, rate: 11 },
      feeGroups: [{ name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: "15k" }, { minQty: 4, amount: 10000 }] }],
    },
    products: [
      { name: "Matcha", price: 30000, category: "Minuman", isDrink: true, feeGroup: "cup" },
      { name: "Roti", price: 15000, category: "Snack", feeGroup: "" },
    ],
  };

  it("parsing toleran: rate persen dan nominal 15k dirapikan", () => {
    const res = parseMenuImport(JSON.stringify(base));
    assert.ok(res.ok, res.ok ? "" : JSON.stringify(res.errors));
    if (!res.ok) return;
    assert.equal(res.data.restaurant.tax?.rate, 0.11);
    assert.equal(res.data.restaurant.feeGroups?.[0].tiers[0].amount, 15000);
    assert.equal(res.data.products[1].feeGroup, null);
    assert.ok(res.warnings.some((w) => w.path === "restaurant.tax.rate"));
  });

  it("feeGroup produk yang gak ada di feeGroups ditolak", () => {
    const res = parseMenuImport({ ...base, products: [{ name: "Matcha", price: 30000, feeGroup: "Botol" }] });
    assert.ok(!res.ok);
    if (res.ok) return;
    assert.ok(res.errors.some((e) => e.path === "products[0].feeGroup"));
  });

  it("tingkatan yang gak urut ditolak", () => {
    const res = parseMenuImport({ ...base, restaurant: { ...base.restaurant, feeGroups: [{ name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 1, amount: 10000 }] }] } });
    assert.ok(!res.ok);
  });

  it("resto baru: tax, feeGroups, dan feeGroupId produk ikut ditulis", () => {
    const parsed = parseMenuImport(base);
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    let n = 0;
    const built = buildImportWrites(parsed.data, { restaurants: [], products: [], batches: [] }, { deactivateIds: [], addToBatches: false }, { newId: (prefix) => `${prefix}id${++n}`, today: "2026-12-09" });
    assert.ok(!("error" in built));
    const r = built.writes.restaurant!.data as unknown as Restaurant;
    assert.deepEqual(r.tax, { pricesIncludeTax: false, rate: 0.11 });
    assert.deepEqual(r.feeGroups, [{ id: "cup", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] }]);
    const matcha = built.writes.products.find((p) => (p.data as unknown as Product).name === "Matcha")!.data as unknown as Product;
    assert.equal(matcha.feeGroupId, "cup");
    assert.equal(matcha.jastipFee, 15000);
    const roti = built.writes.products.find((p) => (p.data as unknown as Product).name === "Roti")!.data as unknown as Product;
    assert.equal(roti.feeGroupId, undefined);
  });

  it("resto lama: id grup dipertahankan dan perubahan tax tercatat buat undo", () => {
    const existing = resto({ id: "r-kopi", name: "Kopi Senja", feeGroups: [{ ...CUP, id: "cup-lama", tiers: [{ minQty: 1, amount: 15000 }] }], tax: { pricesIncludeTax: true, rate: 0.11 } });

    const old = prod("m-old", 30000, { name: "Matcha" });
    const parsed = parseMenuImport(base);
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    const ctx = { restaurants: [existing], products: [old], batches: [] };
    const plan = previewImport(parsed.data, ctx);
    assert.ok(plan.restaurant.changes.some((c) => c.field === "tax"));
    const built = buildImportWrites(parsed.data, ctx, { deactivateIds: [], addToBatches: false }, { newId: (prefix) => `${prefix}x`, today: "2026-12-09" });
    assert.ok(!("error" in built));
    const rw = built.writes.restaurant!;
    assert.deepEqual(rw.before.tax, { pricesIncludeTax: true, rate: 0.11 });
    assert.equal((rw.data.feeGroups as FeeGroup[])[0].id, "cup-lama");
    const pw = built.writes.products.find((p) => p.id === "m-old")!;
    assert.equal(pw.data.feeGroupId, "cup-lama");
    assert.ok(pw.unset.includes("feeGroupId"));
  });

  it("tanpa tax dan feeGroups di JSON, data resto gak disentuh", () => {
    const existing = resto({ id: "r-kopi", name: "Kopi Senja", feeGroups: [CUP], tax: { pricesIncludeTax: false, rate: 0.11 } });
    const parsed = parseMenuImport({ schemaVersion: 1, mode: "merge", restaurant: { name: "Kopi Senja" }, products: [{ name: "Matcha", price: 30000 }] });
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    const plan = previewImport(parsed.data, { restaurants: [existing], products: [], batches: [] });
    assert.ok(!plan.restaurant.changes.some((c) => c.field === "tax" || c.field === "feeGroups"));
  });

  it("orderTaxes nyimpen snapshot per resto", () => {
    const taxes = orderTaxes([{ restaurantId: "r-kopi", price: 10000, qty: 1 }], new Map([["r-kopi", TAXED]]));
    assert.deepEqual(taxes, [{ restaurantId: "r-kopi", taxRate: 0.11, taxAmount: 1100, pricesIncludeTax: false }]);
  });
});
