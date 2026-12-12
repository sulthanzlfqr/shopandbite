import assert from "node:assert/strict";
import { closeSync, existsSync, mkdtempSync, openSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import { BUILD_PHASE, buildMemo } from "./build-memo";
import { loadSnapshot, resetSnapshotState } from "./catalog-snapshot-store";
import { DeadlineError, isDeadlineError, withDeadline } from "./deadline";
import { fallbackLine, readOrFallback } from "./snapshot-fallback";

const never = <T>() => new Promise<T>(() => {});

function hangingDb(): Firestore {
  return { collection: () => ({ doc: () => ({ get: () => never() }) }) } as unknown as Firestore;
}

function failingDb(message: string): Firestore {
  return { collection: () => ({ doc: () => ({ get: () => Promise.reject(new Error(message)) }) }) } as unknown as Firestore;
}

describe("batas waktu", () => {
  it("promise yang gak pernah selesai ditolak dengan DeadlineError", async () => {
    const start = Date.now();
    await assert.rejects(withDeadline(never(), 50, "uji"), (err) => isDeadlineError(err) && (err as DeadlineError).ms === 50);
    assert.ok(Date.now() - start < 1000);
  });

  it("hasil dan error asli diteruskan, throw sinkron jadi penolakan", async () => {
    assert.equal(await withDeadline(Promise.resolve(7), 50, "uji"), 7);
    await assert.rejects(withDeadline(Promise.reject(new Error("rusak")), 50, "uji"), /rusak/);
    await assert.rejects(
      withDeadline(() => {
        throw new Error("init gagal");
      }, 50, "uji"),
      /init gagal/,
    );
  });
});

describe("data cadangan saat prerender", () => {
  const FALLBACK = { reviews: [] as string[] };

  it("timeout memakai data cadangan dan mencatat satu baris log", async () => {
    const logs: string[] = [];
    const errors: unknown[] = [];
    const res = await readOrFallback("reviews", never, { fallback: FALLBACK, allowFallback: true, timeoutMs: 50, log: (l) => logs.push(l), onError: (e) => errors.push(e) });
    assert.deepEqual(res, { value: FALLBACK, fallback: "timeout" });
    assert.deepEqual(logs, ["[prerender-fallback] reason=timeout key=reviews"]);
    assert.equal(errors.length, 1);
  });

  it("error memakai data cadangan dengan reason=error", async () => {
    const logs: string[] = [];
    const res = await readOrFallback("public", () => Promise.reject(new Error("RESOURCE_EXHAUSTED")), { fallback: FALLBACK, allowFallback: true, timeoutMs: 50, log: (l) => logs.push(l) });
    assert.equal(res.fallback, "error");
    assert.deepEqual(logs, [fallbackLine("error", "public")]);
  });

  it("jalur normal gak mencatat apa pun dan memanggil loader sekali", async () => {
    const logs: string[] = [];
    let calls = 0;
    const res = await readOrFallback("public", async () => ({ reviews: [String(++calls)] }), { fallback: FALLBACK, allowFallback: true, log: (l) => logs.push(l) });
    assert.deepEqual(res, { value: { reviews: ["1"] }, fallback: null });
    assert.equal(calls, 1);
    assert.deepEqual(logs, []);
  });

  it("di luar build error diteruskan tapi tetap berbatas waktu", async () => {
    const start = Date.now();
    await assert.rejects(readOrFallback("public", never, { fallback: FALLBACK, allowFallback: false, timeoutMs: 50, log: () => {} }), isDeadlineError);
    assert.ok(Date.now() - start < 1000);
  });
});

describe("lock build-memo gak bisa ditunggu tanpa batas", () => {
  const prev = process.env.NEXT_PHASE;
  let dir = "";
  before(() => {
    process.env.NEXT_PHASE = BUILD_PHASE;
  });
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "snb-lock-"));
  });
  after(() => {
    process.env.NEXT_PHASE = prev;
  });

  function leftoverLock(key: string, ageMs: number) {
    const lock = path.join(dir, `${key}-${process.ppid}.json.lock`);
    closeSync(openSync(lock, "w"));
    const t = (Date.now() - ageMs) / 1000;
    utimesSync(lock, t, t);
    return lock;
  }

  it("lock sisa build sebelumnya (dari build cache) diambil alih tanpa menunggu", async () => {
    const lock = leftoverLock("snapshot-reviews", 2 * 60 * 60 * 1000);
    let calls = 0;
    const start = Date.now();
    const value = await buildMemo("snapshot-reviews", async () => ++calls, { dir });
    assert.equal(value, 1);
    assert.equal(calls, 1);
    assert.ok(Date.now() - start < 1000, "gak menunggu WAIT_MS");
    assert.equal(existsSync(lock), false, "lock dibersihkan setelah hasil ditulis");
    rmSync(dir, { recursive: true, force: true });
  });

  it("lock yang masih baru tapi pemiliknya gak pernah menulis hasil cuma ditunggu sebentar", async () => {
    leftoverLock("snapshot-public", 0);
    const start = Date.now();
    const value = await buildMemo("snapshot-public", async () => "baca sendiri", { dir, waitMs: 200 });
    assert.equal(value, "baca sendiri");
    assert.ok(Date.now() - start < 1500);
    rmSync(dir, { recursive: true, force: true });
  });

  it("loader yang menggantung dihentikan, errornya dibagi ke pemanggil berikutnya tanpa baca ulang", async () => {
    let calls = 0;
    const load = () => {
      calls++;
      return never<number>();
    };
    await assert.rejects(buildMemo("snapshot-requests", load, { dir, loadMs: 50 }), isDeadlineError);
    await assert.rejects(buildMemo("snapshot-requests", load, { dir, loadMs: 50 }), /melewati batas/);
    assert.equal(calls, 1);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("snapshot yang menggantung gak menahan request berikutnya", () => {
  beforeEach(() => resetSnapshotState());

  it("loadSnapshot berhenti di batas waktu lalu request berikutnya membaca ulang", async () => {
    const start = Date.now();
    await assert.rejects(loadSnapshot(hangingDb(), "reviews", { timeoutMs: 50 }), isDeadlineError);
    assert.ok(Date.now() - start < 1000);
    await assert.rejects(loadSnapshot(failingDb("UNAVAILABLE pulih"), "reviews", { timeoutMs: 50 }), /UNAVAILABLE pulih/);
  });
});
