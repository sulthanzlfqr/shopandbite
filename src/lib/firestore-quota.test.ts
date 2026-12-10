import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { firestoreErrorMessage } from "./data/convert";
import { createQuotaState, createThrottle, installFailFast, isQuotaError, QUOTA_MESSAGE, quotaSafeRetryCodes } from "./firestore-quota";

const ROOT = path.resolve(__dirname, "../..");
const quota = () => Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8 });
const aborted = () => Object.assign(new Error("10 ABORTED"), { code: 10 });

function fakeDb(fail: (attempt: number) => unknown) {
  const calls: { options?: Record<string, unknown> }[] = [];
  const requests: { method: string; retryCodes?: number[] }[] = [];
  const db = {
    async runTransaction(fn: (tx: unknown) => Promise<unknown>, options?: Record<string, unknown>) {
      calls.push({ options });
      const err = fail(calls.length);
      if (err) throw err;
      return fn({});
    },
    async request(method: string, _req: unknown, _tag: string, retryCodes?: number[]) {
      requests.push({ method, retryCodes });
      if (method === "commit" && fail(0)) throw fail(0);
      return {};
    },
  };
  return { db, calls, requests };
}

describe("deteksi RESOURCE_EXHAUSTED", () => {
  it("kode 8, string kode client, dan pesan kuota dikenali", () => {
    assert.equal(isQuotaError(quota()), true);
    assert.equal(isQuotaError({ code: "resource-exhausted" }), true);
    assert.equal(isQuotaError(new Error("Quota exceeded for quota metric")), true);
    assert.equal(isQuotaError(aborted()), false);
    assert.equal(isQuotaError(null), false);
  });

  it("client menampilkan pesan kuota yang sama", () => {
    assert.equal(firestoreErrorMessage({ code: "resource-exhausted" }, "Gagal"), QUOTA_MESSAGE);
    assert.equal(QUOTA_MESSAGE, "Sistem lagi sibuk, coba lagi nanti atau hubungi admin via WhatsApp");
  });
});

describe("transaksi gagal cepat", () => {
  it("error kuota langsung dilempar setelah satu percobaan, tanpa backoff 60 detik", async () => {
    const { db, calls } = fakeDb(() => quota());
    let marked = 0;
    let slept = 0;
    installFailFast(db, { onQuota: () => marked++, sleep: async () => void slept++ });
    const started = Date.now();
    await assert.rejects(db.runTransaction(async () => "x"), (err: unknown) => isQuotaError(err));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options?.maxAttempts, 1);
    assert.equal(marked, 1);
    assert.equal(slept, 0);
    assert.ok(Date.now() - started < 1000);
  });

  it("konflik ABORTED tetap dicoba ulang dengan batas 5 kali", async () => {
    const { db, calls } = fakeDb((n) => (n < 3 ? aborted() : null));
    installFailFast(db, { sleep: async () => {} });
    assert.equal(await db.runTransaction(async () => "ok"), "ok");
    assert.equal(calls.length, 3);
    const always = fakeDb(() => aborted());
    installFailFast(always.db, { sleep: async () => {} });
    await assert.rejects(always.db.runTransaction(async () => "x"));
    assert.equal(always.calls.length, 5);
  });

  it("error dari kode aplikasi gak dicoba ulang", async () => {
    const { db, calls } = fakeDb(() => null);
    installFailFast(db, { sleep: async () => {} });
    await assert.rejects(db.runTransaction(async () => { throw new Error("stok habis"); }), /stok habis/);
    assert.equal(calls.length, 1);
  });

  it("commit dan write lain gak retry kode 8", async () => {
    assert.deepEqual(quotaSafeRetryCodes("commit"), [14]);
    assert.deepEqual(quotaSafeRetryCodes("batchWrite", [8, 10, 14]), [10, 14]);
    const { db, requests } = fakeDb(() => null);
    installFailFast(db);
    await db.request("commit", {}, "t", [10, 8, 14]);
    await db.request("beginTransaction", {}, "t");
    assert.deepEqual(requests[0].retryCodes, [10, 14]);
    assert.equal(requests[1].retryCodes?.includes(8), false);
  });

  it("dipasang sekali saja per instance", async () => {
    const { db, calls } = fakeDb(() => quota());
    installFailFast(db, { sleep: async () => {} });
    installFailFast(db, { sleep: async () => {} });
    await assert.rejects(db.runTransaction(async () => "x"));
    assert.equal(calls.length, 1);
  });
});

describe("status kuota dan throttle notifikasi", () => {
  it("status kuota cuma berlaku sebentar", () => {
    const s = createQuotaState(1000);
    assert.equal(s.recent(0), false);
    s.mark(10_000);
    assert.equal(s.recent(10_500), true);
    assert.equal(s.recent(11_001), false);
  });

  it("notifikasi Telegram paling sering sekali per jam", () => {
    const allow = createThrottle(60 * 60 * 1000);
    assert.equal(allow(1_000), true);
    assert.equal(allow(1_000 + 30 * 60 * 1000), false);
    assert.equal(allow(1_000 + 60 * 60 * 1000), true);
  });
});

describe("route API memetakan kuota ke 503", () => {
  function routes(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = path.join(dir, name);
      return statSync(p).isDirectory() ? routes(p) : name === "route.ts" ? [p] : [];
    });
  }

  it("semua route API dibungkus withQuota kecuali dua route undangan", () => {
    const skip = new Set([path.join("admin", "review-invites", "route.ts"), path.join("reviews", "invite", "route.ts")]);
    const api = path.join(ROOT, "src/app/api");
    for (const file of routes(api)) {
      const rel = path.relative(api, file);
      if (skip.has(rel)) continue;
      const src = readFileSync(file, "utf8");
      assert.match(src, /withQuota\(/, rel);
      assert.doesNotMatch(src, /^export (async )?function (GET|POST|PUT|PATCH|DELETE)\(/m, rel);
    }
  });

  it("adminDb memasang wrapper gagal cepat", () => {
    const admin = readFileSync(path.join(ROOT, "src/lib/firebase/admin.ts"), "utf8");
    assert.match(admin, /installFailFast\(db, \{ onQuota: markQuotaExhausted \}\)/);
  });
});
