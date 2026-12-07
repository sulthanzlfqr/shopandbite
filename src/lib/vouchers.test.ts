import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { voucherShare } from "./order-rules";
import { prepareRedemption, releaseOnStatusChange, type VoucherReads, type VoucherWrites } from "./voucher-redeem";
import { effectiveVoucherDiscount, evaluateVoucher, netJastip, normalizeCode, parseVoucherInput, voucherToRelease, type VoucherOrder } from "./vouchers";
import type { Order, Voucher } from "./types";

const NOW = "2026-12-06T10:00";

function voucher(patch: Partial<Voucher> = {}): Voucher {
  return {
    code: "HEMAT",
    type: "percent",
    value: 50,
    maxDiscount: null,
    minSubtotal: 0,
    startsAt: "2026-12-01T00:00",
    endsAt: "2026-12-31T23:59",
    quota: null,
    perUserLimit: 1,
    firstOrderOnly: false,
    restaurantIds: [],
    batchIds: [],
    active: true,
    usedCount: 0,
    totalDiscount: 0,
    ...patch,
  };
}

const ORDER: VoucherOrder = {
  subtotal: 100000,
  batchId: "b1",
  items: [
    { restaurantId: "r-a", jastipFee: 10000, qty: 2 },
    { restaurantId: "r-b", jastipFee: 5000, qty: 1 },
  ],
};

const CTX = { now: NOW, userUses: 0, hasPriorOrder: false };

function discountOf(r: ReturnType<typeof evaluateVoucher>) {
  assert.ok("discount" in r, "error" in r ? r.error : "");
  return r.discount;
}

function errorOf(r: ReturnType<typeof evaluateVoucher>) {
  assert.ok("error" in r);
  return r.error;
}

describe("voucher: syarat", () => {
  it("persen, nominal, dan gratis biaya jasa dihitung dari biaya jasa aja", () => {
    assert.equal(discountOf(evaluateVoucher(voucher(), ORDER, CTX)), 12500);
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "amount", value: 7000 }), ORDER, CTX)), 7000);
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "free-fee", value: 0 }), ORDER, CTX)), 25000);
  });

  it("potongan gak pernah lebih dari total fee, walau nominalnya gede", () => {
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "amount", value: 500000 }), ORDER, CTX)), 25000);
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "percent", value: 100 }), ORDER, CTX)), 25000);
  });

  it("maks potongan dipatuhi", () => {
    assert.equal(discountOf(evaluateVoucher(voucher({ maxDiscount: 8000 }), ORDER, CTX)), 8000);
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "free-fee", maxDiscount: 15000 }), ORDER, CTX)), 15000);
  });

  it("nonaktif, belum mulai, dan kedaluwarsa ditolak", () => {
    assert.match(errorOf(evaluateVoucher(voucher({ active: false }), ORDER, CTX)), /gak aktif/);
    assert.match(errorOf(evaluateVoucher(null, ORDER, CTX)), /gak ditemukan/);
    assert.match(errorOf(evaluateVoucher(voucher({ startsAt: "2026-12-07T00:00" }), ORDER, CTX)), /belum bisa/);
    assert.match(errorOf(evaluateVoucher(voucher({ endsAt: "2026-12-06T09:59" }), ORDER, CTX)), /kedaluwarsa/);
  });

  it("kuota total dan batas per user", () => {
    assert.match(errorOf(evaluateVoucher(voucher({ quota: 5, usedCount: 5 }), ORDER, CTX)), /Kuota/);
    assert.equal(discountOf(evaluateVoucher(voucher({ quota: 5, usedCount: 4 }), ORDER, CTX)), 12500);
    assert.match(errorOf(evaluateVoucher(voucher({ perUserLimit: 2 }), ORDER, { ...CTX, userUses: 2 })), /batas pemakaian/);
    assert.equal(discountOf(evaluateVoucher(voucher({ perUserLimit: 2 }), ORDER, { ...CTX, userUses: 1 })), 12500);
  });

  it("khusus pesanan pertama", () => {
    assert.match(errorOf(evaluateVoucher(voucher({ firstOrderOnly: true }), ORDER, { ...CTX, hasPriorOrder: true })), /pesanan pertama/);
    assert.equal(discountOf(evaluateVoucher(voucher({ firstOrderOnly: true }), ORDER, CTX)), 12500);
  });

  it("min subtotal produk", () => {
    assert.match(errorOf(evaluateVoucher(voucher({ minSubtotal: 150000 }), ORDER, CTX)), /Minimal belanja/);
    assert.equal(discountOf(evaluateVoucher(voucher({ minSubtotal: 100000 }), ORDER, CTX)), 12500);
  });

  it("batasan batch", () => {
    assert.match(errorOf(evaluateVoucher(voucher({ batchIds: ["b2"] }), ORDER, CTX)), /batch/);
    assert.equal(discountOf(evaluateVoucher(voucher({ batchIds: ["b1"] }), ORDER, CTX)), 12500);
  });

  it("batasan resto cuma motong fee resto itu", () => {
    assert.equal(discountOf(evaluateVoucher(voucher({ type: "free-fee", restaurantIds: ["r-b"] }), ORDER, CTX)), 5000);
    assert.match(errorOf(evaluateVoucher(voucher({ restaurantIds: ["r-z"] }), ORDER, CTX)), /resto tertentu/);
  });

  it("input admin divalidasi", () => {
    assert.equal(normalizeCode(" hemat-10 "), "HEMAT-10");
    assert.equal(normalizeCode("ab"), null);
    assert.equal(normalizeCode("hemat 10"), null);
    const base = { code: "hemat", type: "percent", value: 20, startsAt: "2026-12-01T00:00", endsAt: "2026-12-31T23:59" };
    const ok = parseVoucherInput(base);
    assert.ok(!("error" in ok));
    assert.equal(ok.code, "HEMAT");
    assert.equal(ok.perUserLimit, 1);
    assert.ok("error" in parseVoucherInput({ ...base, value: 120 }));
    assert.ok("error" in parseVoucherInput({ ...base, endsAt: "2026-11-01T00:00" }));
    assert.ok("error" in parseVoucherInput({ ...base, type: "cashback" }));
    assert.ok("error" in parseVoucherInput({ ...base, quota: 0 }));
    const free = parseVoucherInput({ ...base, type: "free-fee", value: undefined });
    assert.ok(!("error" in free) && free.value === 0);
  });
});

type Doc = { v: number; data: Record<string, unknown> };

class FakeDb {
  docs = new Map<string, Doc>();
  commits = 0;
  retries = 0;

  async runTransaction<T>(fn: (tx: { get(key: string): Promise<Record<string, unknown> | undefined>; update(key: string, f: (d: Record<string, unknown> | undefined) => Record<string, unknown>): void }) => Promise<T>) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const reads = new Map<string, number>();
      const writes: [string, (d: Record<string, unknown> | undefined) => Record<string, unknown>][] = [];
      const result = await fn({
        get: async (key) => {
          await new Promise((r) => setImmediate(r));
          const doc = this.docs.get(key);
          reads.set(key, doc?.v ?? 0);
          return doc ? { ...doc.data } : undefined;
        },
        update: (key, f) => writes.push([key, f]),
      });
      await new Promise((r) => setImmediate(r));
      if ([...reads].every(([k, v]) => (this.docs.get(k)?.v ?? 0) === v)) {
        for (const [k, f] of writes) {
          const cur = this.docs.get(k);
          this.docs.set(k, { v: (cur?.v ?? 0) + 1, data: f(cur?.data) });
        }
        this.commits++;
        return result;
      }
      this.retries++;
    }
    throw new Error("aborted");
  }
}

function placeOrder(db: FakeDb, uid: string, orderId: string) {
  return db.runTransaction(async (tx) => {
    const reads: VoucherReads = {
      voucher: async (code) => {
        const d = await tx.get(`vouchers/${code}`);
        return d ? (d as unknown as Voucher) : null;
      },
      userUses: async (code, u) => Number((await tx.get(`vouchers/${code}/users/${u}`))?.count ?? 0),
      hasPriorOrder: async () => false,
    };
    const prepared = await prepareRedemption(reads, "hemat", uid, ORDER, NOW);
    if ("error" in prepared) return prepared;
    tx.update(`orders/${orderId}`, () => ({ voucher: prepared.snapshot }));
    tx.update(`vouchers/${prepared.code}`, (d) => ({ ...d, usedCount: Number(d?.usedCount ?? 0) + 1, totalDiscount: Number(d?.totalDiscount ?? 0) + prepared.discount }));
    tx.update(`vouchers/${prepared.code}/users/${uid}`, (d) => ({ count: Number(d?.count ?? 0) + 1 }));
    return prepared;
  });
}

describe("voucher: kuota terakhir dipakai bareng", () => {
  it("dua pesanan barengan rebutan 1 kuota terakhir, cuma satu yang dapet", async () => {
    const db = new FakeDb();
    db.docs.set("vouchers/HEMAT", { v: 1, data: voucher({ quota: 3, usedCount: 2 }) as unknown as Record<string, unknown> });
    const results = await Promise.all([placeOrder(db, "u1", "o1"), placeOrder(db, "u2", "o2")]);
    const ok = results.filter((r) => "discount" in r);
    const failed = results.filter((r) => "error" in r);
    assert.equal(ok.length, 1);
    assert.equal(failed.length, 1);
    assert.match((failed[0] as { error: string }).error, /Kuota/);
    assert.equal(db.docs.get("vouchers/HEMAT")?.data.usedCount, 3);
    assert.ok(db.retries >= 1);
  });

  it("satu user gak bisa lewatin batas per user walau kirim barengan", async () => {
    const db = new FakeDb();
    db.docs.set("vouchers/HEMAT", { v: 1, data: voucher({ quota: null, perUserLimit: 1 }) as unknown as Record<string, unknown> });
    const results = await Promise.all([placeOrder(db, "u1", "o1"), placeOrder(db, "u1", "o2"), placeOrder(db, "u1", "o3")]);
    assert.equal(results.filter((r) => "discount" in r).length, 1);
    assert.equal(db.docs.get("vouchers/HEMAT")?.data.usedCount, 1);
  });
});

function recorder() {
  const calls: { kind: "redeem" | "release"; code: string; uid: string; orderId: string; discount: number }[] = [];
  const writes: VoucherWrites = {
    redeem: (code, uid, orderId, discount) => calls.push({ kind: "redeem", code, uid, orderId, discount }),
    release: (code, uid, orderId, discount) => calls.push({ kind: "release", code, uid, orderId, discount }),
  };
  return { calls, writes };
}

const withVoucher = (patch: Partial<Order> = {}) =>
  ({ customerId: "u1", status: "pending-confirmation", voucher: { code: "HEMAT", type: "percent", value: 50, maxDiscount: null, discount: 12500 }, ...patch }) as Pick<Order, "voucher" | "customerId" | "status">;

describe("voucher: kuota balik kalau batal", () => {
  it("pesanan dibatalkan ngembaliin kuota sekali aja", () => {
    const { calls, writes } = recorder();
    const patch = releaseOnStatusChange(withVoucher(), "o1", "cancelled", writes);
    assert.deepEqual(patch, { "voucher.released": true });
    assert.deepEqual(calls, [{ kind: "release", code: "HEMAT", uid: "u1", orderId: "o1", discount: 12500 }]);
    const again = releaseOnStatusChange(withVoucher({ status: "cancelled", voucher: { ...withVoucher().voucher!, released: true } }), "o1", "cancelled", writes);
    assert.deepEqual(again, {});
    assert.equal(calls.length, 1);
    assert.equal(voucherToRelease({ voucher: { ...withVoucher().voucher!, released: true } }), null);
  });

  it("status lain gak nyentuh kuota", () => {
    const { calls, writes } = recorder();
    assert.deepEqual(releaseOnStatusChange(withVoucher(), "o1", "processing", writes), {});
    assert.deepEqual(releaseOnStatusChange(withVoucher({ voucher: null }), "o1", "cancelled", writes), {});
    assert.equal(calls.length, 0);
  });

  it("pembatalan dibuka lagi bikin kuota kepakai lagi", () => {
    const { calls, writes } = recorder();
    const order = withVoucher({ status: "cancelled", voucher: { ...withVoucher().voucher!, released: true } });
    assert.deepEqual(releaseOnStatusChange(order, "o1", "processing", writes), { "voucher.released": false });
    assert.equal(calls[0].kind, "redeem");
  });

  it("kuota yang dibalikin bisa dipakai user lain", async () => {
    const db = new FakeDb();
    db.docs.set("vouchers/HEMAT", { v: 1, data: voucher({ quota: 1, usedCount: 1 }) as unknown as Record<string, unknown> });
    assert.ok("error" in (await placeOrder(db, "u2", "o2")));
    const { writes } = recorder();
    const release: VoucherWrites = {
      ...writes,
      release: () => {
        const cur = db.docs.get("vouchers/HEMAT")!;
        db.docs.set("vouchers/HEMAT", { v: cur.v + 1, data: { ...cur.data, usedCount: Number(cur.data.usedCount) - 1 } });
      },
    };
    releaseOnStatusChange(withVoucher(), "o1", "cancelled", release);
    assert.ok("discount" in (await placeOrder(db, "u2", "o2")));
  });
});

describe("voucher: finance dan refund", () => {
  it("fee bersih dikurangi potongan voucher", () => {
    assert.equal(netJastip({ voucherDiscount: 12500, jastipTotal: 25000 }, 25000), 12500);
    assert.equal(netJastip({ voucherDiscount: 0, jastipTotal: 25000 }, 25000), 25000);
  });

  it("refund item ngurangin bagian potongan voucher biar gak kelebihan bayar", () => {
    const order = { voucherDiscount: 25000, jastipTotal: 25000 };
    assert.equal(voucherShare(order, { jastipFee: 10000, qty: 2 }), 20000);
    assert.equal(voucherShare({ voucherDiscount: 0, jastipTotal: 25000 }, { jastipFee: 10000, qty: 2 }), 0);
    assert.equal(effectiveVoucherDiscount(order, 5000), 5000);
    assert.equal(netJastip(order, 5000), 0);
  });
});
