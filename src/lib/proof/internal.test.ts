import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProofCheck } from "../types";
import { checkWrites, previousReference, reviewWrites, uploadPatch, type FieldOps } from "./internal";
import { proofNeedsReupload, proofStageOpen } from "./rules";
import { legacyProofState, planProofCheckMigration, proofCheckPath, stateAfterCheck, stateForPayment } from "./state";

const fv: FieldOps = { now: () => "NOW", increment: (n) => `INC(${n})`, remove: () => "DELETE" };

const check: Omit<ProofCheck, "checkedAt"> = {
  status: "match",
  extracted: null,
  reasons: [],
  model: "gemini",
  imageHash: "hash1",
  reference: "REF123",
  unclear: false,
};

describe("proofCheck di orders/{id}/internal/proofCheck", () => {
  it("path dokumen internal", () => {
    assert.equal(proofCheckPath("SNB-1-ABCD"), "orders/SNB-1-ABCD/internal/proofCheck");
  });

  it("upload bukti: proofState submitted, proofCheck lama di order dihapus, hitungan naik", () => {
    const patch = uploadPatch({ key: "proofs/SNB-1-ABCD/1.jpg", contentType: "image/jpeg", uploadedBy: "customer", countUpload: true }, fv);
    assert.equal(patch.proofState, "submitted");
    assert.equal(patch.proofCheck, "DELETE");
    assert.equal(patch.proofUploads, "INC(1)");
    assert.equal(patch.paymentStatus, "proof-submitted");
    assert.deepEqual(patch.proof, { key: "proofs/SNB-1-ABCD/1.jpg", uploadedAt: "NOW", contentType: "image/jpeg", uploadedBy: "customer" });
  });

  it("referensi lama diambil dari dokumen internal, fallback ke field lama", () => {
    assert.equal(previousReference({ proofCheck: { reference: "OLD" } }, { reference: "NEW" }), "NEW");
    assert.equal(previousReference({ proofCheck: { reference: "OLD" } }, undefined), "OLD");
    assert.equal(previousReference({}, undefined), null);
  });

  it("hasil cek ditulis ke internal, order cuma dapat proofState", () => {
    const w = checkWrites(check, "proofs/k.jpg", "proof-submitted", fv);
    assert.deepEqual(w.internal, { ...check, proofKey: "proofs/k.jpg", checkedAt: "NOW" });
    assert.deepEqual(w.orderPatch, { proofState: "submitted", proofCheck: "DELETE", updatedAt: "NOW", paymentStatus: "verification" });
    assert.ok(!("reasons" in w.orderPatch) && !("extracted" in w.orderPatch) && !("reference" in w.orderPatch));
  });

  it("bukti gak kebaca dan buram jadi needs_reupload", () => {
    const w = checkWrites({ ...check, status: "unreadable", unclear: true }, "k", "verification", fv);
    assert.equal(w.orderPatch.proofState, "needs_reupload");
    assert.equal(stateAfterCheck({ status: "unreadable", unclear: false }), "submitted");
    assert.equal(stateAfterCheck({ status: "duplicate", unclear: false }), "submitted");
  });

  it("status bayar yang udah diproses gak diubah jadi verification", () => {
    const w = checkWrites(check, "k", "paid", fv);
    assert.equal(w.orderPatch.paymentStatus, undefined);
  });

  it("approve: paid, verified, pesanan lanjut processing", () => {
    const w = reviewWrites("approve", { status: "awaiting-payment" }, { ...check, checkedAt: "x" }, { reason: "", verifiedBy: "owner@x" }, fv);
    assert.equal(w.orderPatch.paymentStatus, "paid");
    assert.equal(w.orderPatch.proofState, "verified");
    assert.equal(w.orderPatch.status, "processing");
    assert.equal(w.releaseReference, null);
    assert.equal(w.internalWrite, null);
  });

  it("reject: referensi dilepas dan dikosongkan di internal", () => {
    const w = reviewWrites("reject", { status: "awaiting-payment" }, { ...check, checkedAt: "x" }, { reason: "Nominal beda", verifiedBy: "owner@x" }, fv);
    assert.equal(w.orderPatch.paymentStatus, "rejected");
    assert.equal(w.orderPatch.proofState, "rejected");
    assert.deepEqual(w.orderPatch.proofRejection, { reason: "Nominal beda", at: "NOW" });
    assert.equal(w.releaseReference, "REF123");
    assert.deepEqual(w.internalWrite, { reference: null });
    assert.ok(!("proofCheck" in w.orderPatch));
  });

  it("reject order lama yang masih punya proofCheck di dokumen order: dipindah ke internal", () => {
    const legacy = { ...check, checkedAt: "2026-12-01T10:00" };
    const w = reviewWrites("reject", { status: "awaiting-payment", proofCheck: legacy }, undefined, { reason: "Nominal beda", verifiedBy: "o" }, fv);
    assert.equal(w.releaseReference, "REF123");
    assert.deepEqual(w.internalWrite, { ...legacy, reference: null });
    assert.equal(w.orderPatch.proofCheck, "DELETE");
  });

  it("pelanggan baca proofState buat tahu harus upload ulang", () => {
    const base = { status: "awaiting-payment" as const, paymentStatus: "verification" as const, proof: { key: "k", uploadedAt: "", contentType: "image/jpeg" } };
    assert.equal(proofNeedsReupload({ ...base, proofState: "needs_reupload" }), true);
    assert.equal(proofStageOpen({ ...base, proofState: "needs_reupload" }), true);
    assert.equal(proofNeedsReupload({ ...base, proofState: "submitted" }), false);
    assert.equal(proofStageOpen({ ...base, proofState: "submitted" }), false);
  });

  it("status bayar ke proofState", () => {
    assert.equal(stateForPayment("paid", "submitted"), "verified");
    assert.equal(stateForPayment("refunded", null), "verified");
    assert.equal(stateForPayment("rejected", "submitted"), "rejected");
    assert.equal(stateForPayment("verification", "needs_reupload"), "needs_reupload");
  });
});

describe("rencana migrasi proofCheck", () => {
  it("pindahin proofCheck dan isi proofState", () => {
    const plan = planProofCheckMigration({ paymentStatus: "verification", proof: { key: "proofs/a.jpg" }, proofCheck: { ...check, status: "unreadable", unclear: true, checkedAt: "t" } });
    assert.deepEqual(plan, { internal: { ...check, status: "unreadable", unclear: true, checkedAt: "t", proofKey: "proofs/a.jpg" }, proofState: "needs_reupload", deleteLegacy: true });
  });

  it("proofCheck null cuma dihapus", () => {
    assert.deepEqual(planProofCheckMigration({ paymentStatus: "unpaid", proofCheck: null }), { internal: null, proofState: null, deleteLegacy: true });
  });

  it("order tanpa bukti dan tanpa proofCheck gak diubah", () => {
    assert.equal(planProofCheckMigration({ paymentStatus: "unpaid" }), null);
  });

  it("order yang udah punya proofState benar gak diubah lagi", () => {
    assert.equal(planProofCheckMigration({ paymentStatus: "paid", proof: { key: "k" }, proofState: "verified" }), null);
    assert.equal(legacyProofState({ paymentStatus: "paid", proof: { key: "k" }, proofState: "rejected" }), "rejected");
  });
});
