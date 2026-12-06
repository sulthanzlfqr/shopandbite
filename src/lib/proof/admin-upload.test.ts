import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { presignAllowed } from "../rate/rules";
import { ADMIN_PROOF_SOURCE, adminProofBlock, adminUploadInput, proofKeyPattern, resetUploadsPatch, WHATSAPP_FALLBACK_COPY } from "./admin-upload";
import { uploadPatch, type FieldOps } from "./internal";
import { canUploadProof, MAX_PROOF_UPLOADS, uploadLimitReached } from "./rules";

const fv: FieldOps = { now: () => "NOW", increment: (n) => `INC(${n})`, remove: () => "DELETE" };

describe("upload bukti dari WA oleh admin", () => {
  it("gak kena batas 3x upload customer", () => {
    const order = { status: "awaiting-payment" as const, paymentStatus: "rejected" as const, proofUploads: MAX_PROOF_UPLOADS };
    assert.equal(uploadLimitReached(order), true);
    assert.equal(canUploadProof(order), false);
    assert.equal(adminProofBlock(order), null);
  });

  it("ditolak kalau pesanan batal atau udah lunas", () => {
    assert.equal(adminProofBlock(undefined)?.status, 404);
    assert.equal(adminProofBlock({ status: "cancelled", paymentStatus: "unpaid" })?.status, 409);
    assert.equal(adminProofBlock({ status: "processing", paymentStatus: "paid" })?.status, 409);
    assert.equal(adminProofBlock({ status: "cancelled", paymentStatus: "refunded" })?.status, 409);
    assert.equal(adminProofBlock({ status: "awaiting-payment", paymentStatus: "verification" }), null);
  });

  it("patch bukti: uploadedBy admin, source WhatsApp, hitungan customer gak naik", () => {
    const patch = uploadPatch(adminUploadInput("proofs/SNB-1-ABCD/1765000000000.jpg", "image/jpeg", "owner@x"), fv);
    assert.deepEqual(patch.proof, { key: "proofs/SNB-1-ABCD/1765000000000.jpg", uploadedAt: "NOW", contentType: "image/jpeg", uploadedBy: "admin", source: ADMIN_PROOF_SOURCE, addedBy: "owner@x" });
    assert.equal(ADMIN_PROOF_SOURCE, "WhatsApp");
    assert.ok(!("proofUploads" in patch));
    assert.equal(patch.paymentStatus, "proof-submitted");
    assert.equal(patch.proofState, "submitted");
  });

  it("key bukti harus milik order itu", () => {
    const re = proofKeyPattern("SNB-1-ABCD");
    assert.ok(re.test("proofs/SNB-1-ABCD/1765000000000.webp"));
    assert.ok(!re.test("proofs/SNB-2-ABCD/1765000000000.webp"));
    assert.ok(!re.test("proofs/SNB-1-ABCD/../x.jpg"));
  });

  it("reset batas upload ngosongin hitungan upload dan presign", () => {
    const patch = resetUploadsPatch(fv);
    assert.deepEqual(patch, { proofUploads: 0, proofPresigns: 0, updatedAt: "NOW" });
    const after = { status: "awaiting-payment" as const, paymentStatus: "rejected" as const, ...patch };
    assert.equal(canUploadProof(after), true);
    assert.equal(presignAllowed(after), true);
  });

  it("copy cadangan WhatsApp sesuai", () => {
    assert.equal(WHATSAPP_FALLBACK_COPY, "Gagal upload? Kirim buktinya ke admin lewat WhatsApp ya, nanti admin yang masukin ke pesananmu.");
  });
});
