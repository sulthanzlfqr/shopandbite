import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientIp, createPublicLimiter, FALLBACK_WARNING, memoryLimiter, UPSTASH_ERROR_WARNING, type Limiter, type LimiterSpec } from "./public";
import { activeUnpaidCount, MAX_ACTIVE_UNPAID, MAX_PROOF_PRESIGNS, ORDER_RATE, presignAllowed, VOTE_RATE } from "./rules";
import { takeRateSlot, type SlotDb, type SlotRef } from "./slot";

function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const db: SlotDb = {
    collection: (name) => ({ doc: (id) => ({ path: `${name}/${id}` }) }),
    runTransaction: (fn) => fn({
      get: async (ref: SlotRef) => ({ data: () => store.get((ref as { path: string }).path) }),
      set: (ref: SlotRef, data) => store.set((ref as { path: string }).path, data),
    }),
  };
  return { db, store };
}

async function drain(db: SlotDb, key: string, rate: { limit: number; windowMs: number }, start: number, count: number) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(await takeRateSlot(db, key, rate.limit, rate.windowMs, start + i));
  return out;
}

describe("rate limit bikin pesanan", () => {
  it("5 kali per 10 menit per akun, yang ke-6 ditolak", async () => {
    const { db } = fakeDb();
    const t0 = Date.parse("2026-12-06T10:00:00+07:00");
    const slots = await drain(db, "order_u1", ORDER_RATE, t0, 6);
    assert.deepEqual(slots.map((s) => s.allowed), [true, true, true, true, true, false]);
    assert.ok(slots[5].retryAfterMs > 0 && slots[5].retryAfterMs <= ORDER_RATE.windowMs);
  });

  it("akun lain gak ikut kena limit", async () => {
    const { db } = fakeDb();
    const t0 = 1_000_000;
    await drain(db, "order_u1", ORDER_RATE, t0, 5);
    assert.equal((await takeRateSlot(db, "order_u2", ORDER_RATE.limit, ORDER_RATE.windowMs, t0 + 10)).allowed, true);
  });

  it("boleh lagi setelah 10 menit lewat", async () => {
    const { db } = fakeDb();
    const t0 = 1_000_000;
    await drain(db, "order_u1", ORDER_RATE, t0, 5);
    assert.equal((await takeRateSlot(db, "order_u1", ORDER_RATE.limit, ORDER_RATE.windowMs, t0 + ORDER_RATE.windowMs + 5)).allowed, true);
  });

  it("maksimal 3 pesanan aktif belum dibayar", () => {
    const orders = [
      { status: "pending-confirmation", paymentStatus: "unpaid" },
      { status: "awaiting-payment", paymentStatus: "unpaid" },
      { status: "cancelled", paymentStatus: "unpaid" },
      { status: "processing", paymentStatus: "paid" },
      { status: "awaiting-payment", paymentStatus: "proof-submitted" },
    ];
    assert.equal(activeUnpaidCount(orders), 2);
    assert.ok(activeUnpaidCount(orders) < MAX_ACTIVE_UNPAID);
    assert.equal(activeUnpaidCount([...orders, { status: "awaiting-payment", paymentStatus: "unpaid" }]), MAX_ACTIVE_UNPAID);
  });
});

describe("rate limit vote", () => {
  it("30 vote per jam, yang ke-31 ditolak", async () => {
    const { db } = fakeDb();
    const slots = await drain(db, "vote_u1", VOTE_RATE, 5_000_000, 31);
    assert.equal(slots.filter((s) => s.allowed).length, 30);
    assert.equal(slots[30].allowed, false);
  });

  it("slot yang ditolak gak nulis ulang history", async () => {
    const { db, store } = fakeDb();
    await drain(db, "vote_u1", VOTE_RATE, 5_000_000, 31);
    assert.equal((store.get("rateLimits/vote_u1")?.history as number[]).length, 30);
  });
});

describe("batas presign bukti bayar", () => {
  it("maksimal 6 link per pesanan", () => {
    assert.equal(presignAllowed({}), true);
    assert.equal(presignAllowed({ proofPresigns: MAX_PROOF_PRESIGNS - 1 }), true);
    assert.equal(presignAllowed({ proofPresigns: MAX_PROOF_PRESIGNS }), false);
    assert.equal(presignAllowed({ proofPresigns: "x" }), true);
  });
});

describe("limiter endpoint publik", () => {
  const spec: LimiterSpec = { name: "track", limit: 2, windowSec: 60 };

  it("pakai Upstash kalau env diisi", async () => {
    const calls: string[] = [];
    let made: { url: string; token: string } | null = null;
    const remote: Limiter = { limit: async (key) => { calls.push(key); return { success: calls.length <= 2, reset: 0 }; } };
    const warnings: string[] = [];
    const limiter = createPublicLimiter(spec, {
      env: { UPSTASH_REDIS_REST_URL: "https://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "tok" },
      upstash: (_s, url, token) => { made = { url, token }; return remote; },
      warn: (m) => warnings.push(m),
    });
    const results = [await limiter.limit("1.2.3.4:SNB-1-ABCD"), await limiter.limit("1.2.3.4:SNB-1-ABCD"), await limiter.limit("1.2.3.4:SNB-1-ABCD")];
    assert.deepEqual(results.map((r) => r.success), [true, true, false]);
    assert.deepEqual(made, { url: "https://example.upstash.io", token: "tok" });
    assert.equal(calls.length, 3);
    assert.deepEqual(warnings, []);
  });

  it("fallback ke memori kalau env kosong dan warning cuma sekali", async () => {
    let now = 0;
    const warnings: string[] = [];
    let upstashMade = false;
    const limiter = createPublicLimiter(spec, { env: {}, upstash: () => { upstashMade = true; throw new Error("no"); }, warn: (m) => warnings.push(m), clock: () => now });
    const first = [await limiter.limit("ip"), await limiter.limit("ip"), await limiter.limit("ip")];
    assert.deepEqual(first.map((r) => r.success), [true, true, false]);
    assert.equal((await limiter.limit("ip-lain")).success, true);
    now = 61_000;
    assert.equal((await limiter.limit("ip")).success, true);
    assert.equal(upstashMade, false);
    assert.deepEqual(warnings, [FALLBACK_WARNING]);
  });

  it("Upstash error, pindah ke memori", async () => {
    const warnings: string[] = [];
    const limiter = createPublicLimiter(spec, {
      env: { UPSTASH_REDIS_REST_URL: "https://x", UPSTASH_REDIS_REST_TOKEN: "t" },
      upstash: () => ({ limit: async () => { throw new Error("down"); } }),
      warn: (m) => warnings.push(m),
      clock: () => 0,
    });
    const r = [await limiter.limit("ip"), await limiter.limit("ip"), await limiter.limit("ip")];
    assert.deepEqual(r.map((x) => x.success), [true, true, false]);
    assert.deepEqual(warnings, [UPSTASH_ERROR_WARNING]);
  });

  it("memoryLimiter kasih waktu reset", async () => {
    const limiter = memoryLimiter({ name: "x", limit: 1, windowSec: 10 }, () => 1000);
    assert.equal((await limiter.limit("a")).success, true);
    const blocked = await limiter.limit("a");
    assert.equal(blocked.success, false);
    assert.equal(blocked.reset, 11_000);
  });

  it("IP diambil dari x-forwarded-for pertama", () => {
    assert.equal(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" })), "9.9.9.9");
    assert.equal(clientIp(new Headers({ "x-real-ip": "8.8.8.8" })), "8.8.8.8");
    assert.equal(clientIp(new Headers()), "unknown");
  });
});
