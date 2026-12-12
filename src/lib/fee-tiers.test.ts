import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPublicCatalog, patchPublicCatalog } from "./catalog-snapshot";
import { cartTotals } from "./cart-check";
import { applyFees, groupCardFee, overrideShadowsGroup, resolveFee, tierRanges, tierRangesText } from "./fees";
import { findShadowedOverrides, overrideReportLines } from "./migrations/fee-overrides";
import { priceOrder } from "./order-pricing";
import { draftPreview } from "../components/admin/fee-groups-editor";
import type { FeeGroup, Product, Restaurant } from "./types";

const CUP: FeeGroup = { id: "cup", name: "Cup", unit: "cup", tiers: [{ minQty: 4, amount: 10000 }, { minQty: 1, amount: 15000 }] };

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
    feeGroups: [CUP],
    ...over,
  };
}

function prod(id: string, over: Partial<Product> = {}): Product {
  return { id, restaurantId: "r-kopi", slug: id, name: id, description: "", image: "", price: 20000, jastipFee: 0, feeUnit: "pcs", category: "Kopi", stock: "in-stock", isAvailable: true, isDrink: true, feeGroupId: "cup", ...over };
}

const R = resto();
const LATTE = prod("latte");
const MATCHA = prod("matcha");
const LAMA = prod("lama", { feeOverride: { amount: 15000, unit: "cup" } });

function both(lines: { product: Product; qty: number }[], restaurants = [R]) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const applied = applyFees(lines.map((l) => l.product), restaurants, { drinkFee: 5000 });
  const client = cartTotals(lines.map((l, i) => ({ product: applied[i], qty: l.qty, restaurant: byId.get(l.product.restaurantId) })), { drinkFee: 5000 });
  const server = priceOrder(lines.map((l) => ({ productId: l.product.id, qty: l.qty })), new Map(lines.map((l) => [l.product.id, l.product])), byId, [], { drinkFee: 5000 });
  if ("error" in server) throw new Error(server.error);
  return { client, server };
}

describe("biaya jasa bertingkat", () => {
  it("tier berlaku lintas produk dalam grup yang sama", () => {
    const { client, server } = both([{ product: LATTE, qty: 2 }, { product: MATCHA, qty: 2 }]);
    assert.equal(client.jastip, 4 * 10000);
    assert.deepEqual(server.items.map((i) => i.jastipFee), [10000, 10000]);
    assert.equal(client.groups[0].qty, 4);
  });

  it("batas minQty tepat: N-1 pakai tingkat pertama, N pakai tingkat berikutnya", () => {
    assert.equal(both([{ product: LATTE, qty: 3 }]).server.jastipTotal, 3 * 15000);
    assert.equal(both([{ product: LATTE, qty: 4 }]).server.jastipTotal, 4 * 10000);
    assert.equal(both([{ product: LATTE, qty: 1 }, { product: MATCHA, qty: 2 }]).client.jastip, 3 * 15000);
    assert.equal(both([{ product: LATTE, qty: 1 }, { product: MATCHA, qty: 3 }]).client.jastip, 4 * 10000);
  });

  it("tingkatan yang tersimpan gak urut tetap diurutkan", () => {
    assert.deepEqual(tierRanges(CUP), [{ from: 1, to: 3, amount: 15000 }, { from: 4, to: null, amount: 10000 }]);
    assert.equal(tierRangesText(CUP), "1–3 cup: Rp15.000/cup, 4+ cup: Rp10.000/cup");
    assert.equal(tierRangesText({ unit: "botol", tiers: [{ minQty: 1, amount: 20000 }, { minQty: 2, amount: 15000 }, { minQty: 6, amount: 12000 }] }), "1 botol: Rp20.000/botol, 2–5 botol: Rp15.000/botol, 6+ botol: Rp12.000/botol");
  });

  it("hasil client sama dengan server untuk berbagai qty", () => {
    for (let a = 0; a <= 5; a++) {
      for (let b = 0; b <= 5; b++) {
        const lines = [{ product: LATTE, qty: a }, { product: MATCHA, qty: b }, { product: LAMA, qty: 1 }].filter((l) => l.qty > 0);
        const { client, server } = both(lines);
        assert.equal(client.jastip, server.jastipTotal, `latte ${a}, matcha ${b}`);
        assert.equal(client.total, server.total, `latte ${a}, matcha ${b}`);
      }
    }
  });

  it("override produk menutupi grup: tingkatan gak dipakai dan terdeteksi", () => {
    const { server } = both([{ product: LAMA, qty: 4 }]);
    assert.equal(server.jastipTotal, 4 * 15000);
    assert.equal(resolveFee(LAMA, R).source, "product");
    assert.equal(overrideShadowsGroup(LAMA, R), true);
    assert.equal(overrideShadowsGroup(LATTE, R), false);
    assert.equal(overrideShadowsGroup({ feeOverride: { amount: 1, unit: "pcs" } }, R), false);
    assert.equal(overrideShadowsGroup(LAMA, resto({ feeGroups: [] })), false);
  });

  it("produk yang override-nya menutupi grup gak ikut dihitung ke qty grup", () => {
    const { client } = both([{ product: LAMA, qty: 3 }, { product: LATTE, qty: 1 }]);
    assert.equal(client.groups[0].qty, 1);
    assert.equal(client.fees.latte.amount, 15000);
  });

  it("laporan dry-run override yang menutupi grup", () => {
    const orphan = prod("yatim", { feeGroupId: "dihapus" });
    const report = findShadowedOverrides([R], [LATTE, LAMA, orphan, prod("biasa", { feeGroupId: null, feeOverride: { amount: 5000, unit: "pcs" } })]);
    assert.equal(report.checked, 4);
    assert.equal(report.withOverride, 2);
    assert.deepEqual(report.shadowed.map((s) => [s.productId, s.group.id, s.sameAsFirstTier]), [["lama", "cup", true]]);
    assert.deepEqual(report.orphanGroupIds.map((o) => o.productId), ["yatim"]);
    const text = overrideReportLines(report).join("\n");
    assert.match(text, /\[lama\] Kopi Senja \/ lama: override Rp15\.000\/cup menang atas grup Cup \(1–3 cup: Rp15\.000\/cup, 4\+ cup: Rp10\.000\/cup\)/);
  });

  it("kartu menu nunjukin tarif yang berlaku dan petunjuk tingkat berikutnya", () => {
    const applied = applyFees([LATTE, LAMA], [R])[0];
    assert.deepEqual(groupCardFee(applied, R, 0), { label: "Biaya jasa Rp15.000/cup (Rp10.000/cup mulai 4 cup)", hint: null });
    assert.deepEqual(groupCardFee(applied, R, 3), { label: "Biaya jasa Rp15.000/cup (3 cup Cup di keranjang)", hint: "Tambah 1 cup lagi, biaya jasa jadi Rp10.000/cup" });
    assert.deepEqual(groupCardFee(applied, R, 4), { label: "Biaya jasa Rp10.000/cup (4 cup Cup di keranjang)", hint: null });
    const lama = applyFees([LAMA], [R])[0];
    assert.deepEqual(groupCardFee(lama, R, 4), { label: "Biaya jasa Rp15.000/cup", hint: null });
  });

  it("pratinjau editor tingkatan di admin Restaurants", () => {
    assert.equal(draftPreview({ id: "", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: 15000 }, { minQty: 4, amount: 10000 }] }), "1–3 cup: Rp15.000/cup, 4+ cup: Rp10.000/cup");
    assert.equal(draftPreview({ id: "", name: "Cup", unit: "cup", tiers: [{ minQty: 1, amount: null }] }), null);
  });

  it("snapshot katalog membawa feeGroups resto dan feeGroupId produk, termasuk setelah patch", () => {
    const base = buildPublicCatalog({
      restaurants: [{ id: R.id, data: { ...R, updatedAt: "x" } as unknown as Record<string, unknown> }],
      products: [{ id: LATTE.id, data: LATTE as unknown as Record<string, unknown> }],
      batches: [],
      settings: undefined,
      queuePlaces: [],
    });
    const decoded = JSON.parse(JSON.stringify(base)) as typeof base;
    assert.deepEqual(decoded.restaurants[0].feeGroups, [CUP]);
    assert.equal(decoded.products[0].feeGroupId, "cup");
    const changed = { ...CUP, tiers: [{ minQty: 1, amount: 15000 }, { minQty: 3, amount: 9000 }] };
    const patched = patchPublicCatalog(decoded, {
      restaurants: [{ id: R.id, data: { ...R, feeGroups: [changed] } as unknown as Record<string, unknown> }],
      products: [{ id: MATCHA.id, data: MATCHA as unknown as Record<string, unknown> }],
    });
    assert.deepEqual(patched.restaurants[0].feeGroups, [changed]);
    assert.deepEqual(patched.products.map((p) => [p.id, p.feeGroupId]).sort(), [["latte", "cup"], ["matcha", "cup"]]);
    const { client } = both([{ product: patched.products[0], qty: 3 }], patched.restaurants);
    assert.equal(client.jastip, 3 * 9000);
  });
});
