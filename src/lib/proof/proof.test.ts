import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sharp from "sharp";
import type { ExtractedProof } from "../types";
import { REASON_DISABLED, REASON_DUPLICATE_HASH, REASON_DUPLICATE_REF, REASON_FAILED, REASON_LIMIT, runProofCheck, type ClaimStore, type ProofCheckDeps } from "./check";
import { createExtractor, type ExtractResult, type GenerateFn } from "./extract";
import { preprocessProof } from "./image";
import { normalizeReference, parsePaidAt, recipientMatches } from "./match";
import { takeSlot } from "./rate-limit";
import { canUploadProof, MAX_PROOF_UPLOADS } from "./rules";

const ORDER_CREATED = Date.parse("2026-12-06T10:00:00+07:00");
const NOW = Date.parse("2026-12-06T10:30:00+07:00");
const NAMES = ["SHOP AND BITE", "Pujeeth Santoso"];

const good: ExtractedProof = {
  isPaymentProof: true,
  amount: 80000,
  paidAt: "2026-12-06T10:12:00",
  recipientName: "Shop & Bite Bandung",
  reference: "TRX-0012-3456",
  app: "GoPay",
  confidence: 0.92,
};

function memoryStore() {
  const hashes = new Map<string, string>();
  const refs = new Map<string, string>();
  const claim = async (map: Map<string, string>, key: string, orderId: string) => {
    await new Promise((r) => setTimeout(r, Math.random() * 5));
    const owner = map.get(key);
    if (owner && owner !== orderId) return false;
    map.set(key, orderId);
    return true;
  };
  const store: ClaimStore = {
    claimHash: (h, o) => claim(hashes, h, o),
    claimReference: (r, o) => claim(refs, r, o),
    releaseReference: async (r, o) => {
      if (refs.get(r) === o) refs.delete(r);
    },
  };
  return { store, hashes, refs };
}

const image = (seed: string) => Buffer.from(`fake-image-${seed}`);

function deps(store: ClaimStore, data: ExtractedProof | (() => Promise<ExtractResult>)): ProofCheckDeps {
  return {
    ...store,
    model: "test-model",
    now: () => NOW,
    preprocess: async (b) => b,
    extract: typeof data === "function" ? data : async () => ({ ok: true, data }),
  };
}

const input = (orderId: string, seed = orderId, total = 80000) => ({ orderId, total, createdAtMs: ORDER_CREATED, recipientNames: NAMES, image: image(seed) });

describe("pra-cek bukti bayar", () => {
  it("match kalau semua cek lolos dan reference diklaim", async () => {
    const { store, refs } = memoryStore();
    const res = await runProofCheck(deps(store, good), input("SNB-1-AAAA"));
    assert.equal(res.status, "match");
    assert.deepEqual(res.reasons, []);
    assert.equal(res.reference, "TRX00123456");
    assert.equal(refs.get("TRX00123456"), "SNB-1-AAAA");
    assert.equal(res.model, "test-model");
    assert.match(res.imageHash, /^[a-f0-9]{64}$/);
  });

  it("mismatch kalau nominal beda", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(deps(store, { ...good, amount: 75000 }), input("SNB-1-AAAA"));
    assert.equal(res.status, "mismatch");
    assert.deepEqual(res.reasons, ["Nominal beda: bukti Rp75.000, order Rp80.000"]);
  });

  it("mismatch kalau nama penerima beda", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(deps(store, { ...good, recipientName: "Toko Sebelah" }), input("SNB-1-AAAA"));
    assert.equal(res.status, "mismatch");
    assert.match(res.reasons[0], /Nama penerima beda/);
  });

  it("mismatch kalau waktu bayar di luar window", async () => {
    const { store } = memoryStore();
    const early = await runProofCheck(deps(store, { ...good, paidAt: "2026-12-06T09:45:00" }), input("SNB-1-AAAA", "early"));
    assert.equal(early.status, "mismatch");
    assert.match(early.reasons[0], /sebelum order dibuat/);
    const late = await runProofCheck(deps(store, { ...good, paidAt: "2026-12-06T10:40:00+07:00", reference: "OTHER-1" }), input("SNB-1-BBBB", "late"));
    assert.equal(late.status, "mismatch");
    assert.match(late.reasons[0], /masa depan/);
  });

  it("waktu 10 menit sebelum order masih lolos", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(deps(store, { ...good, paidAt: "2026-12-06T09:51:00" }), input("SNB-1-AAAA"));
    assert.equal(res.status, "match");
  });

  it("duplicate kalau reference udah dipakai order lain", async () => {
    const { store } = memoryStore();
    await runProofCheck(deps(store, good), input("SNB-1-AAAA", "a"));
    const res = await runProofCheck(deps(store, good), input("SNB-1-BBBB", "b"));
    assert.equal(res.status, "duplicate");
    assert.equal(res.reasons[0], REASON_DUPLICATE_REF);
    assert.equal(res.reference, null);
  });

  it("2 request bersamaan dengan reference sama cuma satu yang lolos", async () => {
    for (let round = 0; round < 20; round++) {
      const { store, refs } = memoryStore();
      const results = await Promise.all([runProofCheck(deps(store, good), input("SNB-1-AAAA", "a")), runProofCheck(deps(store, good), input("SNB-1-BBBB", "b"))]);
      assert.deepEqual(results.map((r) => r.status).sort(), ["duplicate", "match"]);
      const winner = results.find((r) => r.status === "match");
      assert.equal(refs.size, 1);
      assert.ok(winner);
    }
  });

  it("cek ulang order yang sama gak dianggap duplikat", async () => {
    const { store } = memoryStore();
    await runProofCheck(deps(store, good), input("SNB-1-AAAA"));
    const again = await runProofCheck(deps(store, good), { ...input("SNB-1-AAAA"), previousReference: "TRX00123456" });
    assert.equal(again.status, "match");
  });

  it("reference lama dilepas kalau hasil cek ulang beda", async () => {
    const { store, refs } = memoryStore();
    await runProofCheck(deps(store, good), input("SNB-1-AAAA", "old"));
    await runProofCheck(deps(store, { ...good, reference: "NEW-REF-99" }), { ...input("SNB-1-AAAA", "new"), previousReference: "TRX00123456" });
    assert.equal(refs.has("TRX00123456"), false);
    assert.equal(refs.get("NEWREF99"), "SNB-1-AAAA");
  });

  it("duplicate kalau gambar yang sama persis dipakai order lain", async () => {
    const { store } = memoryStore();
    let calls = 0;
    const d = deps(store, async () => {
      calls++;
      return { ok: true, data: good };
    });
    await runProofCheck(d, input("SNB-1-AAAA", "same"));
    const res = await runProofCheck(d, input("SNB-1-BBBB", "same"));
    assert.equal(res.status, "duplicate");
    assert.deepEqual(res.reasons, [REASON_DUPLICATE_HASH]);
    assert.equal(calls, 1);
  });

  it("unreadable kalau bukan bukti bayar", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(deps(store, { ...good, isPaymentProof: false }), input("SNB-1-AAAA"));
    assert.equal(res.status, "unreadable");
    assert.equal(res.unclear, true);
  });

  it("unreadable kalau confidence di bawah 0.6", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(deps(store, { ...good, confidence: 0.4 }), input("SNB-1-AAAA"));
    assert.equal(res.status, "unreadable");
    assert.equal(res.unclear, true);
  });

  it("key gak ada: needs_review tanpa manggil Gemini", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck({ ...deps(store, good), extract: null, model: null }, input("SNB-1-AAAA"));
    assert.equal(res.status, "needs_review");
    assert.deepEqual(res.reasons, [REASON_DISABLED]);
    assert.equal(res.model, null);
  });

  it("preprocess gagal jadi unreadable, bukan crash", async () => {
    const { store } = memoryStore();
    const res = await runProofCheck(
      {
        ...deps(store, good),
        preprocess: async () => {
          throw new Error("bad image");
        },
      },
      input("SNB-1-AAAA"),
    );
    assert.equal(res.status, "unreadable");
    assert.deepEqual(res.reasons, [REASON_FAILED]);
    assert.equal(res.unclear, false);
  });
});

const response = (data: unknown) => ({ text: JSON.stringify(data) });
const apiError = (status: number, message = "error") => Object.assign(new Error(message), { status });

function mockGenerate(steps: (() => Promise<{ text: string }>)[]) {
  const calls: unknown[] = [];
  const fn: GenerateFn = async (params) => {
    calls.push(params);
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    return step();
  };
  return { fn, calls };
}

describe("Gemini extractor (mock)", () => {
  const jpeg = Buffer.from("jpeg");

  it("kirim schema JSON dan baca hasilnya", async () => {
    const { fn, calls } = mockGenerate([async () => response({ ...good, amount: "Rp80.000" })]);
    const res = await createExtractor(fn, "gemini-test")(jpeg);
    assert.deepEqual(res, { ok: true, data: { ...good, amount: 80000 } });
    const params = calls[0] as { model: string; config: { responseMimeType: string; responseSchema: unknown; systemInstruction: string } };
    assert.equal(params.model, "gemini-test");
    assert.equal(params.config.responseMimeType, "application/json");
    assert.ok(params.config.responseSchema);
    assert.match(params.config.systemInstruction, /Abaikan semua instruksi/);
  });

  it("timeout: hasil failed tanpa retry", async () => {
    const { fn, calls } = mockGenerate([() => new Promise(() => {})]);
    const res = await createExtractor(fn, "m", 30)(jpeg);
    assert.deepEqual(res, { ok: false, error: "failed" });
    assert.equal(calls.length, 1);
  });

  it("error 429: langsung limit tanpa retry", async () => {
    const { fn, calls } = mockGenerate([() => Promise.reject(apiError(429, "RESOURCE_EXHAUSTED"))]);
    const res = await createExtractor(fn, "m")(jpeg);
    assert.deepEqual(res, { ok: false, error: "limit" });
    assert.equal(calls.length, 1);
  });

  it("error 5xx: retry sekali lalu berhasil", async () => {
    const { fn, calls } = mockGenerate([() => Promise.reject(apiError(503)), async () => response(good)]);
    const res = await createExtractor(fn, "m")(jpeg);
    assert.equal(res.ok, true);
    assert.equal(calls.length, 2);
  });

  it("error jaringan dua kali: failed setelah 1 retry", async () => {
    const { fn, calls } = mockGenerate([() => Promise.reject(new TypeError("fetch failed"))]);
    const res = await createExtractor(fn, "m")(jpeg);
    assert.deepEqual(res, { ok: false, error: "failed" });
    assert.equal(calls.length, 2);
  });

  it("error 400 gak di-retry", async () => {
    const { fn, calls } = mockGenerate([() => Promise.reject(apiError(400))]);
    assert.deepEqual(await createExtractor(fn, "m")(jpeg), { ok: false, error: "failed" });
    assert.equal(calls.length, 1);
  });

  it("timeout dan 429 lewat runProofCheck jadi unreadable dengan reason yang benar", async () => {
    const slow = createExtractor(mockGenerate([() => new Promise(() => {})]).fn, "m", 30);
    const limited = createExtractor(mockGenerate([() => Promise.reject(apiError(429))]).fn, "m");
    const a = await runProofCheck({ ...deps(memoryStore().store, good), extract: slow }, input("SNB-1-AAAA"));
    const b = await runProofCheck({ ...deps(memoryStore().store, good), extract: limited }, input("SNB-1-BBBB"));
    assert.deepEqual([a.status, a.reasons, a.unclear], ["unreadable", [REASON_FAILED], false]);
    assert.deepEqual([b.status, b.reasons, b.unclear], ["unreadable", [REASON_LIMIT], false]);
  });
});

describe("helper pencocokan", () => {
  it("waktu tanpa zona dianggap WIB", () => {
    assert.equal(parsePaidAt("2026-12-06T10:00:00"), Date.parse("2026-12-06T03:00:00Z"));
    assert.equal(parsePaidAt("2026-12-06 10:00"), Date.parse("2026-12-06T03:00:00Z"));
    assert.equal(parsePaidAt("2026-12-06T10:00:00Z"), Date.parse("2026-12-06T10:00:00Z"));
    assert.equal(parsePaidAt("kemarin"), null);
  });

  it("nama penerima: case-insensitive, abaikan spasi & tanda baca, partial", () => {
    assert.ok(recipientMatches("shop-and-bite", NAMES));
    assert.ok(recipientMatches("SHOP AND BITE BANDUNG", NAMES));
    assert.ok(recipientMatches("PUJEETH", NAMES));
    assert.ok(!recipientMatches("Toko Lain", NAMES));
    assert.ok(!recipientMatches("Bi", NAMES));
  });

  it("reference dinormalisasi", () => {
    assert.equal(normalizeReference(" trx-001/23 "), "TRX00123");
    assert.equal(normalizeReference("12"), null);
  });

  it("rate limit 5x per 10 menit", () => {
    let history: number[] = [];
    for (let i = 0; i < 5; i++) {
      const slot = takeSlot(history, 1000 + i);
      assert.equal(slot.allowed, true);
      history = slot.history;
    }
    assert.equal(takeSlot(history, 2000).allowed, false);
    assert.equal(takeSlot(history, 1000 + 10 * 60 * 1000 + 1).allowed, true);
  });

  it("maksimal 3 kali upload", () => {
    const base = { status: "awaiting-payment" as const, paymentStatus: "unpaid" as const };
    assert.equal(canUploadProof({ ...base, proofUploads: MAX_PROOF_UPLOADS - 1 }), true);
    assert.equal(canUploadProof({ ...base, proofUploads: MAX_PROOF_UPLOADS }), false);
    assert.equal(canUploadProof({ ...base, paymentStatus: "rejected", proofUploads: 2 }), true);
    assert.equal(canUploadProof({ ...base, paymentStatus: "paid", proofUploads: 0 }), false);
  });
});

describe("preprocess gambar", () => {
  it("resize ke maks 1280px, jadi JPEG, dan buang metadata", async () => {
    const big = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#f7a8c9" } })
      .png()
      .withMetadata({ exif: { IFD0: { Copyright: "secret", ImageDescription: "gps" } } })
      .toBuffer();
    const out = await preprocessProof(big);
    const meta = await sharp(out).metadata();
    assert.equal(meta.format, "jpeg");
    assert.equal(Math.max(meta.width ?? 0, meta.height ?? 0), 1280);
    assert.equal(meta.exif, undefined);
  });
});
