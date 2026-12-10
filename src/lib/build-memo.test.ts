import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { BUILD_PHASE, buildMemo } from "./build-memo";

describe("build cuma baca Firestore sekali", () => {
  const prev = { phase: process.env.NEXT_PHASE, dist: process.env.NEXT_DIST_DIR };
  let dir = "";
  before(() => {
    dir = mkdtempSync(path.join(tmpdir(), "snb-memo-"));
    process.env.NEXT_DIST_DIR = path.relative(process.cwd(), dir);
  });
  after(() => {
    process.env.NEXT_PHASE = prev.phase;
    process.env.NEXT_DIST_DIR = prev.dist;
    rmSync(dir, { recursive: true, force: true });
  });

  it("di luar build langsung memanggil loader", async () => {
    delete process.env.NEXT_PHASE;
    let calls = 0;
    await buildMemo("k-runtime", async () => ++calls);
    await buildMemo("k-runtime", async () => ++calls);
    assert.equal(calls, 2);
  });

  it("saat build, pemanggilan paralel dan berikutnya memakai hasil yang sama", async () => {
    process.env.NEXT_PHASE = BUILD_PHASE;
    let calls = 0;
    const load = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 50));
      return { restaurants: 3 };
    };
    const results = await Promise.all([buildMemo("k-build", load), buildMemo("k-build", load), buildMemo("k-build", load)]);
    assert.equal(calls, 1);
    assert.deepEqual(results, [{ restaurants: 3 }, { restaurants: 3 }, { restaurants: 3 }]);
    assert.deepEqual(await buildMemo("k-build", load), { restaurants: 3 });
    assert.equal(calls, 1);
  });

  it("kalau Firestore error saat build, error dibagi tanpa mencoba ulang ke Firestore", async () => {
    process.env.NEXT_PHASE = BUILD_PHASE;
    let calls = 0;
    const load = async () => {
      calls++;
      throw Object.assign(new Error("8 RESOURCE_EXHAUSTED"), { code: 8 });
    };
    await assert.rejects(buildMemo("k-fail", load), /RESOURCE_EXHAUSTED/);
    await assert.rejects(buildMemo("k-fail", load), /RESOURCE_EXHAUSTED/);
    assert.equal(calls, 1);
  });
});
